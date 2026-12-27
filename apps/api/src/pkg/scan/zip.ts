import { constants, inflateRawSync } from "node:zlib";

/** A zip's list of what is in it, and a look at the beginning of each. */

export type TEntry = {
  name: string;
  isLocked: boolean;
  method: number;
  /** Packed, unpacked. */
  packed: number;
  size: number;
  at: number;
};

export type TList = {
  entries: TEntry[];
  /** Bytes in front that this list says nothing of: another zip, maybe. */
  before: number;
  /** It says one thing here and another there, so programs see different files. */
  isTwoFaced: boolean;
  /** There are more than were read. */
  isCut: boolean;
};

const END = 0x06054b50;
const END_64 = 0x06064b50;
const LOCATOR_64 = 0x07064b50;
const LISTED = 0x02014b50;
const LOCAL = 0x04034b50;
const EXTRA_64 = 0x0001;
/** "Too large for this field": the number is in a longer one elsewhere. */
const NO_ROOM_32 = 0xffffffff;
/** More than anyone packs by hand, and enough to be sure of a verdict. */
const MOST_ENTRIES = 20_000;
/** Deflate cannot do better than this many to one. */
const MOST_UNPACKED = 1_040;

const viewOf = (bytes: Uint8Array) =>
  Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);

/** Null when it cannot be read: cut off, or not a zip after all. */
export function listOf(bytes: Uint8Array): TList | null {
  try {
    return list(viewOf(bytes));
  } catch {
    // Numbers that point outside of it.
    return null;
  }
}

function list(zip: Buffer): TList | null {
  // The end can have a comment behind it.
  const from = Math.max(0, zip.length - 65_557);
  let end = zip.length - 22;
  while (end >= from && zip.readUInt32LE(end) !== END) end--;
  if (end < from) return null;
  let count = zip.readUInt16LE(end + 10);
  let size = zip.readUInt32LE(end + 12);
  let at = zip.readUInt32LE(end + 16);
  let last = end;
  if (at === NO_ROOM_32 || size === NO_ROOM_32 || count === 0xffff) {
    if (zip.readUInt32LE(end - 20) !== LOCATOR_64) return null;
    last = Number(zip.readBigUInt64LE(end - 12));
    if (zip.readUInt32LE(last) !== END_64) return null;
    count = Number(zip.readBigUInt64LE(last + 32));
    size = Number(zip.readBigUInt64LE(last + 40));
    at = Number(zip.readBigUInt64LE(last + 48));
  }
  // Something may stand before it, a program for one: then all of it is moved.
  const moved = last - size - at;
  if (moved < 0) return null;
  const entries: TEntry[] = [];
  let next = at + moved;
  let isTwoFaced = false;
  let isCut = false;
  // As many as stand there, whatever the end says of it.
  while (next + 46 <= last && zip.readUInt32LE(next) === LISTED) {
    if (entries.length >= MOST_ENTRIES) {
      isCut = true;
      break;
    }
    const flags = zip.readUInt16LE(next + 8);
    const method = zip.readUInt16LE(next + 10);
    const name = zip.readUInt16LE(next + 28);
    const extra = zip.readUInt16LE(next + 30);
    const raw = zip.subarray(next + 46, next + 46 + name);
    const numbers = numbersOf(zip, next, next + 46 + name, extra);
    const entry: TEntry = {
      name: raw.toString(flags & 0x800 ? "utf8" : "latin1"),
      // 99 is how AES is written down.
      isLocked: (flags & 1) === 1 || method === 99,
      method,
      packed: numbers.packed,
      size: numbers.size,
      at: numbers.at + moved,
    };
    if (isNamedOtherwise(zip, entry.at, raw)) isTwoFaced = true;
    entries.push(entry);
    next += 46 + name + extra + zip.readUInt16LE(next + 32);
  }
  if (!isCut && entries.length < count) return null;
  // The count of a small zip starts again past 65,535.
  if (!isCut && entries.length % 65_536 !== count % 65_536) isTwoFaced = true;
  return { entries, before: moved, isTwoFaced, isCut };
}

/** Its sizes and its place; for a large one they are in a field at the end. */
function numbersOf(zip: Buffer, entry: number, from: number, length: number) {
  let packed = zip.readUInt32LE(entry + 20);
  let size = zip.readUInt32LE(entry + 24);
  let at = zip.readUInt32LE(entry + 42);
  for (let field = from; field + 4 <= from + length; ) {
    const id = zip.readUInt16LE(field);
    const end = field + 4 + zip.readUInt16LE(field + 2);
    if (id === EXTRA_64) {
      let next = field + 4;
      const long = (short: number) => {
        if (short !== NO_ROOM_32 || next + 8 > end) return short;
        next += 8;
        return Number(zip.readBigUInt64LE(next - 8));
      };
      size = long(size);
      packed = long(packed);
      at = long(at);
      break;
    }
    field = end;
  }
  return { packed, size, at };
}

/** The file itself has another name than the list gives it. */
function isNamedOtherwise(zip: Buffer, at: number, listed: Buffer): boolean {
  if (at + 30 > zip.length || zip.readUInt32LE(at) !== LOCAL) return false;
  const length = zip.readUInt16LE(at + 26);
  return !zip.subarray(at + 30, at + 30 + length).equals(listed);
}

/** Up to `most` bytes from the beginning of one; null when they cannot be had. */
export function beginningOf(
  bytes: Uint8Array,
  entry: TEntry,
  most: number
): Uint8Array | null {
  if (entry.isLocked) return null;
  try {
    const zip = viewOf(bytes);
    if (zip.readUInt32LE(entry.at) !== LOCAL) return null;
    const from =
      entry.at +
      30 +
      zip.readUInt16LE(entry.at + 26) +
      zip.readUInt16LE(entry.at + 28);
    if (entry.method === 0) {
      return zip.subarray(from, from + Math.min(entry.packed, most));
    }
    if (entry.method !== 8) return null;
    // Only the beginning is unpacked, and never more than it says it is: one that
    // lies about its size is not let into memory.
    const isPart = most < entry.size;
    const packed = zip.subarray(
      from,
      from + (isPart ? Math.min(entry.packed, most * 2) : entry.packed)
    );
    return inflateRawSync(packed, {
      finishFlush: constants.Z_SYNC_FLUSH,
      maxOutputLength: isPart ? packed.length * MOST_UNPACKED : most,
    }).subarray(0, most);
  } catch {
    return null;
  }
}

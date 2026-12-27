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

const END = 0x06054b50;
const END_64 = 0x06064b50;
const LOCATOR_64 = 0x07064b50;
const LISTED = 0x02014b50;
const LOCAL = 0x04034b50;
const NO_ROOM_32 = 0xffffffff;
/** More than anyone packs by hand, and enough to be sure of a verdict. */
const MOST_ENTRIES = 20_000;
/** Deflate cannot do better than this many to one. */
const MOST_UNPACKED = 1_040;

const viewOf = (bytes: Uint8Array) =>
  Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);

/** Null when it cannot be read: cut off, or not a zip after all. */
export function entriesOf(bytes: Uint8Array): TEntry[] | null {
  try {
    return list(viewOf(bytes));
  } catch {
    // Numbers that point outside of it.
    return null;
  }
}

function list(zip: Buffer): TEntry[] | null {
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
  for (let i = 0; i < Math.min(count, MOST_ENTRIES); i++) {
    if (zip.readUInt32LE(next) !== LISTED) return null;
    const flags = zip.readUInt16LE(next + 8);
    const method = zip.readUInt16LE(next + 10);
    const name = zip.readUInt16LE(next + 28);
    entries.push({
      name: zip.toString(
        flags & 0x800 ? "utf8" : "latin1",
        next + 46,
        next + 46 + name
      ),
      // 99 is how AES is written down.
      isLocked: (flags & 1) === 1 || method === 99,
      method,
      packed: zip.readUInt32LE(next + 20),
      size: zip.readUInt32LE(next + 24),
      at: zip.readUInt32LE(next + 42) + moved,
    });
    next +=
      46 + name + zip.readUInt16LE(next + 30) + zip.readUInt16LE(next + 32);
  }
  return entries;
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

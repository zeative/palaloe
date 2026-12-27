import { constants, gunzipSync } from "node:zlib";
import { fileOf } from "./found";

/** What is in the archives that are no zip: read, and never unpacked to disk. */

const MOST_FILES = 20_000;

export type TRar = {
  names: string[];
  isLocked: boolean;
  /** A stream beside a file that is written somewhere else (CVE-2025-8088). */
  climbs: boolean;
};

/** The names in a RAR, of either kind; null when it cannot be read. */
export function rarOf(bytes: Uint8Array): TRar | null {
  const rar = fileOf(bytes);
  const found: TRar = { names: [], isLocked: false, climbs: false };
  try {
    if (rar[6] === 1) readRar5(rar, found);
    else readRar4(rar, found);
  } catch {
    // Cut off, or numbers that lead nowhere. What was read still counts.
    if (found.names.length === 0) return null;
  }
  return found;
}

/** https://www.rarlab.com/technote.htm */
function readRar5(rar: Buffer, found: TRar) {
  let at = 8;
  const number = (): number => {
    let value = 0;
    for (let i = 0, step = 1; i < 10; i++, step *= 128) {
      const byte = rar.readUInt8(at++);
      value += (byte & 127) * step;
      if (byte < 128) return value;
    }
    throw new RangeError("No number has so many digits");
  };
  while (at + 7 < rar.length && found.names.length < MOST_FILES) {
    at += 4;
    const size = number();
    const start = at;
    if (size === 0) throw new RangeError("An empty header");
    const type = number();
    const flags = number();
    const extra = flags & 1 ? number() : 0;
    const data = flags & 2 ? number() : 0;
    // The list itself has a password.
    if (type === 4) {
      found.isLocked = true;
      return;
    }
    if (type === 5) return;
    if (type === 2 || type === 3) {
      const about = number();
      number();
      number();
      if (about & 2) at += 4;
      if (about & 4) at += 4;
      number();
      number();
      const length = number();
      const name = rar.toString("utf8", at, at + length);
      if (type === 2) found.names.push(name);
      else if (name === "STM") {
        const text = rar.toString(
          "latin1",
          start,
          start + size + Math.min(data, 2048)
        );
        if (/:[^\0]{0,200}\.\.[\\/]/.test(text)) found.climbs = true;
      }
      for (at = start + size - extra; at < start + size; ) {
        const length = number();
        const end = at + length;
        if (number() === 1) found.isLocked = true;
        at = end;
      }
    }
    at = start + size + data;
  }
}

function readRar4(rar: Buffer, found: TRar) {
  let at = 7;
  while (at + 7 <= rar.length && found.names.length < MOST_FILES) {
    const type = rar.readUInt8(at + 2);
    const flags = rar.readUInt16LE(at + 3);
    const size = rar.readUInt16LE(at + 5);
    if (size < 7) throw new RangeError("A header shorter than itself");
    if (type === 0x73 && flags & 0x80) {
      found.isLocked = true;
      return;
    }
    let data = 0;
    if (type === 0x74 || type === 0x7a) {
      const isLarge = (flags & 0x100) !== 0;
      data = rar.readUInt32LE(at + 7);
      if (isLarge) data += rar.readUInt32LE(at + 32) * 2 ** 32;
      if (type === 0x74) {
        const from = at + (isLarge ? 40 : 32);
        const name = rar.toString(
          "latin1",
          from,
          from + rar.readUInt16LE(at + 26)
        );
        found.names.push(name.split("\0")[0] ?? "");
        if (flags & 4) found.isLocked = true;
      }
    } else if (flags & 0x8000) data = rar.readUInt32LE(at + 7);
    if (type === 0x7b) return;
    at += size + data;
  }
}

export type TFile = { name: string; data: Uint8Array };

/** The files in a tar, which packs nothing. */
export function tarOf(bytes: Uint8Array): TFile[] {
  const tar = fileOf(bytes);
  const files: TFile[] = [];
  let at = 0;
  let long = "";
  while (at + 512 <= tar.length && tar[at] !== 0 && files.length < MOST_FILES) {
    const text = (from: number, length: number) =>
      tar.toString("utf8", at + from, at + from + length).split("\0")[0] ?? "";
    const size = Number.parseInt(text(124, 12).trim() || "0", 8);
    if (!(size >= 0)) break;
    const type = tar[at + 156];
    const data = tar.subarray(at + 512, at + 512 + size);
    if (type === 0x4c) {
      // The name of the next one, when it is too long for its place.
      long = data.toString("utf8").split("\0")[0] ?? "";
    } else {
      const folder = text(345, 155);
      if (type === 0x30 || type === 0) {
        const name = long || `${folder ? `${folder}/` : ""}${text(0, 100)}`;
        files.push({ name, data });
      }
      long = "";
    }
    at += 512 + Math.ceil(size / 512) * 512;
  }
  return files;
}

/** Deflate cannot do better than this many to one. */
const MOST_UNPACKED = 1_040;

/** The one file in a .gz; null when it is more than `most`, or broken. */
export function gzOf(bytes: Uint8Array, most: number): Uint8Array | null {
  try {
    return gunzipSync(bytes, {
      finishFlush: constants.Z_SYNC_FLUSH,
      maxOutputLength: Math.max(
        1,
        Math.min(most, bytes.length * MOST_UNPACKED)
      ),
    });
  } catch {
    return null;
  }
}

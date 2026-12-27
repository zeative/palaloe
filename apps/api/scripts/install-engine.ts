/**
 * Puts the program behind QR-linked WhatsApp numbers in `apps/api/.engine`
 * (see src/pkg/whatsapp-web/engine.ts), for development: as it was released, which
 * is quick and has no calls. `bun run whatsapp:build` makes the one the Docker
 * image has (apps/api/engine).
 *
 * One version, and the file has to be the very one we know: to move to another,
 * change the version and its checksums together, from the release page.
 */
import { createHash } from "node:crypto";
import { chmodSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { inflateRawSync } from "node:zlib";

const VERSION = "10.9.0";
const SHA256: Record<string, string> = {
  linux_amd64:
    "b8b8e793d2bb0d7136b522aba80cc4a6259d848354c33c7c5e3bdb011011aff1",
  linux_arm64:
    "25440b0a31dd4093d1f76162634c721894612d41138ac75221100a84dc4c20ca",
  darwin_amd64:
    "3cbbd52c74c6a8e77c35fbaaaf892685cf631ab647f0335676ee4e5ac14fdec2",
  darwin_arm64:
    "22b5a1008c4188bc2bcf0ec52f03458ef79b9537424fecc3b673ce1fc505b40f",
};

const target = `${process.platform}_${process.arch === "x64" ? "amd64" : process.arch}`;
const expected = SHA256[target];
if (!expected) {
  console.error(`There is no engine for ${target}: QR linking stays off.`);
  process.exit(0);
}

const url = `https://github.com/aldinokemal/go-whatsapp-web-multidevice/releases/download/v${VERSION}/whatsapp_${VERSION}_${target}.zip`;
const response = await fetch(url);
if (!response.ok) throw new Error(`${url} answered ${response.status}`);
const zip = Buffer.from(await response.arrayBuffer());
const actual = createHash("sha256").update(zip).digest("hex");
if (actual !== expected) {
  throw new Error(`Not the file we know: its checksum is ${actual}`);
}

/** The biggest file in the archive, which is the program. */
function program(archive: Buffer): Buffer {
  // The list of files is at the end, and says where each one starts.
  const end = archive.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
  let at = archive.readUInt32LE(end + 16);
  let best = { size: 0, packed: 0, method: 0, start: 0 };
  for (let left = archive.readUInt16LE(end + 10); left > 0; left--) {
    const size = archive.readUInt32LE(at + 24);
    if (size > best.size) {
      best = {
        size,
        packed: archive.readUInt32LE(at + 20),
        method: archive.readUInt16LE(at + 10),
        start: archive.readUInt32LE(at + 42),
      };
    }
    at +=
      46 +
      archive.readUInt16LE(at + 28) +
      archive.readUInt16LE(at + 30) +
      archive.readUInt16LE(at + 32);
  }
  const from =
    best.start +
    30 +
    archive.readUInt16LE(best.start + 26) +
    archive.readUInt16LE(best.start + 28);
  const packed = archive.subarray(from, from + best.packed);
  return best.method === 0 ? packed : inflateRawSync(packed);
}

const folder = path.join(import.meta.dirname, "../.engine");
const file = path.join(folder, "gowa");
mkdirSync(folder, { recursive: true });
writeFileSync(file, program(zip));
chmodSync(file, 0o755);
console.log(`The WhatsApp engine ${VERSION} is in ${file}`);

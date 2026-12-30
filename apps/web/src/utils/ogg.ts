import { t } from "@/i18n";

/**
 * Chrome and Safari record speech as Opus in a WebM file; WhatsApp plays a
 * voice message from Opus in an Ogg file. Same sound, another envelope: the
 * packets are taken out of the one and put into the other, untouched.
 */

/** The parts of a WebM file that hold other parts we need. */
const SEGMENT = 0x18538067;
const CLUSTER = 0x1f43b675;
const TRACKS = 0x1654ae6b;
const TRACK = 0xae;
const BLOCK_GROUP = 0xa0;
const HOLDS_OTHERS = new Set([SEGMENT, CLUSTER, TRACKS, TRACK, BLOCK_GROUP]);
const CODEC_PRIVATE = 0x63a2;
const SIMPLE_BLOCK = 0xa3;
const BLOCK = 0xa1;

function readWebm(file: Uint8Array): {
  head: Uint8Array;
  packets: Uint8Array[];
} {
  let head: Uint8Array | null = null;
  const packets: Uint8Array[] = [];
  let at = 0;
  /** A number whose first byte says how long it is. */
  const number = (keepsMark: boolean) => {
    const first = file[at];
    let length = 1;
    while (length <= 8 && !(first & (0x80 >> (length - 1)))) length++;
    if (length > 8) throw new Error(t("Not a WebM file"));
    let value = keepsMark ? first : first & (0xff >> length);
    let isUnknown = (first & (0xff >> length)) === 0xff >> length;
    for (let i = 1; i < length; i++) {
      const byte = file[at + i];
      value = value * 256 + byte;
      isUnknown &&= byte === 0xff;
    }
    at += length;
    return { value, isUnknown };
  };
  while (at < file.length) {
    const { value: id } = number(true);
    const { value: size, isUnknown } = number(false);
    // Recorded live, the outer parts do not know how long they will get.
    if (HOLDS_OTHERS.has(id)) continue;
    if (isUnknown) break;
    const data = file.subarray(at, at + size);
    at += size;
    if (id === CODEC_PRIVATE) head = data;
    // Track number, time and flags come first: four bytes for one track.
    else if (id === SIMPLE_BLOCK || id === BLOCK)
      packets.push(data.subarray(4));
  }
  if (!head || packets.length === 0) throw new Error(t("Nothing was recorded"));
  return { head, packets };
}

/** How many samples a packet plays for, at 48 kHz (RFC 6716, section 3.1). */
function samplesIn(packet: Uint8Array): number {
  const kind = packet[0] >> 3;
  const milliseconds =
    kind < 12
      ? [10, 20, 40, 60][kind & 3]
      : kind < 16
        ? [10, 20][kind & 1]
        : [2.5, 5, 10, 20][kind & 3];
  const code = packet[0] & 3;
  const frames = code === 0 ? 1 : code === 3 ? packet[1] & 63 : 2;
  return frames * milliseconds * 48;
}

const CRC = Array.from({ length: 256 }, (_, i) => {
  let value = i << 24;
  for (let bit = 0; bit < 8; bit++)
    value = value & 0x80000000 ? (value << 1) ^ 0x04c11db7 : value << 1;
  return value >>> 0;
});

export function webmToOgg(webm: Uint8Array): Uint8Array<ArrayBuffer> {
  const { head, packets } = readWebm(webm);
  const serial = 0x70616c61; // "pala": there is only the one stream.
  const pages: Uint8Array[] = [];

  const page = (group: Uint8Array[], position: number, flags: number) => {
    const sizes = group.flatMap(({ length }) => [
      ...Array<number>(Math.floor(length / 255)).fill(255),
      length % 255,
    ]);
    const bytes = new Uint8Array(
      27 + sizes.length + group.reduce((sum, { length }) => sum + length, 0),
    );
    const view = new DataView(bytes.buffer);
    bytes.set([0x4f, 0x67, 0x67, 0x53, 0, flags]); // "OggS"
    view.setBigUint64(6, BigInt(position), true);
    view.setUint32(14, serial, true);
    view.setUint32(18, pages.length, true);
    bytes[26] = sizes.length;
    bytes.set(sizes, 27);
    let at = 27 + sizes.length;
    for (const packet of group) {
      bytes.set(packet, at);
      at += packet.length;
    }
    let crc = 0;
    for (const byte of bytes)
      crc = ((crc << 8) ^ CRC[((crc >>> 24) ^ byte) & 0xff]) >>> 0;
    view.setUint32(22, crc, true);
    pages.push(bytes);
  };

  page([head], 0, 2);
  const maker = new TextEncoder().encode("palaloe");
  const tags = new Uint8Array(8 + 4 + maker.length + 4);
  tags.set(new TextEncoder().encode("OpusTags"));
  new DataView(tags.buffer).setUint32(8, maker.length, true);
  tags.set(maker, 12);
  page([tags], 0, 0);

  let position = 0;
  // About a second of speech a page.
  for (let i = 0; i < packets.length; i += 16) {
    const group = packets.slice(i, i + 16);
    for (const packet of group) position += samplesIn(packet);
    page(group, position, i + 16 >= packets.length ? 4 : 0);
  }

  const file = new Uint8Array(
    pages.reduce((sum, { length }) => sum + length, 0),
  );
  let at = 0;
  for (const bytes of pages) {
    file.set(bytes, at);
    at += bytes.length;
  }
  return file;
}

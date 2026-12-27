import { deflateRawSync, deflateSync, gzipSync } from "node:zlib";

/** Files made up here, byte by byte. Nothing in them does any harm. */

export type TPacked = {
  name: string;
  data?: Uint8Array | string;
  isLocked?: boolean;
  isDeflated?: boolean;
  /** What it says it unpacks to. */
  size?: number;
  /** What it is called where it lies, when the list says otherwise. */
  localName?: string;
};
export function zip(
  files: TPacked[],
  before = Buffer.alloc(0),
  /** How many it says there are. */
  count = files.length
): Buffer {
  const parts: Buffer[] = [];
  const list: Buffer[] = [];
  let at = 0;
  for (const {
    name,
    data = "x",
    isLocked,
    isDeflated,
    size,
    localName = name,
  } of files) {
    const raw = Buffer.from(data as string);
    const body = isDeflated ? deflateRawSync(raw) : raw;
    const title = Buffer.from(name);
    const own = Buffer.from(localName);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(own.length, 26);
    const listed = Buffer.alloc(46);
    listed.writeUInt32LE(0x02014b50, 0);
    listed.writeUInt16LE((isLocked ? 1 : 0) | 0x800, 8);
    listed.writeUInt16LE(isDeflated ? 8 : 0, 10);
    listed.writeUInt32LE(body.length, 20);
    listed.writeUInt32LE(size ?? raw.length, 24);
    listed.writeUInt16LE(title.length, 28);
    listed.writeUInt32LE(at, 42);
    parts.push(local, own, body);
    list.push(listed, title);
    at += 30 + own.length + body.length;
  }
  const directory = Buffer.concat(list);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(count & 0xffff, 8);
  end.writeUInt16LE(count & 0xffff, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(at, 16);
  return Buffer.concat([before, ...parts, directory, end]);
}

export const latin = (text: string, size = 0) =>
  Buffer.concat([Buffer.from(text, "latin1"), Buffer.alloc(size)]);
export const wide = (text: string) => Buffer.from(text, "utf16le");

export const EXE = latin("MZ\x90\x00", 200);
export const PDF = latin(
  "%PDF-1.7\n1 0 obj << /Type /Catalog >> endobj\n%%EOF\n"
);
export const JPG = latin("\xff\xd8\xff\xe0", 200);
/** How a document before 2007 begins. */
export const OLE = latin("\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1", 200);

export const office = (...more: TPacked[]) =>
  zip([
    { name: "[Content_Types].xml", data: "<Types/>", isDeflated: true },
    { name: "word/document.xml", data: "<w:p>Halo</w:p>", isDeflated: true },
    { name: "word/media/image1.png", data: latin("\x89PNG\r\n\x1a\n", 50) },
    ...more,
  ]);

export const rels = (type: string, target: string, mode = "External") =>
  `<Relationships><Relationship Id="1" Type="http://x/relationships/${type}" Target="${target}" TargetMode="${mode}"/></Relationships>`;

/** A PDF whose objects are packed away in one stream. */
export function packedPdf(...objects: string[]): Buffer {
  let head = "";
  let body = "";
  objects.forEach((object, i) => {
    head += `${i + 1} ${body.length} `;
    body += `${object}\n`;
  });
  const packed = deflateSync(Buffer.from(head + body, "latin1"));
  return Buffer.concat([
    latin(
      `%PDF-1.7\n9 0 obj\n<< /Type /ObjStm /N ${objects.length} /First ${head.length} /Filter /FlateDecode /Length ${packed.length} >>\nstream\n`
    ),
    packed,
    latin("\nendstream\nendobj\n%%EOF\n"),
  ]);
}

export function tar(...files: [name: string, data: Buffer][]): Buffer {
  const parts = files.flatMap(([name, data]) => {
    const head = Buffer.alloc(512);
    head.write(name, 0);
    head.write(`${data.length.toString(8).padStart(11, "0")}\0`, 124);
    head.write("0", 156);
    head.write("ustar\x0000", 257, "latin1");
    return [head, data, Buffer.alloc((512 - (data.length % 512)) % 512)];
  });
  return Buffer.concat([...parts, Buffer.alloc(1024)]);
}
export const gz = (data: Buffer) => gzipSync(data);

/** As Office packs a file into a document. */
export const packaged = (name: string) =>
  Buffer.concat([
    OLE,
    wide("\x01Ole10Native"),
    Buffer.alloc(60),
    Buffer.from([2, 0]),
    latin(`${name}\0C:\\x\\${name}\0\0\0\x03\0`),
    latin("harmless"),
  ]);

export const note = (inside: Buffer) =>
  Buffer.concat([
    Buffer.from("e4525c7b8cd8a74daeb15378d02996d3", "hex"),
    Buffer.alloc(1000),
    Buffer.from("e716e3bd65261145a4c48d4d0b7a9eac", "hex"),
    Buffer.alloc(20),
    inside,
    Buffer.alloc(100),
  ]);

/** One number a byte is enough here. */
const block = (type: number, flags: number, body: Buffer, data: Buffer) => {
  const digits = (value: number) => {
    const all: number[] = [];
    for (let left = value; ; left >>>= 7) {
      all.push((left & 127) | (left > 127 ? 128 : 0));
      if (left <= 127) return Buffer.from(all);
    }
  };
  const head = Buffer.concat([
    digits(type),
    digits(flags),
    ...(flags & 2 ? [digits(data.length)] : []),
    body,
  ]);
  return Buffer.concat([Buffer.alloc(4), digits(head.length), head, data]);
};
const filed = (type: number, name: string, data: Buffer) =>
  block(
    type,
    2,
    Buffer.concat([
      Buffer.from([4, data.length & 127, 0x20, 0, 0, 0, 0, 0, 0, name.length]),
      Buffer.from(name),
    ]),
    data
  );
/** `stream`: what is kept beside the file, and where. */
export const rar = (name: string, data: Buffer, stream?: string) =>
  Buffer.concat([
    latin("Rar!\x1a\x07\x01\x00"),
    block(1, 0, Buffer.from([0]), Buffer.alloc(0)),
    filed(2, name, data),
    ...(stream ? [filed(3, "STM", latin(stream))] : []),
    block(5, 0, Buffer.from([0]), Buffer.alloc(0)),
  ]);

/** The kind before that. */
export function oldRar(name: string, data: Buffer): Buffer {
  const file = Buffer.alloc(32);
  file[2] = 0x74;
  file.writeUInt16LE(0x8000, 3);
  file.writeUInt16LE(32 + name.length, 5);
  file.writeUInt32LE(data.length, 7);
  file.writeUInt16LE(name.length, 26);
  return Buffer.concat([
    latin("Rar!\x1a\x07\x00"),
    Buffer.from([0, 0, 0x73, 0, 0, 13, 0, 0, 0, 0, 0, 0, 0]),
    file,
    Buffer.from(name),
    data,
    Buffer.from([0, 0, 0x7b, 0, 0x40, 7, 0]),
  ]);
}

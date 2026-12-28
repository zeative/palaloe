/** What a file is by its first bytes, whatever it is called. */

export type TKind =
  | "program"
  | "shortcut"
  | "disk"
  | "zip"
  | "archive"
  | "tar"
  | "office"
  | "note"
  | "rtf"
  | "pdf"
  | "image"
  | "media"
  | "script"
  | "unknown";

/** Enough to tell all of them but a disk, whose marks are further in. */
export const HEAD = 1024;

const latin = (bytes: Uint8Array, from: number, to: number) =>
  Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString(
    "latin1",
    from,
    to
  );

/** Mach-O in each order, and a Java class, which begins like a fat one. */
const MACHO = new Set([
  0xfeedface, 0xfeedfacf, 0xcefaedfe, 0xcffaedfe, 0xcafebabe,
]);
const ISO_MARKS = [0x8001, 0x8801, 0x9001];
/** ISO 9660, and UDF, which is a disk just as well. */
const DISK_MARKS = ["CD001", "BEA01"];

const STARTS: [string, TKind][] = [
  ["MZ", "program"],
  ["\x7fELF", "program"],
  ["dex\n", "program"],
  ["!<arch>\ndebian", "program"],
  ["\xed\xab\xee\xdb", "program"],
  ["xar!", "program"],
  // A help file of Windows runs what is written in it.
  ["ITSF", "program"],
  ["MSCF", "archive"],
  ["L\x00\x00\x00\x01\x14\x02\x00", "shortcut"],
  ["conectix", "disk"],
  ["vhdxfile", "disk"],
  ["PK\x03\x04", "zip"],
  ["PK\x05\x06", "zip"],
  ["Rar!\x1a\x07", "archive"],
  ["7z\xbc\xaf\x27\x1c", "archive"],
  ["\x1f\x8b", "archive"],
  ["BZh", "archive"],
  ["\xfd7zXZ\x00", "archive"],
  ["\x28\xb5\x2f\xfd", "archive"],
  ["\x04\x22\x4d\x18", "archive"],
  ["\x1f\x9d", "archive"],
  ["\x60\xea", "archive"],
  ["MSWIM\x00\x00\x00", "archive"],
  ["\xe4\x52\x5c\x7b\x8c\xd8\xa7\x4d", "note"],
  ["\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1", "office"],
  // Word asks for no more than this.
  ["{\\rt", "rtf"],
  ["\xff\xd8\xff", "image"],
  ["\x89PNG\r\n\x1a\n", "image"],
  ["GIF8", "image"],
  ["OggS", "media"],
  ["ID3", "media"],
  ["#!", "script"],
];

export function kindOf(bytes: Uint8Array): TKind {
  const head = latin(bytes, 0, HEAD);
  for (const [start, kind] of STARTS) if (head.startsWith(start)) return kind;
  if (bytes.length >= 4) {
    const word = new DataView(bytes.buffer, bytes.byteOffset).getUint32(0);
    if (MACHO.has(word)) return "program";
  }
  if (head.startsWith("RIFF")) {
    return head.slice(8, 12) === "WEBP" ? "image" : "media";
  }
  if (head.slice(4, 8) === "ftyp") return "media";
  if (head.slice(7, 14) === "**ACE**") return "archive";
  if (/^-l[hz][\ds]-$/.test(head.slice(2, 7))) return "archive";
  if (head.slice(257, 262) === "ustar") return "tar";
  // Readers allow for something before it, and so do those who hide one.
  if (head.includes("%PDF-")) return "pdf";
  if (ISO_MARKS.some((at) => DISK_MARKS.includes(latin(bytes, at, at + 5)))) {
    return "disk";
  }
  // A fixed disk says what it is at its end.
  if (latin(bytes, bytes.length - 512, bytes.length - 504) === "conectix") {
    return "disk";
  }
  return "unknown";
}

/** Run by whoever opens them, on a computer or a phone. */
const PROGRAMS = new Set(
  "exe scr com pif bat cmd vbs vbe js jse ws wsf wsh hta lnk msi msp msix appx appinstaller dll cpl sys drv ps1 psm1 jar jnlp apk xapk apks apkm aab dmg pkg app deb rpm run sh command scpt chm reg inf url library-ms search-ms searchconnector-ms settingcontent-ms xll wll gadget scf msc msu mst application appref-ms appcontent-ms diagcab diagcfg diagpkg appxbundle msixbundle hlp ocx sct wsc shb shs vb ps1xml psc1 psc2 pyw pyz pyzw a3x au3 ahk xbap website theme themepack desktop inetloc fileloc terminal workflow mobileconfig ipa hap ade adp mde rdp".split(
    " "
  )
);
/** Few people send one, and some of those mean well. */
const UNUSUAL = new Set(
  "py rb pl iqy oqy dqy rqy slk mdb accdb accde one onepkg onetoc2 xsl xslt svgz webloc mht mhtml xsn".split(
    " "
  )
);
export const isUnusual = (name: string) => UNUSUAL.has(endingOf(name));
const DISKS = new Set(["iso", "img", "vhd", "vhdx", "udf", "vmdk"]);
/** What someone expects behind these, when they look like a document. */
const EXPECTED: Record<string, TKind[]> = {
  pdf: ["pdf"],
  docx: ["zip"],
  xlsx: ["zip"],
  pptx: ["zip"],
  doc: ["office", "rtf"],
  xls: ["office"],
  ppt: ["office"],
  jpg: ["image"],
  jpeg: ["image"],
  png: ["image"],
  gif: ["image"],
  webp: ["image"],
  heic: ["media", "image"],
  mp4: ["media"],
  mov: ["media"],
  mp3: ["media"],
  ogg: ["media"],
  txt: ["unknown"],
  csv: ["unknown"],
};
const MACROS = new Set(
  "docm dotm xlsm xltm xlam xlsb pptm potm ppam ppsm".split(" ")
);

/** Turns the letters around: "gpj.exe" is read as "exe.jpg". */
const TURNS = /[\u202A-\u202E\u2066-\u2069]/;

/** Nobody types more, and a pattern over more than that takes its time. */
const LONGEST_NAME = 4_096;

/**
 * What nobody sees in a name, and a browser or a computer takes out of it as it saves
 * the file: "invoice.js" with a mark behind it is still a program.
 */
const UNSEEN = /[\p{Default_Ignorable_Code_Point}\p{C}\p{Zl}\p{Zp}\u2800]/gu;

function baseOf(name: string): string {
  const base =
    name
      .slice(-LONGEST_NAME)
      .replace(UNSEEN, "")
      .split(/[\\/]/)
      .filter((part) => part.trim())
      .at(-1) ?? "";
  // By hand: as a pattern this takes the square of a long run of spaces.
  let end = base.length;
  while (end > 0 && /[.\s]/.test(base[end - 1] as string)) end--;
  return base.slice(0, end);
}

export function endingOf(name: string): string {
  const base = baseOf(name);
  const at = base.lastIndexOf(".");
  return at >= 0 ? base.slice(at + 1).toLowerCase() : "";
}

/** What a name gives away by itself. */
export function readName(
  name: string
): "program" | "posing" | "disk" | "macros" | null {
  if (TURNS.test(name)) return "posing";
  const ending = endingOf(name);
  if (DISKS.has(ending)) return "disk";
  if (MACROS.has(ending)) return "macros";
  if (!PROGRAMS.has(ending)) return null;
  // "invoice.pdf.exe", "invoice.pdf        .exe"
  const before = endingOf(baseOf(name).slice(0, -ending.length - 1));
  return EXPECTED[before] ? "posing" : "program";
}

/**
 * A document that is something else entirely. Pictures under each other's names are
 * everyday, and an empty or unknown one says nothing.
 */
export function isMismatch(name: string, kind: TKind): boolean {
  const expected = EXPECTED[endingOf(name)];
  return (
    expected !== undefined &&
    !expected.includes(kind) &&
    ["zip", "archive", "office", "rtf", "pdf"].includes(kind)
  );
}

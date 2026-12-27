import type { TScan } from "@palaloe/contracts";
import {
  CLEAN,
  dangerous,
  fileOf,
  lastOf,
  latinOf,
  suspect,
  wide,
} from "./found";
import { endingOf, kindOf, readName } from "./kinds";
import { beginningOf, type TEntry } from "./zip";

/** What a document would do by itself, by how it was written down. */

const isProgram = (name: string) => ![null, "macros"].includes(readName(name));

// --- Before 2007 --------------------------------------------------------------------

/** An .msi is wrapped like an old Word file; this is what Windows knows it by. */
const INSTALLER = Buffer.from("84100c0000000000c000000000000046", "hex");
const ENCRYPTED = wide("EncryptedPackage");
const PACKAGE = wide("Ole10Native");
/** The formulas Word stopped opening in 2018, and those who attack still send. */
const FORMULA = [
  wide("Equation Native"),
  Buffer.from("02ce020000000000c000000000000046", "hex"),
];
/** A browser inside a document (Shell.Explorer.1). */
const BROWSER = Buffer.from("c32ab2eac130cf11a7eb0000c05bae0b", "hex");
const VBA = "_VBA_PROJECT";
// What Office writes between its words is no letter.
// biome-ignore lint/suspicious/noControlCharactersInRegex: it is a mark in the file
const FIELD = /\x13\s{0,9}DDE(AUTO)?\s/i;
// biome-ignore lint/suspicious/noControlCharactersInRegex: marks in the file
const OBJECT = /\x02\0([^\0]{1,255})\0([^\0]{0,300})\0\0\0\x03\0/g;
// biome-ignore lint/suspicious/noControlCharactersInRegex: marks in the file
const BETWEEN = /[\0-\x1f]/;

export function lookAtOld(bytes: Uint8Array, name: string): TScan {
  const file = fileOf(bytes);
  if (file.includes(INSTALLER)) {
    return dangerous(endingOf(name) ? "posing" : "program");
  }
  const packed = packagedIn(file);
  if (packed) return dangerous("inside", packed);
  // Word and Excel wrap one with a password like that, whatever its name says.
  if (file.includes(ENCRYPTED)) return suspect("locked");
  if (endingOf(name) === "msg") {
    const attached = attachedTo(file);
    if (attached) return dangerous("inside", attached);
  }
  if (file.includes(VBA) || file.includes(wide(VBA)) || hasOldMacros(file)) {
    return suspect("macros");
  }
  if (
    file.includes(BROWSER) ||
    FORMULA.some((one) => file.includes(one)) ||
    FIELD.test(latinOf(bytes))
  ) {
    return suspect("action");
  }
  return CLEAN;
}

/** The name of a program that was put into a document as an object. */
function packagedIn(file: Buffer): string | null {
  if (!file.includes(PACKAGE)) return null;
  const all = file.toString("latin1").matchAll(OBJECT);
  for (const [, label = "", path = ""] of all) {
    const name = [label, path].find(isProgram);
    if (name) return lastOf(name);
  }
  return null;
}

const MOST_NAMES = 5_000;
/** A program that hangs on a mail saved by Outlook. */
function attachedTo(file: Buffer): string | null {
  const text = file.toString("utf16le");
  let looked = 0;
  for (const { index, 0: ending } of text.matchAll(
    /\.[a-z\d-]{2,20}(?=\0)/gi
  )) {
    if (looked++ > MOST_NAMES) break;
    // Every address in it ends in one.
    if (/^\.com$/i.test(ending)) continue;
    const before = text.slice(Math.max(0, index - 200), index);
    const name = `${before.split(BETWEEN).at(-1)}${ending}`;
    if (isProgram(name)) return name.slice(-80);
  }
  return null;
}

const SHEET = Buffer.from([0x85, 0]);
const MOST_SHEETS = 200_000;
/** A sheet of the kind that held macros before there was VBA (BOUNDSHEET, type 1). */
function hasOldMacros(file: Buffer): boolean {
  let looked = 0;
  for (
    let at = file.indexOf(SHEET);
    at !== -1 && at + 12 < file.length && looked < MOST_SHEETS;
    at = file.indexOf(SHEET, at + 1)
  ) {
    looked++;
    const size = file.readUInt16LE(at + 2);
    const hidden = file.readUInt8(at + 8);
    const type = file.readUInt8(at + 9);
    const letters = file.readUInt8(at + 10);
    const isWide = file.readUInt8(at + 11);
    if (
      type === 1 &&
      hidden <= 3 &&
      letters > 0 &&
      letters <= 31 &&
      isWide <= 1 &&
      size === 8 + letters * (isWide ? 2 : 1)
    ) {
      return true;
    }
  }
  return false;
}

// --- RTF ----------------------------------------------------------------------------

/** Equation.3, OLE2Link and a browser, as RTF writes them: in digits. */
const ATTACKED =
  /4571756174696f6e2e33|02ce020000000000c000000000000046|c32ab2eac130cf11a7eb0000c05bae0b|4f4c45324c696e6b/;

export function lookAtRtf(bytes: Uint8Array): TScan {
  const text = latinOf(bytes);
  if (/\\\*\\template\s{0,20}[^{}]{0,300}(https?:|ftp:|\\\\\\\\)/i.test(text)) {
    return suspect("remote");
  }
  if (!/\\obj(data|autlink|update|html)/.test(text)) {
    return hasField(text) ? suspect("action") : CLEAN;
  }
  if (/\\obj(update|emb|autlink)/.test(text)) {
    const digits = text
      .replace(/\\\*?[a-z]+-?\d* ?|[\s{}]/gi, "")
      .toLowerCase();
    if (ATTACKED.test(digits)) return dangerous("exploit");
  }
  return suspect("action");
}

const MOST_FIELDS = 2_000;
/** A field that starts a program: `DDEAUTO cmd.exe`, in however many pieces. */
function hasField(text: string): boolean {
  let looked = 0;
  for (
    let at = text.indexOf("\\fldinst");
    at !== -1 && looked < MOST_FIELDS;
    at = text.indexOf("\\fldinst", at + 8)
  ) {
    looked++;
    const field = text
      .slice(at + 8, at + 400)
      .replace(/[{}]|\\\*|\\[a-z]+-?\d* ?/gi, "");
    if (/^\s*DDE(AUTO)?\b/i.test(field)) return true;
  }
  return false;
}

// --- Since 2007, and LibreOffice ------------------------------------------------------

const PART = 8 * 1024 * 1024;
const MOST_PARTS = 60;

/** A zip is a document when it has what one is made of, not only its table. */
export const isDocument = (entries: TEntry[]) => {
  const has = (what: RegExp) => entries.some(({ name }) => what.test(name));
  return (
    entries.some(({ name }) => name === "mimetype") ||
    (entries.some(({ name }) => name === "[Content_Types].xml") &&
      has(/^(word|xl|ppt|visio|docProps)\//i))
  );
};

export function lookAtDocument(
  bytes: Uint8Array,
  entries: TEntry[]
): { found: TScan; links: string[] } {
  const parts = (what: RegExp) =>
    entries.filter(({ name }) => what.test(name)).slice(0, MOST_PARTS);
  const read = (entry: TEntry) => {
    const part = beginningOf(bytes, entry, PART);
    return part ? latinOf(part) : "";
  };
  const links: string[] = [];
  const answer = (found: TScan) => ({ found, links });
  if (
    parts(/(^|\/)vbaProject\.bin$|^xl\/macrosheets\/|^(Basic|Scripts)\//i)
      .length > 0
  ) {
    return answer(suspect("macros"));
  }
  if (parts(/\/activeX\//i).length > 0) return answer(suspect("action"));
  for (const entry of parts(/_rels\/[^/]+\.rels$/i)) {
    for (const [link] of read(entry).matchAll(
      /<Relationship\b[^<>]{0,4000}>/gi
    )) {
      if (!/TargetMode\s{0,9}=\s{0,9}["']External/i.test(link)) continue;
      if (isFetched(link)) return answer(suspect("remote"));
      const to = /\bTarget\s{0,9}=\s{0,9}["']([^"']{1,2000})/i.exec(link)?.[1];
      if (to) links.push(to.replace(/&amp;/g, "&"));
    }
  }
  if (
    parts(/^xl\/externalLinks\/[^/]+\.xml$/i).some((entry) =>
      /<ddeLink\b/i.test(read(entry))
    ) ||
    parts(
      /^word\/(document|header\d*|footer\d*|footnotes|endnotes|comments)\.xml$/i
    ).some((entry) => hasDde(read(entry)))
  ) {
    return answer(suspect("action"));
  }
  return answer(CLEAN);
}

/**
 * Something outside that is fetched without asking: a template brings its macros
 * from there, and a picture on a server of Windows takes the password along.
 */
const isFetched = (link: string) =>
  /(attachedTemplate|oleObject|frame|subDocument)["']/i.test(link) ||
  /\bTarget\s{0,9}=\s{0,9}["'](mhtml|ms-[a-z]{1,40}|search-ms|javascript|vbscript|shell):/i.test(
    link
  ) ||
  (/\/(image|audio|video|media)["']/i.test(link) &&
    /\bTarget\s{0,9}=\s{0,9}["'](?:file:\/{0,3})?(?:\\\\|file:\/\/(?!\/|localhost))[\w.-]{1,200}[\\/]/i.test(
      link
    ));

/** The words of a field stand in as many pieces as Word likes. */
function hasDde(text: string): boolean {
  if (!text.includes("instr")) return false;
  const all = text.matchAll(
    /<w:instrText\b[^<>]{0,300}>([^<]{0,4000})|<w:fldChar\b[^<>]{0,300}"begin"|w:instr="([^"]{0,4000})"/g
  );
  const fields = [...all]
    .map(([, piece, whole]) => piece ?? `\n${whole ?? ""}\n`)
    .join("");
  return /^\s{0,20}"?\s{0,20}DDE(AUTO)?\b/im.test(fields);
}

// --- OneNote ------------------------------------------------------------------------

/** What stands before each file that is in a note. */
const KEPT = Buffer.from("e716e3bd65261145a4c48d4d0b7a9eac", "hex");
const MOST_KEPT = 200;
const COMMANDS =
  /<script|<hta:|createobject|wscript|powershell|@echo off|cmd(\.exe)? ?\/c/i;

export function lookAtNote(bytes: Uint8Array): TScan {
  const file = fileOf(bytes);
  let looked = 0;
  for (
    let at = file.indexOf(KEPT);
    at !== -1 && looked < MOST_KEPT;
    at = file.indexOf(KEPT, at + KEPT.length)
  ) {
    looked++;
    const inside = file.subarray(at + 36, at + 36 + 1024);
    if (
      ["program", "shortcut", "script", "disk"].includes(kindOf(inside)) ||
      COMMANDS.test(inside.toString("latin1").replace(/\0/g, ""))
    ) {
      return dangerous("inside");
    }
  }
  return suspect("unusual");
}

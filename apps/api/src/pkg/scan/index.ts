import { lookAtLink, type TScan, type TScanReason } from "@palaloe/contracts";
import { CLEAN, dangerous, lastOf, latinOf, suspect, worst } from "./found";
import {
  endingOf,
  HEAD,
  isMismatch,
  isUnusual,
  kindOf,
  readName,
  type TKind,
} from "./kinds";
import {
  isDocument,
  lookAtDocument,
  lookAtNote,
  lookAtOld,
  lookAtRtf,
} from "./office";
import { gzOf, rarOf, tarOf } from "./packed";
import { lookAtText } from "./page";
import { lookAtPdf } from "./pdf";
import { beginningOf, listOf, type TList } from "./zip";

/**
 * Whether a file someone sent is safe to hand to the team. It is read, never
 * opened: by its name, by its first bytes, by what an archive lists, and by what a
 * document would do by itself. This is no virus scanner with a list of a million
 * known ones. It knows the ways they are wrapped, which is how they get here.
 *
 * Nothing leaves this server for it. It runs in a process of its own (apart.ts): a
 * file is made by whoever sends it, and one that takes forever takes only that.
 * Even so every pattern in here has an end, `{0,300}` and never `*` over anything a
 * sender could make long.
 */

/** Counted up when it learns something, so a file it let through is looked at again. */
export const RULES = 2;

/** An archive in an archive in an archive: then someone has something to hide. */
const DEPTH = 3;
const MOST_INSIDE = 32 * 1024 * 1024;
/** Entries whose first bytes are looked at; their names all are. */
const MOST_LOOKS = 400;
/**
 * What one file may cost, whatever is packed in it: an archive full of archives
 * would keep this server busy for as long as its sender likes.
 */
type TRoom = { bytes: number; looks: number };
const BOMB_BYTES = 2 * 1024 ** 3;
const BOMB_RATIO = 200;

/** In two halves, or a scanner would take this file for one. */
const TEST_FILE = [
  "X5O!P%@AP[4\\PZX54(P^)7CC)7}$",
  "EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*",
].join("");

export function scan(
  bytes: Uint8Array,
  { name, mimeType = null }: { name: string; mimeType?: string | null }
): TScan {
  const room = { bytes: MOST_INSIDE, looks: MOST_LOOKS };
  return byItself(bytes, name, mimeType) ?? look(bytes, name, 0, room);
}

/** One too large to hold: its name and beginning still say a lot. */
export function scanBeginning(head: Uint8Array, name: string): TScan {
  const found = byItself(head, name, null);
  return found?.verdict === "dangerous" ? found : suspect("large");
}

const PROGRAM_TYPES =
  /x-msdownload|x-msdos|x-ms-installer|x-dosexec|x-executable|x-sh\b|java-archive|android\.package|x-iso9660|x-apple-diskimage/i;

const RUNS: Partial<Record<TKind, TScanReason>> = {
  program: "program",
  shortcut: "program",
  script: "program",
  disk: "disk",
};

/** One that says ".txt" or ".py" is opened to be read, whatever it begins with. */
const runs = (kind: TKind, name: string): TScanReason | undefined =>
  kind === "script" && endingOf(name) ? undefined : RUNS[kind];

const isProgram = (name: string) => ![null, "macros"].includes(readName(name));

/** By its name and first bytes, before anything in it is read. */
function byItself(
  bytes: Uint8Array,
  name: string,
  mimeType: string | null
): TScan | null {
  const kind = kindOf(bytes);
  const named = readName(name);
  // "Penawaran toko.com" is a PDF named after a shop.
  const isAddress =
    endingOf(name) === "com" && !["program", "unknown"].includes(kind);
  if (named && named !== "macros" && !isAddress) return dangerous(named);
  const reason = runs(kind, name);
  if (reason) {
    // Whoever calls a program "Invoice.pdf" means it.
    return dangerous(
      reason === "program" && endingOf(name) ? "posing" : reason
    );
  }
  if (mimeType && PROGRAM_TYPES.test(mimeType)) return dangerous("program");
  if (bytes.length < 200 && latinOf(bytes).startsWith(TEST_FILE)) {
    return dangerous("test");
  }
  return null;
}

/** A trap in a document is a trap: whoever opens the one opens the other. */
function trapIn(links: string[]): TScan {
  for (const link of links.slice(0, 500)) {
    const look = lookAtLink(link);
    if (look?.verdict === "dangerous") return suspect("link", look.host);
  }
  return CLEAN;
}

function look(
  bytes: Uint8Array,
  name: string,
  depth: number,
  room: TRoom
): TScan {
  const found = byItself(bytes, name, null);
  if (found) return found;
  const kind = kindOf(bytes);
  if (kind === "archive") return lookAtPacked(bytes, name, depth, room);
  if (kind === "tar") {
    const files = tarOf(bytes).map(({ name, data }) => ({
      name,
      read: () => data,
    }));
    return lookAtMany(files, depth, room);
  }
  const doubts: (TScan | null)[] = [];

  // A zip is read from its end. So one can stand behind a picture or a PDF, which
  // then is both; on its own that is only odd.
  const list = listOf(bytes);
  if (kind === "zip" && !list) return suspect("closed");
  if (list && (kind === "zip" || list.entries.length > 0)) {
    const inside = lookInside(bytes, list, name, kind, depth, room);
    if (inside.verdict === "dangerous") return inside;
    if (kind === "zip") doubts.push(inside);
  }
  if (readName(name) === "macros") doubts.push(suspect("macros"));
  if (kind === "office") doubts.push(lookAtOld(bytes, name));
  if (kind === "rtf") doubts.push(lookAtRtf(bytes));
  if (kind === "note") doubts.push(lookAtNote(bytes));
  if (kind === "pdf") {
    const { found, links } = lookAtPdf(bytes);
    doubts.push(found, trapIn(links));
  }
  if (kind === "unknown" || kind === "media") {
    const { found, links } = lookAtText(bytes, name);
    doubts.push(found, trapIn(links));
  }
  if (isUnusual(name)) doubts.push(suspect("unusual"));
  if (isMismatch(name, kind)) doubts.push(suspect("mismatch"));
  return worst(...doubts);
}

// --- Archives -------------------------------------------------------------------

/** Out of the folder it is unpacked in, and into one where things start by themselves. */
const climbs = (path: string) =>
  /(^|[\\/])\.\.([\\/]|$)|^[A-Za-z]:[\\/]|^[\\/]{2}/.test(path);

/** By nothing but the names in it. */
function byNames(names: string[]): TScan | null {
  const program = names.find(isProgram);
  if (program !== undefined) return dangerous("inside", lastOf(program));
  const out = names.find(climbs);
  return out === undefined ? null : dangerous("climbs", lastOf(out));
}

type TInside = { name: string; read: () => Uint8Array | null };

/** Files that can be had whole. */
function lookAtMany(files: TInside[], depth: number, room: TRoom): TScan {
  const named = byNames(files.map(({ name }) => name));
  if (named) return named;
  let doubt: TScan | null = null;
  for (const { name, read } of files) {
    const own = lastOf(name);
    if (room.looks-- <= 0) return doubt ?? suspect("closed");
    const file = depth < DEPTH ? read() : null;
    if (!file) {
      doubt ??= suspect("closed", own);
      continue;
    }
    const inner = look(file, own, depth + 1, room);
    if (inner.verdict === "dangerous") return within(inner, own);
    if (inner.verdict === "suspect") doubt ??= within(inner, own);
  }
  return doubt ?? CLEAN;
}

/** What was found in one that is inside: named after whichever it is about. */
const within = (inner: TScan, name: string): TScan =>
  inner.verdict === "dangerous"
    ? dangerous(
        "inside",
        inner.reason === "inside" ? (inner.detail ?? name) : name
      )
    : { ...inner, detail: inner.detail ?? name };

function lookAtPacked(
  bytes: Uint8Array,
  name: string,
  depth: number,
  room: TRoom
): TScan {
  if (bytes[0] === 0x52 && bytes[1] === 0x61) {
    const rar = rarOf(bytes);
    if (!rar) return suspect("closed");
    if (rar.climbs) return dangerous("climbs");
    return byNames(rar.names) ?? suspect(rar.isLocked ? "locked" : "closed");
  }
  if (bytes[0] === 0x1f && bytes[1] === 0x8b && depth < DEPTH) {
    const inside = gzOf(bytes, room.bytes);
    if (!inside) return suspect("closed");
    room.bytes -= inside.length;
    // "foto.tar.gz", "foto.tgz", "logo.svgz", "laporan.pdf.gz"
    const own = lastOf(name)
      .replace(/\.gz(ip)?$/i, "")
      .replace(/\.tgz$/i, ".tar")
      .replace(/\.svgz$/i, ".svg");
    const inner = look(inside, own, depth + 1, room);
    return inner.verdict === "clean" ? CLEAN : within(inner, own);
  }
  return suspect("closed");
}

/** What is opened to be looked into; a picture says it all with its first bytes. */
const DEEP: readonly TKind[] = [
  "zip",
  "archive",
  "tar",
  "office",
  "rtf",
  "note",
  "pdf",
];
const TEXTS =
  /^(x?html?|xht|shtml?|mht(ml)?|svgz?|xml|xslt?|eml|csv|iqy|slk|doc|xls)$/;

function lookInside(
  bytes: Uint8Array,
  { entries, before, isTwoFaced, isCut }: TList,
  name: string,
  kind: TKind,
  depth: number,
  room: TRoom
): TScan {
  const names = new Set(entries.map((entry) => entry.name));
  const has = (what: RegExp) => entries.some((entry) => what.test(entry.name));

  // An app under any other name: "Undangan.pdf".
  if (
    [
      "AndroidManifest.xml",
      "classes.dex",
      "AppxManifest.xml",
      "AppxMetadata/AppxBundleManifest.xml",
    ].some((one) => names.has(one)) ||
    (names.has("META-INF/MANIFEST.MF") && has(/\.class$/i))
  ) {
    return dangerous("posing");
  }
  const total = entries.reduce((sum, { size }) => sum + size, 0);
  if (total > BOMB_BYTES && total / bytes.length > BOMB_RATIO) {
    return dangerous("bomb");
  }
  const files = entries.filter((entry) => !entry.name.endsWith("/"));
  const named = byNames(files.map((entry) => entry.name));
  if (named) return named;

  let doubt: TScan | null = null;
  // One archive in front of another: some programs show the first, some the last.
  if (kind === "zip" && before > 0) {
    const first =
      depth < DEPTH
        ? look(bytes.subarray(0, before), name, depth + 1, room)
        : CLEAN;
    if (first.verdict === "dangerous") return first;
    doubt = suspect("two");
  }
  if (isTwoFaced) doubt ??= suspect("two");
  if (isCut) doubt ??= suspect("closed");

  const isDoc = isDocument(entries);
  for (const entry of files) {
    if (room.looks-- <= 0) {
      if (!isDoc) doubt ??= suspect("closed");
      break;
    }
    const own = lastOf(entry.name);
    const inner = lookAt(bytes, entry, own, depth, isDoc, room);
    if (inner?.verdict === "dangerous") return inner;
    // Word keeps things in there that nobody can open by themselves.
    const isParts =
      isDoc && ["closed", "mismatch"].includes(inner?.reason ?? "");
    if (!isParts) doubt ??= inner;
  }
  if (isDoc) {
    const { found, links } = lookAtDocument(bytes, entries);
    return worst(found, doubt, trapIn(links));
  }
  if (isMismatch(name, "zip")) return suspect("mismatch");
  return doubt ?? CLEAN;
}

/** Null: nothing to say of it. */
function lookAt(
  bytes: Uint8Array,
  entry: TList["entries"][number],
  own: string,
  depth: number,
  isDoc: boolean,
  room: TRoom
): TScan | null {
  if (entry.isLocked) return suspect("locked", own);
  const head = beginningOf(bytes, entry, HEAD);
  if (!head) return suspect("closed", own);
  const kind = kindOf(head);
  if (runs(kind, entry.name)) return dangerous("inside", own);
  const isDeep =
    DEEP.includes(kind) ||
    (!isDoc && kind === "unknown" && TEXTS.test(endingOf(entry.name)));
  if (!isDeep) return null;
  if (depth >= DEPTH || entry.size > room.bytes) return suspect("closed", own);
  const whole = beginningOf(bytes, entry, room.bytes);
  if (!whole) return suspect("closed", own);
  room.bytes -= whole.length;
  const inner = look(whole, own, depth + 1, room);
  return inner.verdict === "clean" ? null : within(inner, own);
}

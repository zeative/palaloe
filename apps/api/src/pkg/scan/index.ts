import type { TScan, TScanReason } from "@palaloe/contracts";
import {
  endingOf,
  HEAD,
  isMismatch,
  kindOf,
  readName,
  type TKind,
} from "./kinds";
import { beginningOf, entriesOf, type TEntry } from "./zip";

/**
 * Whether a file someone sent is safe to hand to the team. It is read, never
 * opened: by its name, by its first bytes, by what an archive lists, and by what a
 * document would do by itself. This is no virus scanner with a list of a million
 * known ones. It knows the ways they are wrapped, which is how they get here.
 *
 * Nothing leaves this server for it.
 */

/** An archive in an archive in an archive: then someone has something to hide. */
const DEPTH = 2;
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

const clean: TScan = { verdict: "clean" };
const dangerous = (reason: TScanReason, detail?: string): TScan => ({
  verdict: "dangerous",
  reason,
  ...(detail ? { detail: detail.slice(0, 200) } : {}),
});
const suspect = (reason: TScanReason, detail?: string): TScan => ({
  ...dangerous(reason, detail),
  verdict: "suspect",
});

/** In two halves, or a scanner would take this file for one. */
const TEST_FILE = [
  "X5O!P%@AP[4\\PZX54(P^)7CC)7}$",
  "EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*",
].join("");

const textIn = (bytes: Uint8Array) => fileOf(bytes).toString("latin1");

export function scan(
  bytes: Uint8Array,
  { name, mimeType = null }: { name: string; mimeType?: string | null }
): TScan {
  return look(bytes, name, mimeType, 0, {
    bytes: MOST_INSIDE,
    looks: MOST_LOOKS,
  });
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

/** By its name and first bytes, before anything in it is read. */
function byItself(
  bytes: Uint8Array,
  name: string,
  mimeType: string | null
): TScan | null {
  const named = readName(name);
  if (named && named !== "macros") return dangerous(named);
  const reason = runs(kindOf(bytes), name);
  if (reason) {
    // Whoever calls a program "Invoice.pdf" means it.
    return dangerous(
      reason === "program" && endingOf(name) ? "posing" : reason
    );
  }
  if (mimeType && PROGRAM_TYPES.test(mimeType)) return dangerous("program");
  if (bytes.length < 200 && textIn(bytes).startsWith(TEST_FILE)) {
    return dangerous("test");
  }
  return null;
}

function look(
  bytes: Uint8Array,
  name: string,
  mimeType: string | null,
  depth: number,
  room: TRoom
): TScan {
  const found = byItself(bytes, name, mimeType);
  if (found) return found;
  const kind = kindOf(bytes);
  if (kind === "archive") return suspect("closed");
  // A zip is read from its end. So one can stand behind a picture or a PDF, which
  // then is both; on its own that is only odd.
  const entries = entriesOf(bytes);
  if (kind === "zip" && !entries) return suspect("closed");
  if (entries && (kind === "zip" || entries.length > 0)) {
    const inside = lookInside(bytes, entries, name, depth, room);
    if (inside.verdict === "dangerous") return inside;
    if (kind === "zip" && inside.verdict !== "clean") return inside;
  }
  if (kind === "office" && fileOf(bytes).includes(INSTALLER)) {
    return dangerous(endingOf(name) ? "posing" : "program");
  }
  // Word and Excel wrap one with a password like that, whatever its name says.
  if (kind === "office" && fileOf(bytes).includes(ENCRYPTED)) {
    return suspect("locked");
  }
  if (readName(name) === "macros") return suspect("macros");
  if (kind === "office" && hasMacros(bytes)) return suspect("macros");
  if (kind === "rtf" && /\\obj(data|autlink|update)/.test(textIn(bytes))) {
    return suspect("action");
  }
  if (kind === "pdf") {
    const pdf = textIn(bytes);
    const carried = [...pdf.matchAll(/\/UF?\s*\(([^)]{1,300})\)/g)]
      .map(([, one = ""]) => one)
      .find((one) => !["macros", null].includes(readName(one)));
    if (carried && pdf.includes("/EmbeddedFile")) {
      return dangerous("inside", carried);
    }
    if (acts(pdf)) return suspect("action");
  }
  if (isPage(bytes, name)) return suspect("script");
  return isMismatch(name, kind) ? suspect("mismatch") : clean;
}

const fileOf = (bytes: Uint8Array) =>
  Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);

/** An .msi is wrapped like an old Word file; this is what Windows knows it by. */
const INSTALLER = Buffer.from("84100c0000000000c000000000000046", "hex");

const ENCRYPTED = Buffer.from("EncryptedPackage", "utf16le");

/** The name of the part that holds them, as Office before 2007 writes it. */
const hasMacros = (bytes: Uint8Array) => {
  const file = fileOf(bytes);
  return (
    file.includes("_VBA_PROJECT") ||
    file.includes(Buffer.from("_VBA_PROJECT", "utf16le"))
  );
};

/**
 * Starts a program, or runs a script by itself. A script alone is in many a form
 * that adds up its fields, and a file in one is how invoices carry their figures.
 */
const acts = (pdf: string) =>
  /\/(Launch|RichMedia)\b/.test(pdf) ||
  (/\/(JavaScript|JS)\b/.test(pdf) && /\/(OpenAction|AA)\b/.test(pdf));

const isPage = (bytes: Uint8Array, name: string) =>
  /^(x?html?|mht(ml)?|svg|shtml)$/.test(endingOf(name)) &&
  /<script|javascript:|\son\w+\s*=/i.test(textIn(bytes));

// --- Archives -------------------------------------------------------------------

const last = (path: string) => path.split("/").at(-1) || path;

function lookInside(
  bytes: Uint8Array,
  entries: TEntry[],
  name: string,
  depth: number,
  room: TRoom
): TScan {
  const names = new Set(entries.map((entry) => entry.name));

  // An app under any other name: "Undangan.pdf".
  if (names.has("AndroidManifest.xml") || names.has("classes.dex")) {
    return dangerous("posing");
  }
  if (names.has("META-INF/MANIFEST.MF") && has(entries, /\.class$/i)) {
    return dangerous("posing");
  }

  const total = entries.reduce((sum, { size }) => sum + size, 0);
  if (total > BOMB_BYTES && total / bytes.length > BOMB_RATIO) {
    return dangerous("bomb");
  }

  let doubt: TScan | null = null;
  const files = entries.filter((entry) => !entry.name.endsWith("/"));
  for (const entry of files) {
    const named = readName(entry.name);
    if (named && named !== "macros") {
      return dangerous("inside", last(entry.name));
    }
  }
  const isDocument = names.has("[Content_Types].xml");
  for (const entry of files) {
    if (room.looks-- <= 0) break;
    const inner = lookAt(bytes, entry, depth, isDocument, room);
    if (inner?.verdict === "dangerous") return inner;
    doubt ??= inner;
  }
  if (isDocument) {
    if (has(entries, /(^|\/)vbaProject\.bin$/i)) return suspect("macros");
    if (loadsTemplate(bytes, entries)) return suspect("remote");
    return clean;
  }
  if (isMismatch(name, "zip")) return suspect("mismatch");
  return doubt ?? clean;
}

const has = (entries: TEntry[], what: RegExp) =>
  entries.some(({ name }) => what.test(name));

function lookAt(
  bytes: Uint8Array,
  entry: TEntry,
  depth: number,
  isDocument: boolean,
  room: TRoom
): TScan | null {
  if (entry.isLocked) return suspect("locked", last(entry.name));
  const head = beginningOf(bytes, entry, HEAD);
  if (!head) return isDocument ? null : suspect("closed", last(entry.name));
  const kind = kindOf(head);
  if (runs(kind, entry.name)) return dangerous("inside", last(entry.name));
  if (kind === "archive") return suspect("closed", last(entry.name));
  if (kind !== "zip" || isDocument) return null;
  if (depth >= DEPTH || entry.size > room.bytes) {
    return suspect("closed", last(entry.name));
  }
  const whole = beginningOf(bytes, entry, room.bytes);
  if (!whole) return suspect("closed", last(entry.name));
  room.bytes -= whole.length;
  const inner = look(whole, last(entry.name), null, depth + 1, room);
  if (inner.verdict === "clean") return null;
  return inner.verdict === "dangerous"
    ? dangerous("inside", last(entry.name))
    : { ...inner, detail: inner.detail ?? last(entry.name) };
}

/** A document whose template is on someone's server brings its macros from there. */
function loadsTemplate(bytes: Uint8Array, entries: TEntry[]): boolean {
  return entries
    .filter(({ name }) => /_rels\/[^/]+\.rels$/i.test(name))
    .slice(0, 50)
    .some((entry) => {
      const links = beginningOf(bytes, entry, 256 * 1024);
      return (
        links !== null &&
        (textIn(links).match(/<Relationship\b[^>]*>/gi) ?? []).some(
          (link) =>
            /TargetMode\s*=\s*["']External/i.test(link) &&
            /(attachedTemplate|oleObject|frame|subDocument)["']/i.test(link)
        )
      );
    });
}

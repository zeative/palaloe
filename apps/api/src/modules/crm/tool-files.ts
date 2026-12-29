import {
  CRM_UPLOAD_MEDIA,
  type TCrmKnowledgeFile,
  type TCrmUploadMediaType,
} from "@palaloe/contracts";
import { ulid } from "ulid";
import { fetchOutside } from "$lib/outside";
import * as Discord from "$pkg/discord";
import { log } from "$pkg/logger";
import { kindOf, type TKind } from "$pkg/scan/kinds";
import * as Storage from "$pkg/storage";
import { type TChatPlatform, takesFile } from "./ai-prompt";
import * as Files from "./files.service";

/**
 * Files a tool came up with, for the AI to send: an invoice, a video someone asked
 * for. They are numbered in what the model reads, so it never has to copy an address,
 * and none goes out that was not in an answer of a tool. What a chat does not take as
 * a file goes out as a link.
 */

export type TToolFile = {
  /** What it is, as far as its place in the answer tells. */
  label: string;
} & ({ url: string } | { bytes: Uint8Array; type: string });

/** Of one answer. More is a catalogue rather than something to send. */
const MOST_FOUND = 10;
const MOST_NODES = 5_000;
const MOST_BYTES = 25 * 1024 * 1024;
const MOST_MS = 45_000;

// --- Finding them ---------------------------------------------------------------------

const ENDS_AS_FILE = /\.(jpe?g|png|mp4|mp3|m4a|ogg|pdf|docx|xlsx|csv|txt)$/i;
const FILE_WORD =
  /download|video|image|photo|picture|foto|gambar|audio|music|sound|file|berkas|media|attachment|document|dokumen|pdf|invoice|receipt|kwitansi|voucher|cover|thumb|poster|slide|play|(^|[._])(hd|sd|mp4|mp3|jpg|png|src)([._]|$)/i;
/** What stands beside an address and says which of them it is. */
const SAYS_WHICH =
  /^(type|format|ext|extension|mime|mimetype|quality|resolution|label|name|title)$/i;

const isAddress = (text: string) =>
  /^https?:\/\/\S+$/.test(text) && text.length <= 4_000 && URL.canParse(text);
const lastPart = (url: string) => {
  const part = new URL(url).pathname.split("/").findLast(Boolean) ?? "";
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
};

type TSeen = { url: string; label: string; fit: number };

function inData(data: unknown): TSeen[] {
  const seen: TSeen[] = [];
  let nodes = 0;
  const walk = (value: unknown, path: string[], beside: string) => {
    if (++nodes > MOST_NODES || path.length > 10) return;
    if (typeof value === "string") {
      if (!isAddress(value)) return;
      const at = path.slice(-4).join(".");
      seen.push({
        url: value,
        label: [at, beside].filter(Boolean).join(", "),
        fit: ENDS_AS_FILE.test(new URL(value).pathname)
          ? 2
          : FILE_WORD.test(`${at}.${beside}`)
            ? 1
            : 0,
      });
    } else if (Array.isArray(value)) {
      value.forEach((one, i) => {
        walk(one, [...path, String(i + 1)], beside);
      });
    } else if (value && typeof value === "object") {
      const entries = Object.entries(value);
      const says = entries
        .filter(
          ([name, one]) =>
            SAYS_WHICH.test(name) &&
            (typeof one === "string" || typeof one === "number") &&
            !isAddress(String(one))
        )
        .map(([, one]) => String(one).replace(/\s+/g, " ").slice(0, 40))
        .slice(0, 3)
        .join(", ");
      for (const [name, one] of entries) walk(one, [...path, name], says);
    }
  };
  walk(data, [], "");
  return seen;
}

const IN_TEXT = /https?:\/\/[^\s"'<>\\)\]}]+/g;
const inText = (text: string): TSeen[] =>
  (text.slice(0, 200_000).match(IN_TEXT) ?? [])
    .map((one) => one.replace(/[.,;:!?]+$/, ""))
    .filter(isAddress)
    .map((url) => ({
      url,
      label: "",
      fit: ENDS_AS_FILE.test(new URL(url).pathname) ? 2 : 0,
    }));

/** What of an answer may be a file. */
export function filesIn(
  { data, text }: { data?: unknown; text: string },
  /** Those it handed over as such. */
  along: TToolFile[] = []
): TToolFile[] {
  const seen = data && typeof data === "object" ? inData(data) : inText(text);
  const known = new Set(
    along.flatMap((file) => ("url" in file ? file.url : []))
  );
  const found = seen
    .filter(({ fit }) => fit > 0)
    .filter(({ url }) => !known.has(url) && known.add(url))
    .toSorted((a, b) => b.fit - a.fit)
    .slice(0, MOST_FOUND)
    .map(({ url, label }) => ({ url, label }));
  return [...along, ...found];
}

/** For the model, after the answer they were in. `first` is the number of the first. */
export function linesOf(files: TToolFile[], first: number): string {
  if (files.length === 0) return "";
  const lines = files.map((file, i) => {
    const name = "url" in file ? lastPart(file.url).slice(-40) : file.type;
    const about = [file.label, name].filter(Boolean).join(", ");
    return `${first + i}. ${about.slice(0, 160)}`;
  });
  return `\n\n[Files in this answer. To send one along with your reply, put its number in \`files\`:\n${lines.join("\n")}]`;
}

// --- Bringing them in ---------------------------------------------------------------

const starts = (bytes: Uint8Array, sign: string, at = 0) =>
  Buffer.from(bytes.subarray(at, at + sign.length)).toString("latin1") === sign;

/** What it is by what is in it; what a server calls it only decides between two. */
export function typeOf(
  bytes: Uint8Array,
  { type, name }: { type: string; name: string }
): TCrmUploadMediaType | null {
  if (starts(bytes, "\xff\xd8\xff")) return "image/jpeg";
  if (starts(bytes, "\x89PNG\r\n\x1a\n")) return "image/png";
  if (starts(bytes, "%PDF-")) return "application/pdf";
  if (starts(bytes, "ftyp", 4)) {
    const brand = Buffer.from(bytes.subarray(8, 12)).toString("latin1");
    if (/^(qt|avi|avif|avis|hei|mif1|msf1)/.test(brand)) return null;
    return brand.startsWith("M4A") || type.startsWith("audio/")
      ? "audio/mp4"
      : "video/mp4";
  }
  if (starts(bytes, "OggS")) {
    return type.startsWith("video/") ? null : "audio/ogg";
  }
  const isFrame = bytes[0] === 0xff && ((bytes[1] ?? 0) & 0xe6) === 0xe2;
  if (starts(bytes, "ID3") || isFrame) return "audio/mpeg";
  if (starts(bytes, "PK\x03\x04")) {
    const inside = Buffer.from(bytes);
    if (inside.includes("word/document.xml")) {
      return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    }
    return inside.includes("xl/workbook.xml")
      ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
      : null;
  }
  const isCsv = type === "text/csv" || /\.csv$/i.test(name);
  if (!isCsv && type !== "text/plain") return null;
  // Many servers call whatever they do not know "text/plain".
  if (bytes.includes(0) || kindOf(bytes) !== "unknown") return null;
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
  return isCsv ? "text/csv" : "text/plain";
}

/** "Invoice 2041.pdf": nothing in it that a phone or a server reads as more. */
function nameFor(given: string, type: TCrmUploadMediaType) {
  const { ext } = CRM_UPLOAD_MEDIA[type];
  const stem = given
    .replace(/\.[a-z0-9]{1,5}$/i, "")
    .replace(/[^\p{L}\p{N} _().-]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
  return `${stem || "file"}.${ext}`;
}

/** Nobody was promised one of these, and not as a link either. */
const NEVER = new Set<TKind>([
  "program",
  "shortcut",
  "disk",
  "zip",
  "archive",
  "tar",
  "script",
]);
/** What only shows something, and can go out as a link without a closer look. */
const SHOWS = new Set<TKind>(["image", "media", "pdf"]);

/** The file, kept here to be sent; null when it can only go out as a link. */
async function bring(
  file: TToolFile,
  platform: TChatPlatform
): Promise<TCrmKnowledgeFile | null> {
  const got =
    "url" in file
      ? await fetchOutside(file.url, {
          most: MOST_BYTES,
          timeoutMs: MOST_MS,
          takesPart: true,
        })
      : { bytes: file.bytes, type: file.type, filename: null, isWhole: true };
  const name = got.filename ?? ("url" in file ? lastPart(file.url) : "");
  const mimeType = got.isWhole
    ? typeOf(got.bytes, { type: got.type, name })
    : null;
  const kind = kindOf(got.bytes);
  if (!mimeType && NEVER.has(kind)) throw new Error(`It is a ${kind}`);
  if (!got.isWhole) {
    if (SHOWS.has(kind)) return null;
    throw new Error("It is too large to look into");
  }
  const filename = mimeType ? nameFor(name, mimeType) : name || "file";
  const about = { name: filename, mimeType: mimeType ?? got.type };
  if (!(await Files.isSafe(got.bytes, about))) {
    throw new Error("It may be dangerous");
  }
  if (!mimeType || !takesFile(platform, mimeType)) return null;
  const { ext, maxBytes } = CRM_UPLOAD_MEDIA[mimeType];
  const most = platform === "DISCORD" ? Discord.MAX_FILE : maxBytes;
  if (got.bytes.byteLength > Math.min(most, maxBytes)) return null;
  const url = await Storage.put(
    `attachments/${ulid()}.${ext}`,
    got.bytes,
    mimeType
  );
  return { url, name: filename, filename, mimeType };
}

/** Those that can go out as files, and the addresses of those that cannot. */
export async function bringAll(
  chosen: TToolFile[],
  platform: TChatPlatform
): Promise<{ files: TCrmKnowledgeFile[]; links: string[] }> {
  const files: TCrmKnowledgeFile[] = [];
  const links: string[] = [];
  for (const file of chosen) {
    try {
      const own = await bring(file, platform);
      if (own) files.push(own);
      else if ("url" in file) links.push(file.url);
    } catch (error) {
      const reason = error instanceof Error ? error.message : "It failed";
      log.warn("A file of a tool was not sent", { reason });
    }
  }
  return { files, links };
}

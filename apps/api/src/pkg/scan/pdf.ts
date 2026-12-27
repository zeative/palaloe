import { constants, inflateSync } from "node:zlib";
import type { TScan } from "@palaloe/contracts";
import { CLEAN, dangerous, fileOf, lastOf, suspect } from "./found";
import { readName } from "./kinds";

/** What a PDF would do by itself, and what it carries. */

const MOST_UNPACKED = 16 * 1024 * 1024;
const MOST_STREAMS = 2_000;

/** Its text, with what is packed in object streams, and its names written plainly. */
function textOf(bytes: Uint8Array): string {
  const file = fileOf(bytes);
  const raw = file.toString("latin1");
  const parts = [raw];
  let room = MOST_UNPACKED;
  let looked = 0;
  for (
    let at = raw.indexOf("/ObjStm");
    at !== -1 && room > 0 && looked < MOST_STREAMS;
    at = raw.indexOf("/ObjStm", at + 7)
  ) {
    looked++;
    const begins = raw.slice(at, at + 1000).indexOf("stream");
    if (begins === -1) continue;
    let from = at + begins + 6;
    if (raw[from] === "\r") from++;
    if (raw[from] === "\n") from++;
    const ends = raw.indexOf("endstream", from);
    try {
      const text = inflateSync(
        file.subarray(from, ends === -1 ? undefined : ends),
        { finishFlush: constants.Z_SYNC_FLUSH, maxOutputLength: room }
      ).toString("latin1");
      room -= text.length;
      parts.push(text);
    } catch {
      // Packed another way, or more than there is room for.
    }
  }
  // "/J#61vaScript" is "/JavaScript" to whoever opens it.
  return parts
    .join("\n")
    .replace(/\/[\w#]{0,40}#[\da-fA-F]{2}[\w#]{0,40}/g, (name) =>
      name.replace(/#([\da-fA-F]{2})/g, (_, code) =>
        String.fromCharCode(Number.parseInt(code, 16))
      )
    );
}

/** "\xfe\xff" before it: two bytes a letter. */
const plain = (text: string) =>
  text.startsWith("\xfe\xff") ? text.slice(2).replace(/\0/g, "") : text;

/** The strings behind a key, "(like this)" and "<6c696b65>". */
function stringsAt(text: string, key: string): string[] {
  const all = new RegExp(
    String.raw`/(?:${key})\s{0,20}(?:\(((?:\\[^]|[^\\()]){0,600})\)|<([\da-fA-F\s]{2,2400})>)`.replace(
      "[^]",
      "[\\s\\S]"
    ),
    "g"
  );
  return [...text.matchAll(all)].map(([, round, angled]) =>
    plain(
      round === undefined
        ? Buffer.from((angled ?? "").replace(/\s/g, ""), "hex").toString(
            "latin1"
          )
        : round
            .replace(/\\([()\\])/g, "$1")
            .replace(/\\([0-7]{3})/g, (_, code) =>
              String.fromCharCode(Number.parseInt(code, 8) & 255)
            )
    )
  );
}

/** What a form program writes by itself: a number or a date laid out. */
const FORM_SCRIPT = /^\s*(?:AF[A-Z]\w{1,40}\s?\([^;]{0,300}\)\s?;?\s?){0,20}$/;

/**
 * Starts a program, or runs a script by itself. A script alone is in many a form
 * that adds up its fields, and a file in one is how invoices carry their figures.
 */
function actionIn(text: string): boolean {
  if (/\/(Launch|RichMedia)\b/.test(text)) return true;
  if (!/\/(OpenAction|AA)\b/.test(text)) return false;
  if (/\/(JavaScript|JS)\b/.test(text)) {
    const scripts = stringsAt(text, "JS");
    const isElsewhere = /\/JS\s{0,20}\d{1,10}\s\d{1,5}\sR/.test(text);
    if (
      isElsewhere ||
      scripts.length === 0 ||
      !scripts.every((script) => FORM_SCRIPT.test(script))
    ) {
      return true;
    }
  }
  return goesByItself(text);
}

const GOES = "(?:URI|SubmitForm|GoToR|GoToE)";
/** Opens an address as soon as it is opened itself. */
function goesByItself(text: string): boolean {
  if (new RegExp(`/OpenAction\\s{0,20}<<[^>]{0,200}/${GOES}\\b`).test(text)) {
    return true;
  }
  const id = /\/OpenAction\s{0,20}(\d{1,10})\s\d{1,5}\sR/.exec(text)?.[1];
  return (
    id !== undefined &&
    new RegExp(
      `(?:^|[\\r\\n ])${id} \\d{1,5} obj\\s{0,20}<<[^>]{0,200}/S\\s{0,20}/${GOES}\\b`
    ).test(text)
  );
}

export function lookAtPdf(bytes: Uint8Array): {
  found: TScan;
  links: string[];
} {
  const text = textOf(bytes);
  const links = stringsAt(text, "URI");
  if (text.includes("/EmbeddedFile")) {
    const carried = stringsAt(text, "UF|F|Desc").find(
      (name) => ![null, "macros"].includes(readName(name))
    );
    if (carried) return { found: dangerous("inside", lastOf(carried)), links };
  }
  return { found: actionIn(text) ? suspect("action") : CLEAN, links };
}

import type { TScan } from "@palaloe/contracts";
import { CLEAN, dangerous, fileOf, lastOf, latinOf, suspect } from "./found";
import { endingOf, readName } from "./kinds";

/**
 * What a browser, a mail program or a sheet makes of plain text. A page that is
 * sent as a file is hardly ever meant well: most of them ask for a password, or put
 * a program together out of letters.
 */

export function lookAtText(
  bytes: Uint8Array,
  name: string
): { found: TScan; links: string[] } {
  const ending = endingOf(name);
  const text = lettersOf(bytes);
  if (
    ending === "eml" ||
    /^mht(ml)?$/.test(ending) ||
    /^mime-version:/i.test(text.slice(0, 400))
  ) {
    const found = lookAtMail(text);
    if (found.verdict !== "clean") return { found, links: [] };
  }
  if (ending === "csv") return { found: lookAtSheet(text), links: [] };
  return isPage(ending, text)
    ? lookAtPage(text, ending)
    : { found: CLEAN, links: [] };
}

function lettersOf(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) {
    return fileOf(bytes).toString("utf16le");
  }
  if (bytes[0] === 0xfe && bytes[1] === 0xff) {
    const even = Buffer.from(bytes).subarray(0, bytes.length & ~1);
    return even.swap16().toString("utf16le");
  }
  return latinOf(bytes);
}

const isPage = (ending: string, text: string) =>
  /^(x?html?|xht|shtml?|mht(ml)?|svgz?)$/.test(ending) ||
  // Also under the name of something harmless, when it says so itself.
  (/^(xml|xslt?)$/.test(ending) &&
    /w3\.org\/(1999\/xhtml|2000\/svg|1999\/XSL|TR\/WD-xsl)/i.test(text));

/** A program that hangs on it, or a document of Word written down as a mail. */
function lookAtMail(text: string): TScan {
  const names = text.matchAll(
    /(?:file)?name\*?\d?\*?=\s{0,9}"?([^"\r\n;]{1,300})/gi
  );
  for (const [, name = ""] of names) {
    if (![null, "macros"].includes(readName(name.trim()))) {
      return dangerous("inside", lastOf(name.trim()));
    }
  }
  return /QWN0aXZlTWltZ|application\/x-mso/i.test(text)
    ? suspect("macros")
    : CLEAN;
}

/** A cell that starts a program: `=cmd|'/c …'!A0`. */
const lookAtSheet = (text: string): TScan =>
  /(?:^|[\n,;\t"])\s{0,9}[=+@-][^\n,;]{0,500}\b(?:cmd|powershell|mshta|rundll32|regsvr32|certutil)\s{0,9}(?:\.exe)?\s{0,9}[|!'"]/i.test(
    text
  ) || /=\s{0,9}DDE\s{0,9}\(/i.test(text)
    ? suspect("action")
    : CLEAN;

/** How a program, a zip, a RAR, a 7z and an old document begin, in Base64. */
const PUT_TOGETHER =
  /["'`,](TV[qpro][A-Z]|UEsDB|UmFyIR|N3q8ry|TVNDRg|0M8R4K|TAAAAAEUAg)[A-Za-z\d+/]{40}/;

/** "java&#115;cript:" is that to a browser, too. */
const written = (text: string) =>
  text
    .replace(/&#(x?)([\da-f]{1,7});?/gi, (_, hex, digits) => {
      const code = Number.parseInt(digits, hex ? 16 : 10);
      return code < 65_536 ? String.fromCharCode(code) : "";
    })
    .replace(/&(tab|newline);/gi, "");

function lookAtPage(
  raw: string,
  ending: string
): { found: TScan; links: string[] } {
  const text = written(raw);
  const links = [
    ...text.matchAll(
      /\b(?:href|action)\s{0,9}=\s{0,9}["'](https?:[^"'<>\s]{1,2000})/gi
    ),
  ].map(([, link = ""]) => link.replace(/&amp;/g, "&"));
  const answer = (found: TScan) => ({ found, links });
  const runs = /<(?:\w{1,20}:)?script|javascript:|\son\w{1,30}\s{0,9}=/i.test(
    text
  );
  if (
    runs &&
    PUT_TOGETHER.test(text) &&
    /\batob\b|Blob|createObjectURL|msSave|download/i.test(text)
  ) {
    return answer(dangerous("inside"));
  }
  for (const [tag] of text.matchAll(/<(?:input|meta)\b[^<>]{0,1000}/gi)) {
    if (/^<input/i.test(tag) && /type\s{0,9}=\s{0,9}["']?password/i.test(tag)) {
      return answer(suspect("asks"));
    }
    if (
      /http-equiv\s{0,9}=\s{0,9}["']?refresh/i.test(tag) &&
      /url/i.test(tag)
    ) {
      return answer(suspect("sends"));
    }
  }
  if (runs) return answer(suspect("script"));
  if (
    ending.startsWith("svg") &&
    /<(iframe|embed|object|form|input|meta)\b/i.test(text)
  ) {
    return answer(suspect("script"));
  }
  return answer(CLEAN);
}

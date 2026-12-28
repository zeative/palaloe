import type { Email as TParsed } from "postal-mime";

/** What people wrote in an email, told apart from what their program added. */

const NAMED: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  copy: "©",
  reg: "®",
  trade: "™",
  hellip: "…",
  ndash: "–",
  mdash: "—",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
  bull: "•",
  euro: "€",
  zwnj: "",
  shy: "",
};
const character = (whole: string, code: string) => {
  if (!code.startsWith("#")) return NAMED[code.toLowerCase()] ?? whole;
  const at = /^#x/i.test(code)
    ? Number.parseInt(code.slice(2), 16)
    : Number(code.slice(1));
  const isNone = at === 0 || at > 0x10ffff || (at >= 0xd800 && at < 0xe000);
  return isNone ? "" : String.fromCodePoint(at);
};

/** Blocks nobody reads. */
const UNREAD = ["style", "script", "head", "title"] as const;
/** What a tag leaves behind. */
function leftBy(name: string, isClosing: boolean): string {
  if (name === "li") return isClosing ? "" : "\n• ";
  if (name === "br" || name === "hr") return isClosing ? "" : "\n";
  if (!isClosing) return "";
  if (/^(p|h[1-6]|table|ul|ol|blockquote)$/.test(name)) return "\n\n";
  if (name === "div" || name === "tr") return "\n";
  return name === "td" || name === "th" ? " " : "";
}
const TAG = /^<(\/?)([a-z][a-z0-9]*)/i;
const NAME_MAX = 16;

/**
 * What a laid out email says, for a bubble and for the AI. Read once from the start
 * to the end: a stranger writes this, and one pattern after another over the whole
 * of it takes the square of what they send.
 */
export function textOfHtml(html: string): string {
  const said: string[] = [];
  const say = (from: number, to: number) => {
    if (to > from) said.push(html.slice(from, to).replace(/\s+/g, " "));
  };
  /** Without an end further on, nor has the next one of these. */
  const endless = new Set<string>();
  const endOf = (name: string, from: number) => {
    if (endless.has(name)) return -1;
    const end = name === "!--" ? /-->/g : new RegExp(`</${name}\\s*>`, "gi");
    end.lastIndex = from;
    if (end.exec(html)) return end.lastIndex;
    endless.add(name);
    return -1;
  };
  let at = 0;
  while (at < html.length) {
    const open = html.indexOf("<", at);
    const close = open < 0 ? -1 : html.indexOf(">", open + 1);
    if (close < 0) break;
    say(at, open);
    if (html.startsWith("<!--", open)) {
      const end = endOf("!--", open + 4);
      at = end < 0 ? close + 1 : end;
      continue;
    }
    const [, slash, raw = ""] =
      TAG.exec(html.slice(open, Math.min(close, open + NAME_MAX))) ?? [];
    const name = raw.toLowerCase();
    at = close + 1;
    if (!slash && (UNREAD as readonly string[]).includes(name)) {
      const end = endOf(name, open);
      if (end > 0) at = end;
      continue;
    }
    const left = leftBy(name, Boolean(slash));
    if (left) said.push(left);
  }
  say(at, html.length);
  return said
    .join("")
    .replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,8});/gi, character)
    .replace(/[ \t]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Where a comment may begin: after a space, or right after what was found. */
const OPENS = /(^|[\s;)]|\b(spf|dkim|dmarc)\s*=\s*[a-z]+)$/i;

/**
 * Without what a server only quotes: comments, and names between quotation marks. The
 * sender chooses what is in those, and may well write "dmarc=pass" there. Null when one
 * of them has no end: then somebody is hiding the rest.
 */
function plainly(value: string): string | null {
  let plain = "";
  let depth = 0;
  let isQuoted = false;
  for (let i = 0; i < value.length; i++) {
    const one = value[i] as string;
    if (one === "\\" && (isQuoted || depth > 0)) i++;
    else if (isQuoted) isQuoted = one !== '"';
    else if (one === '"' && value.includes('"', i + 1)) {
      isQuoted = true;
      if (depth === 0) plain += "quoted";
    } else if (one === "(" && (depth > 0 || OPENS.test(plain.slice(-40)))) {
      depth++;
    } else if (one === ")" && depth > 0) depth--;
    else if (depth === 0) plain += one;
  }
  return depth > 0 || isQuoted ? null : plain.toLowerCase();
}

/** `domain`: whose server or signature it is. Null: it does not say. */
type TCheck = { method: string; result: string; domain: string | null };
const DOMAIN = /^[a-z0-9_-]+(\.[a-z0-9_-]+)+$/;
const WHOSE =
  /(?:^|\s)(?:header\.from|header\.d|header\.i|smtp\.mailfrom)=(\S*)/;
const SOMEBODY = "?";
/** `dkim=pass header.d=shop.com`, one after the other. */
const checksIn = (plain: string): TCheck[] =>
  plain.split(";").flatMap((part): TCheck[] => {
    const [, method, result] =
      /^\s*(spf|dkim|dmarc)\s*=\s*([a-z]+)/.exec(part) ?? [];
    if (!method || !result) return [];
    const named = WHOSE.exec(part)?.[1]?.replace(/^<|[>.,]+$/g, "");
    if (!named) return [{ method, result, domain: null }];
    const domain = named.slice(named.lastIndexOf("@") + 1);
    // What is no domain is not theirs either.
    return [
      { method, result, domain: DOMAIN.test(domain) ? domain : SOMEBODY },
    ];
  });

/** What Google signs with for a company that has not set up a signature of its own. */
const AT_GOOGLE = /^([a-z0-9-]+)\.\d+\.gappssmtp\.com$/;
/** The same company's: "mail.shop.com" speaks for "shop.com". */
const isTheirs = (domain: string, own: string) =>
  domain === own ||
  domain.endsWith(`.${own}`) ||
  (domain.includes(".") && own.endsWith(`.${domain}`)) ||
  AT_GOOGLE.exec(domain)?.[1] === own.replaceAll(".", "-");
/** Gmail lets someone write as another address once they showed that it is theirs. */
const isGmail = (domain: string) => domain === "gmail.com";

/**
 * Whether it comes from who it says: anyone can write any name on an email. Goes by
 * what the mailbox that took it in found out. Only the first `Authentication-Results`
 * counts, which is the mailbox's own; what is under it came along with the mail.
 * "unknown": it says nothing of it.
 */
export function senderOf(
  headers: readonly { key: string; value: string }[],
  from: string | undefined
): "confirmed" | "unknown" | "forged" {
  if (!from) return "forged";
  const said = headers.find(
    ({ key }) => key.toLowerCase() === "authentication-results"
  )?.value;
  if (!said) return "unknown";
  const plain = plainly(said);
  if (plain === null) return "forged";
  const checks = checksIn(plain);
  const own = from.slice(from.lastIndexOf("@") + 1).toLowerCase();
  const results = (method: string) =>
    checks.filter((check) => check.method === method);
  if (results("dmarc").some(({ result }) => result === "fail")) return "forged";
  // "bestguesspass": what Microsoft says without a policy to go by.
  const [dmarc] = results("dmarc");
  if (dmarc && /^(bestguess)?pass$/.test(dmarc.result)) {
    // Of whoever is named there, which with two names on it may be the other one.
    return dmarc.domain && !isTheirs(dmarc.domain, own)
      ? "forged"
      : "confirmed";
  }
  // No policy to go by: then the server or the signature has to be theirs. Anyone
  // passes both for a domain of their own.
  const others = [...results("spf"), ...results("dkim")];
  const passed = others.filter(({ result }) => result === "pass");
  if (passed.some(({ domain }) => domain && isTheirs(domain, own))) {
    return "confirmed";
  }
  if (passed.some(({ domain }) => !domain || isGmail(domain))) return "unknown";
  // It looked at one of the two, or could not look: the other might have been theirs.
  const isWhole =
    results("spf").length > 0 &&
    results("dkim").length > 0 &&
    !others.some(({ result }) => result === "temperror");
  const hasFailed = others.some(({ result }) => /^(soft)?fail$/.test(result));
  return isWhole || (hasFailed && passed.length === 0) ? "forged" : "unknown";
}

/** Where the mail before it starts, the way each program writes that. */
const ON = /^[ \t]*(on|pada|le|am|el|op)\b/i;
const WROTE = /\b(wrote|menulis|a écrit|schrieb|escribió|schreef)/i;
/** Gmail, Apple Mail, Thunderbird; the words go over two lines when they are long. */
const isAttribution = (line: string, next: string) =>
  ON.test(line) &&
  [line, `${line}\n${next}`].some(
    (words) =>
      words.length >= 12 &&
      /:[ \t]*$/.test(words) &&
      WROTE.test(words.slice(7).slice(-100))
  );
const PASSED_ON =
  /^[ \t]*-{2,40}[ \t]*(original message|pesan asli|forwarded message|ursprüngliche nachricht)[ \t]*-{2}/i;
const OUTLOOK = /^[ \t]*_{20,}[ \t]*$/;
const FROM = /^[ \t]*\*?(from|dari|von|de)\s*:\*?./i;
const SENT = /^[ \t]*\*?(sent|date|dikirim|tanggal|gesendet|envoyé)\s*:/i;
/** None of these is longer. A line that is, is no sign of anything. */
const SIGN_MAX = 400;

function startsHistory(line: string, next: string): boolean {
  if (line.length > SIGN_MAX) return false;
  return (
    isAttribution(line, next.slice(0, SIGN_MAX)) ||
    PASSED_ON.test(line) ||
    OUTLOOK.test(line) ||
    (FROM.test(line) && SENT.test(next.slice(0, SIGN_MAX)))
  );
}
const isQuotedLine = (line: string) => line.trimStart().startsWith(">");

/**
 * The text without the mail it answers, which is in the chat already. When there
 * is nothing else in it, someone only passed it on: then that is the text. Line by
 * line, so that a long one takes longer and not forever.
 */
export function withoutHistory(text: string): string {
  const whole = text
    .replace(/\r\n?/g, "\n")
    .replace(/\u00a0/g, " ")
    .trim();
  const lines = whole.split("\n");
  const start = lines.findIndex((line, i) =>
    startsHistory(line, lines[i + 1] ?? "")
  );
  const own = start < 0 ? lines : lines.slice(0, start);
  // Quoted lines at the end, without a word about whose they are.
  let end = own.length;
  while (end > 0 && !own[end - 1]?.trim()) end--;
  while (end > 1 && isQuotedLine(own[end - 1] as string)) end--;
  const kept = own.slice(0, end);
  return kept.every((line) => !line.trim() || isQuotedLine(line))
    ? whole
    : kept
        .join("\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
}

const NOBODY =
  /^(no-?reply|do-?not-?reply|tidak-?balas|notifications?|notify|mailer|mailer-daemon|postmaster|bounces?)([+._-][^@]*)?@/i;

/** Written by a machine: a newsletter, a receipt, someone's absence. */
export function isAutomatic(
  headers: ReadonlyMap<string, string>,
  address: string
): boolean {
  const said = (name: string) => headers.get(name)?.trim().toLowerCase();
  const auto = said("auto-submitted");
  return (
    NOBODY.test(address) ||
    (auto !== undefined && auto !== "no") ||
    ["bulk", "list", "junk", "auto_reply"].includes(said("precedence") ?? "") ||
    headers.has("list-id") ||
    headers.has("list-unsubscribe") ||
    headers.has("x-autoreply")
  );
}

/** It says what happened at the top; what came back is under it. */
const NOTICE_MAX = 64 * 1024;
const NOTICE_PARTS = 5;

/** What a mail server wrote about a message that did not arrive. */
export function returned(
  mail: TParsed,
  from: string | undefined
): { messageIds: string[]; reason: string } | null {
  const isFromServer = /^(mailer-daemon|postmaster)@/i.test(from ?? "");
  const type = mail.headers.find(({ key }) => key === "content-type")?.value;
  if (!isFromServer && !/multipart\/report/i.test(type ?? "")) return null;
  const parts = [
    (mail.text ?? "").slice(0, NOTICE_MAX),
    ...mail.attachments
      .slice(0, NOTICE_PARTS)
      .map(({ content }) =>
        typeof content === "string"
          ? content.slice(0, NOTICE_MAX)
          : new TextDecoder().decode(
              new Uint8Array(content).subarray(0, NOTICE_MAX)
            )
      ),
  ].join("\n");
  const messageIds = [
    ...new Set(
      [...parts.matchAll(/message-id:\s*(<[^<>\s]+>)/gi)].map(
        ([, id]) => id as string
      )
    ),
  ];
  if (messageIds.length === 0) return null;
  const [, diagnostic] =
    /diagnostic-code:([^\n]*(?:\n[ \t]+[^\n]+){0,10})/i.exec(parts) ?? [];
  return {
    messageIds,
    reason:
      diagnostic
        ?.replace(/\s+/g, " ")
        .trim()
        .replace(/^smtp;\s*/i, "")
        .slice(0, 300) || "It was returned: the address does not take mail",
  };
}

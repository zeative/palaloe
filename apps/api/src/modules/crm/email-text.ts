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
  return at > 0 && at <= 0x10ffff ? String.fromCodePoint(at) : "";
};

/** What a laid out email says, for a bubble and for the AI. */
export function textOfHtml(html: string): string {
  return html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(style|script|head|title)\b[\s\S]*?<\/\1\s*>/gi, "")
    .replace(/\s+/g, " ")
    .replace(/<li\b[^>]*>/gi, "\n• ")
    .replace(/<\/(td|th)\s*>/gi, " ")
    .replace(/<(br|hr)\b[^>]*>/gi, "\n")
    .replace(/<\/(p|h[1-6]|table|ul|ol|blockquote)\s*>/gi, "\n\n")
    .replace(/<\/(div|tr)\s*>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,8});/gi, character)
    .replace(/[ \t]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Whether the mailbox that took it in could not confirm who it is from: anyone can
 * write any name on an email. Only the first `Authentication-Results` counts, which is
 * the mailbox's own; what is under it came along with the mail. Nothing there, or
 * nothing said against it: not forged as far as anyone knows.
 */
export function isForged(
  headers: readonly { key: string; value: string }[]
): boolean {
  const said = headers.find(
    ({ key }) => key.toLowerCase() === "authentication-results"
  )?.value;
  if (!said) return false;
  // Comments can quote anything, also what the sender wrote.
  const plain = said.replace(/\([^()]*\)/g, " ").toLowerCase();
  const of = (method: string) =>
    [...plain.matchAll(new RegExp(`\\b${method}\\s*=\\s*([a-z]+)`, "g"))].map(
      ([, result]) => result
    );
  const [dmarc] = of("dmarc");
  if (dmarc === "pass") return false;
  if (dmarc === "fail") return true;
  // No policy to go by: then neither the server nor the signature is theirs.
  return (
    /^(fail|softfail)$/.test(of("spf")[0] ?? "") && !of("dkim").includes("pass")
  );
}

/** Where the mail before it starts, the way each program writes that. */
const HISTORY = [
  // Gmail, Apple Mail, Thunderbird: "On Mon, 4 May 2026 at 10:00, Sari wrote:"
  /^[ \t]*(on|pada|le|am|el|op)\b[^\n]{5,200}(\n[^\n]{0,200})?\b(wrote|menulis|a écrit|schrieb|escribió|schreef)[^\n]{0,80}:[ \t]*$/im,
  /^[ \t]*-{2,}[ \t]*(original message|pesan asli|forwarded message|ursprüngliche nachricht)[ \t]*-{2,}/im,
  // Outlook
  /^[ \t]*_{20,}[ \t]*$/m,
  /^[ \t]*\*?(from|dari|von|de)\s*:\*?[^\n]+\n[ \t]*\*?(sent|date|dikirim|tanggal|gesendet|envoyé)\s*:/im,
];
/** Quoted lines at the end, without a word about whose they are. */
const QUOTED_TAIL = /(\n[ \t]*>[^\n]*)+\s*$/;

/**
 * The text without the mail it answers, which is in the chat already. When there
 * is nothing else in it, someone only passed it on: then that is the text.
 */
export function withoutHistory(text: string): string {
  const whole = text
    .replace(/\r\n?/g, "\n")
    .replace(/\u00a0/g, " ")
    .trim();
  const starts = HISTORY.map((pattern) => whole.search(pattern)).filter(
    (at) => at >= 0
  );
  const own = whole
    .slice(0, starts.length > 0 ? Math.min(...starts) : undefined)
    .replace(QUOTED_TAIL, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  const isOnlyQuoted = own.split("\n").every((line) => /^\s*(>|$)/.test(line));
  return isOnlyQuoted ? whole : own;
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

/** What a mail server wrote about a message that did not arrive. */
export function returned(
  mail: TParsed,
  from: string | undefined
): { messageIds: string[]; reason: string } | null {
  const isFromServer = /^(mailer-daemon|postmaster)@/i.test(from ?? "");
  const type = mail.headers.find(({ key }) => key === "content-type")?.value;
  if (!isFromServer && !/multipart\/report/i.test(type ?? "")) return null;
  const parts = [
    mail.text ?? "",
    ...mail.attachments.map(({ content }) =>
      typeof content === "string" ? content : new TextDecoder().decode(content)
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
    /diagnostic-code:\s*(?:smtp;)?\s*([^\n]+(?:\n[ \t]+[^\n]+)*)/i.exec(
      parts
    ) ?? [];
  return {
    messageIds,
    reason:
      diagnostic?.replace(/\s+/g, " ").trim().slice(0, 300) ||
      "It was returned: the address does not take mail",
  };
}

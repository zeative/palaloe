/**
 * The text of a page, as Markdown. Pages come from anywhere, so it goes over one once,
 * from the front to the back, and is never made to go over the same part again.
 */

/** With all that is in them: what is not the page itself, or not to be read. */
const LEFT_OUT = new Set(
  "script style noscript template svg math nav footer aside iframe button select dialog form canvas video audio object head".split(
    " "
  )
);
const BLOCKS = new Set(
  "p div section article main header li ul ol dl dt dd table tr pre blockquote figure figcaption details summary address hr br h1 h2 h3 h4 h5 h6 title".split(
    " "
  )
);
/** They have no end. */
const VOID = new Set(
  "area base br col embed hr img input link meta source track wbr".split(" ")
);

const NAMED: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  hellip: "…",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
  bull: "•",
  middot: "·",
  copy: "©",
  reg: "®",
  trade: "™",
  times: "×",
  deg: "°",
  euro: "€",
  rarr: "→",
  larr: "←",
  eacute: "é",
};
export const readable = (text: string) =>
  text.replace(
    /&(?:#(\d{1,7})|#x([\da-f]{1,6})|([a-z]{2,8}));/gi,
    (all, decimal, hex, name) => {
      if (name) return NAMED[name] ?? NAMED[name.toLowerCase()] ?? all;
      const code = decimal ? Number(decimal) : Number.parseInt(hex, 16);
      return code > 0 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff)
        ? String.fromCodePoint(code)
        : "";
    }
  );

type TTag = { name: string; isEnd: boolean; rest: string };
type TPiece = { text: string } | TTag;

/** Text and tags, one after another. */
function* piecesOf(html: string): Generator<TPiece> {
  let at = 0;
  while (at < html.length) {
    const open = html.indexOf("<", at);
    if (open < 0) break;
    if (open > at) yield { text: html.slice(at, open) };
    if (html.startsWith("<!--", open)) {
      const end = html.indexOf("-->", open + 4);
      if (end < 0) return;
      at = end + 3;
      continue;
    }
    const [, slash, name] =
      /^<(\/?)([a-z][a-z0-9-]*)/i.exec(html.slice(open, open + 40)) ?? [];
    if (!name) {
      // "a < b", or a <!doctype>.
      const isMark = html[open + 1] === "!" || html[open + 1] === "?";
      const end = isMark ? html.indexOf(">", open) : -1;
      if (!isMark) yield { text: "<" };
      at = end < 0 ? open + 1 : end + 1;
      continue;
    }
    const end = endOfTag(html, open);
    if (end < 0) return;
    const tag = name.toLowerCase();
    yield { name: tag, isEnd: slash === "/", rest: html.slice(open, end) };
    at = end + 1;
    // Nothing in these is a tag, whatever it looks like.
    if (slash !== "/" && (tag === "script" || tag === "style")) {
      const close = indexOfEnd(html, tag, at);
      if (close < 0) return;
      at = close;
    }
  }
  if (at < html.length) yield { text: html.slice(at) };
}

/** Where a tag is over: a ">" within quotes is not it. */
function endOfTag(html: string, open: number): number {
  let quote = "";
  for (let i = open + 1; i < html.length; i++) {
    const sign = html[i] as string;
    if (quote) {
      if (sign === quote) quote = "";
    } else if (sign === '"' || sign === "'") quote = sign;
    else if (sign === ">") return i;
  }
  // A quote that never ends: then the first one it is.
  return quote ? html.indexOf(">", open) : -1;
}
function indexOfEnd(html: string, tag: string, from: number): number {
  for (let at = from; ; at += 2) {
    at = html.indexOf("</", at);
    if (at < 0) return -1;
    const name = html.slice(at + 2, at + 2 + tag.length).toLowerCase();
    if (name === tag) return at;
  }
}

const attribute = (rest: string, name: string): string | null => {
  const [, double, single, plain] =
    new RegExp(
      `\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`,
      "i"
    ).exec(rest) ?? [];
  const value = double ?? single ?? plain;
  return value === undefined ? null : readable(value);
};
const isHidden = (rest: string) =>
  /\shidden(?=[\s=/]|$)/i.test(rest) ||
  attribute(rest, "aria-hidden") === "true";

/** A link worth telling a customer: somewhere else, and by its whole address. */
function linkOf(href: string | null, base: string): string | null {
  if (!href || href.startsWith("#") || href.length > 500) return null;
  if (!URL.canParse(href, base)) return null;
  const url = new URL(href, base);
  if (!/^(https?|mailto|tel):$/.test(url.protocol)) return null;
  const here = new URL(base);
  url.hash = "";
  return url.origin === here.origin && url.pathname === here.pathname
    ? null
    : url.href;
}

/** Only what is within one of these, where there is one. */
const wholeOf = (html: string) =>
  ["main", "article"].find((name) =>
    new RegExp(`<${name}[\\s>]`, "i").test(html)
  ) ?? null;

export function markdownOf(html: string, base: string): string {
  const found = write(html, base, wholeOf(html));
  // A page may have an empty <main> and all of it somewhere else.
  return found.length >= 200 ? found : longer(found, write(html, base, null));
}
const longer = (a: string, b: string) => (b.length > a.length * 2 ? b : a);

const tidy = (line: string) =>
  line
    .replace(/\s+/g, " ")
    .replace(/(?<=\)) (?=[.,;:!?)])/g, "")
    .trim();

function write(html: string, base: string, within: string | null): string {
  const lines: string[] = [];
  /** In pieces: put together at each of them, a long line would take for ever. */
  let line: string[] = [];
  /** What a line starts with: a heading's or a list's sign. */
  let mark = "";
  let left: { name: string; depth: number } | null = null;
  let depth = 0;
  let isCode = false;
  let row: string[] | null = null;
  let rows = 0;
  let link: { href: string; from: number } | null = null;
  /** One thing just ended, and nothing was said since. */
  let isAfter = false;
  /** How many lists it is within. */
  let lists = 0;

  const end = () => {
    const text = tidy(line.join(""));
    // Many headings end on a link to themselves.
    const said = mark[0] === "#" ? text.replace(/\s*#$/, "") : text;
    if (said) {
      lines.push(mark + said);
      mark = "";
    }
    line = [];
    if (link) link.from = 0;
  };
  const gap = () => {
    if (lines.length > 0 && lines.at(-1) !== "") lines.push("");
  };

  for (const piece of piecesOf(html)) {
    if ("text" in piece) {
      if (left || (within && depth === 0)) continue;
      isAfter = false;
      if (isCode) {
        const [first = "", ...rest] = readable(piece.text).split("\n");
        line.push(first);
        for (const part of rest) {
          lines.push(line.join("").trimEnd());
          line = [part];
        }
      } else line.push(readable(piece.text));
      continue;
    }
    const { name, isEnd, rest } = piece;
    if (left) {
      if (name === left.name && !rest.endsWith("/")) {
        left.depth += isEnd ? -1 : 1;
        if (left.depth === 0) left = null;
      }
      continue;
    }
    if (name === within) depth = Math.max(0, depth + (isEnd ? -1 : 1));
    if (within && depth === 0) {
      if (name === within) end();
      continue;
    }
    if (!isEnd && !VOID.has(name) && !rest.endsWith("/")) {
      if (LEFT_OUT.has(name) || isHidden(rest)) {
        left = { name, depth: 1 };
        // Words on both sides of it are not one word.
        line.push(" ");
        continue;
      }
    }
    // Two labels side by side: "Ultra" and "Best value".
    if (!isEnd && isAfter && !isCode && line.length > 0) line.push(" ");
    isAfter = isEnd;
    if (name === "a") {
      if (!isEnd) {
        const href = linkOf(attribute(rest, "href"), base);
        link = href ? { href, from: line.length } : null;
      } else if (link) {
        const text = line.slice(link.from).join("").trim();
        if (text && text.length <= 80 && !link.href.includes(text)) {
          line.push(` (${link.href.replace(/^(mailto|tel):/, "")}) `);
        }
        link = null;
      }
      continue;
    }
    if (name === "pre") {
      if (isEnd === isCode) {
        if (isEnd && line.length > 0) lines.push(line.join("").trimEnd());
        else end();
        line = [];
        lines.push("```");
        isCode = !isEnd;
        if (isEnd) gap();
      }
      continue;
    }
    if (isCode) {
      if (name === "br") {
        lines.push(line.join("").trimEnd());
        line = [];
      }
      continue;
    }
    if (name === "tr") {
      if (!isEnd) {
        end();
        row = [];
      } else if (row) {
        if (row.length > 0) {
          lines.push(`| ${row.join(" | ")} |`);
          if (rows++ === 0) lines.push(`|${" --- |".repeat(row.length)}`);
        }
        row = null;
        line = [];
      }
      continue;
    }
    if (name === "td" || name === "th") {
      if (isEnd && row) {
        row.push(tidy(line.join("")).replaceAll("|", "/"));
      }
      line = [];
      if (link) link.from = 0;
      continue;
    }
    if (!BLOCKS.has(name)) continue;
    // Within a cell everything is on one line.
    if (row) {
      line.push(" ");
      continue;
    }
    end();
    // Nothing was in it.
    if (isEnd && (name === "li" || /^h[1-6]$/.test(name))) mark = "";
    // "- " waits for the words of a paragraph within.
    if (mark && !isEnd && name !== "li" && !/^h[1-6]$/.test(name)) continue;
    if (name === "table") {
      rows = 0;
      gap();
    } else if (/^h[1-6]$/.test(name)) {
      if (!isEnd) mark = `${"#".repeat(Number(name[1]))} `;
      gap();
    } else if (name === "li" && !isEnd) mark = "- ";
    else if (name === "ul" || name === "ol") {
      // A list within a list goes on under it.
      lists = Math.max(0, lists + (isEnd ? -1 : 1));
      if (lists === (isEnd ? 0 : 1)) gap();
    } else if (name !== "li" && name !== "br" && lists === 0) gap();
  }
  end();
  return lines
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** What a browser puts on the tab. */
export function titleIn(html: string): string | null {
  const open = /<title[^>]{0,200}>/i.exec(html);
  if (!open) return null;
  const from = open.index + open[0].length;
  const to = html.indexOf("<", from);
  return (
    readable(html.slice(from, to < 0 ? from + 200 : to))
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 200) || null
  );
}

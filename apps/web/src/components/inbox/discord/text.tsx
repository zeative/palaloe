"use client";

import { type TDiscordMention, apiUrl, partsOfText } from "@palaloe/contracts";
import { Fragment, useState } from "react";
import { t } from "@/i18n";
import { cn } from "@/utils/classname";
import { mediaSrc } from "@/utils/media-url";
import { ChatLink } from "../chat-link";

/**
 * What Discord makes of a text: headings, quotes, lists, links under words, hidden words,
 * and whom it tags. https://support.discord.com/hc/articles/210298617
 */

type TLook = { mentions?: TDiscordMention[]; isTheirs: boolean };

export const emojiSrc = (id: string) => mediaSrc(apiUrl.crm.discordEmoji(id))!;

function Tagged({ one }: { one: TDiscordMention }) {
  if (one.kind === "emoji")
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={emojiSrc(one.id)}
        alt={one.text}
        title={one.text}
        loading="lazy"
        className="inline size-[1.45em] object-contain align-[-0.35em]"
      />
    );
  return (
    <span className="bg-discord/12 text-discord rounded-[4px] px-1 py-px font-medium">
      {one.text}
    </span>
  );
}

/** Under a veil until it is pressed. */
function Hidden({ children }: { children: React.ReactNode }) {
  const [isSeen, setIsSeen] = useState(false);
  return isSeen ? (
    <span className="bg-foreground/8 rounded px-0.5">{children}</span>
  ) : (
    <button
      type="button"
      aria-label={t("Show what is hidden")}
      onClick={() => setIsSeen(true)}
      className="bg-foreground/70 rounded px-0.5 text-transparent select-none [&_*]:invisible"
    >
      {children}
    </button>
  );
}

const LINK = String.raw`https?:\/\/[^\s<>"]*[^\s<>"'.,;:!?)\]*_~|]`;
/** In the order they are tried where one could begin. */
const MARKS: [
  RegExp,
  (inner: React.ReactNode, key: number) => React.ReactNode,
][] = [
  [
    /^\*\*\*([^\n]+?)\*\*\*/,
    (one, key) => (
      <strong key={key}>
        <em>{one}</em>
      </strong>
    ),
  ],
  [/^\*\*([^\n]+?)\*\*(?!\*)/, (one, key) => <strong key={key}>{one}</strong>],
  [/^__([^\n]+?)__(?!_)/, (one, key) => <u key={key}>{one}</u>],
  [/^~~([^\n]+?)~~/, (one, key) => <s key={key}>{one}</s>],
  [/^\|\|([^]+?)\|\|/, (one, key) => <Hidden key={key}>{one}</Hidden>],
  [/^\*(?!\s)([^*\n]+?)\*/, (one, key) => <em key={key}>{one}</em>],
  [
    /^_(?!\s)([^_\n]+?)_(?![\p{L}\p{N}])/u,
    (one, key) => <em key={key}>{one}</em>,
  ],
];
const UNDER_WORDS =
  /^\[([^\]\n]+)\]\(<?(https?:\/\/[^\s<>)]+)>?(?:\s+"[^"]*")?\)/;
const BARE = new RegExp(String.raw`^<?(${LINK})>?`);

/** One stretch of text. What is tagged is found first: a name may have a star in it. */
function inline(text: string, look: TLook, depth = 0): React.ReactNode[] {
  return partsOfText(text, look.mentions).map((part, i) =>
    typeof part === "string" ? (
      <Fragment key={i}>{marked(part, look, depth)}</Fragment>
    ) : (
      <Tagged key={i} one={part} />
    ),
  );
}

function marked(text: string, look: TLook, depth: number): React.ReactNode[] {
  const found: React.ReactNode[] = [];
  let plain = "";
  const put = (node: React.ReactNode) => {
    if (plain) found.push(plain);
    plain = "";
    found.push(node);
  };
  for (let at = 0; at < text.length;) {
    const letter = text[at];
    const rest = text.slice(at);
    if (letter === "\\" && /^\\[*_~|`>#\[\]()-]/.test(rest)) {
      plain += text[at + 1];
      at += 2;
      continue;
    }
    if (letter === "[") {
      const under = UNDER_WORDS.exec(rest);
      if (under) {
        put(
          <ChatLink key={at} url={under[2]} isTheirs={look.isTheirs}>
            {marked(under[1], look, depth + 1)}
          </ChatLink>,
        );
        at += under[0].length;
        continue;
      }
    }
    if (letter === "h" || letter === "<") {
      const bare = BARE.exec(rest);
      if (bare) {
        put(<ChatLink key={at} url={bare[1]} isTheirs={look.isTheirs} />);
        at += bare[0].length;
        continue;
      }
    }
    const isInWord = /[\p{L}\p{N}]/u.test(text[at - 1] ?? "");
    const mark =
      depth < 4 && "*_~|".includes(letter) && !(letter === "_" && isInWord)
        ? MARKS.map(([look, draw]) => [look.exec(rest), draw] as const).find(
            ([match]) => match,
          )
        : undefined;
    if (mark?.[0]) {
      const [match, draw] = mark;
      put(draw(marked(match[1], look, depth + 1), at));
      at += match[0].length;
      continue;
    }
    plain += letter;
    at++;
  }
  if (plain) found.push(plain);
  return found;
}

const HEADING = [
  "text-[1.25em] font-bold",
  "text-[1.125em] font-bold",
  "font-bold",
];

/** Lines of it: one is a heading, a quote, a point of a list, or as it is. */
function DiscordLines({ text, ...look }: TLook & { text: string }) {
  const lines = text.split("\n");
  return lines.map((line, i) => {
    const end = i < lines.length - 1 ? "\n" : null;
    const heading = /^(#{1,3})\s+(.+)$/.exec(line);
    if (heading)
      return (
        <span
          key={i}
          className={cn("block leading-snug", HEADING[heading[1].length - 1])}
        >
          {inline(heading[2], look)}
        </span>
      );
    const small = /^-#\s+(.+)$/.exec(line);
    if (small)
      return (
        <span key={i} className="text-muted-foreground block text-[0.85em]">
          {inline(small[1], look)}
        </span>
      );
    const quote = /^>{1,3}\s(.*)$/.exec(line);
    if (quote)
      return (
        <span
          key={i}
          className="border-foreground/20 block min-h-[1.4em] border-l-[3px] pl-2.5"
        >
          {inline(quote[1], look)}
        </span>
      );
    const point = /^(\s*)([-*]|\d{1,3}\.)\s+(.+)$/.exec(line);
    if (point)
      return (
        <span
          key={i}
          className="flex gap-2"
          style={{ paddingLeft: `${Math.min(4, point[1].length / 2)}em` }}
        >
          <span className="text-muted-foreground shrink-0 tabular-nums">
            {/\d/.test(point[2]) ? point[2] : "•"}
          </span>
          <span className="min-w-0">{inline(point[3], look)}</span>
        </span>
      );
    return (
      <Fragment key={i}>
        {inline(line, look)}
        {end}
      </Fragment>
    );
  });
}

/** Nothing but a few emojis, which are then as large as Discord shows them. */
export function isOnlyEmoji(text: string, mentions: TDiscordMention[] = []) {
  const left = partsOfText(text, mentions)
    .map((part) =>
      typeof part === "string" ? part : part.kind === "emoji" ? "" : "x",
    )
    .join("")
    .replace(
      /[\p{Extended_Pictographic}\u{1F3FB}-\u{1F3FF}\u200d\ufe0f\s]/gu,
      "",
    );
  return text.trim() !== "" && left === "" && text.length < 120;
}

/** What stands in there is as it was written, a link or a star as well. */
const CODE = /(```[^]+?```|`[^`\n]+`)/g;

export function DiscordText({ text, ...look }: TLook & { text: string }) {
  return text.split(CODE).map((part, i, all) => {
    if (i % 2 === 0) {
      // A block is on lines of its own already.
      const spoken = part
        .replace(all[i - 1]?.startsWith("```") ? /^\n/ : "", "")
        .replace(all[i + 1]?.startsWith("```") ? /\n$/ : "", "");
      return spoken ? (
        <DiscordLines key={i} text={spoken} {...look} />
      ) : (
        <Fragment key={i} />
      );
    }
    if (!part.startsWith("```"))
      return (
        <code
          key={i}
          className="rounded bg-current/8 px-1 py-px font-mono text-[0.88em]"
        >
          {part.slice(1, -1)}
        </code>
      );
    return (
      <code
        key={i}
        className="my-1 block overflow-x-auto rounded-lg bg-current/8 px-3 py-2 font-mono text-[0.88em] whitespace-pre"
      >
        {/* A block may name its language on the first line. */}
        {part
          .slice(3, -3)
          .replace(/^[\w+-]*\n/, "")
          .trimEnd()}
      </code>
    );
  });
}

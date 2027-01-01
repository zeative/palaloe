"use client";

import type {
  TDiscordMention,
  TDiscordServer,
  TDiscordTaggable,
} from "@palaloe/contracts";
import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/icon";
import { useSettled } from "@/hooks/use-settled";
import { t } from "@/i18n";
import { useTaggable } from "@/services/discord";
import { cn } from "@/utils/classname";
import { ContactAvatar } from "../contact-avatar";
import { BotMark } from "../bot-mark";
import { emojiSrc } from "./text";
import { RoomGlyph } from "./room";

/** "@sar" or "#gen" right before the caret, at the start or after a space. */
const ASKED = /(?:^|[\s(])([@#:])([\p{L}\p{N}_.-]{0,32})$/u;

/** Where something can be tagged. */
export type TTagPlace = {
  channelId: string;
  server: TDiscordServer;
  /** The channel whose people they are. */
  roomId: string;
  /** Who spoke here lately, the last one first: they are offered at once. */
  recent: TDiscordTaggable[];
};

type TChoice = {
  key: string;
  /** What is put in the text, and what it means. */
  mention: TDiscordMention;
  name: string;
  detail: string | null;
  isBot?: boolean;
  glyph: React.ReactNode;
};

const SHOWN = 10;
const AT = (
  <span className="text-muted-foreground grid size-6 place-items-center text-sm font-semibold">
    @
  </span>
);

const ofTaggable = (one: TDiscordTaggable): TChoice => ({
  key: `${one.kind}:${one.id}`,
  mention: { kind: one.kind, id: one.id, text: `@${one.name}` },
  name: one.name,
  detail:
    one.kind === "everyone"
      ? one.id === "here"
        ? t("Everyone who is online")
        : t("Everyone in this channel")
      : one.kind === "role"
        ? t("Role")
        : one.handle && one.handle !== one.name
          ? one.handle
          : null,
  isBot: one.isBot,
  glyph:
    one.kind === "person" ? (
      <ContactAvatar name={one.name} size={24} />
    ) : one.kind === "role" ? (
      <span className="grid size-6 place-items-center">
        <span
          className="bg-muted-foreground size-2.5 rounded-full"
          style={one.colour ? { background: one.colour } : undefined}
        />
      </span>
    ) : (
      AT
    ),
});

function roomsOf(server: TDiscordServer): TChoice[] {
  return server.categories
    .flatMap(({ channels }) => channels)
    .flatMap((channel) => [channel, ...channel.threads])
    .map(({ id, name, kind }) => ({
      key: `room:${id}`,
      mention: { kind: "room" as const, id, text: `#${name}` },
      name,
      detail: null,
      glyph: (
        <span className="text-muted-foreground grid size-6 place-items-center">
          <RoomGlyph kind={kind} className="size-4" />
        </span>
      ),
    }));
}
const emojisOf = (server: TDiscordServer): TChoice[] =>
  server.emojis.map(({ id, name, isAnimated }) => ({
    key: `emoji:${id}`,
    mention: {
      kind: "emoji" as const,
      id,
      text: `:${name}:`,
      ...(isAnimated ? { isAnimated } : {}),
    },
    name: `:${name}:`,
    detail: null,
    glyph: (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={emojiSrc(id)} alt="" className="size-6 object-contain" />
    ),
  }));

/**
 * Tagging while writing: a list comes up under "@", "#" and ":", and what is picked is
 * kept beside the text, where it says "@Sari". Without a place there is none.
 */
export function useTagging({
  place,
  value,
  mentions,
  textareaRef,
  onChange,
}: {
  place: TTagPlace | null;
  value: string;
  mentions: TDiscordMention[];
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
  onChange: (text: string, mentions: TDiscordMention[]) => void;
}) {
  const [asked, setAsked] = useState<{
    sign: string;
    query: string;
    at: number;
  } | null>(null);
  const [active, setActive] = useState(0);
  const query = useSettled(asked?.sign === "@" ? asked.query : "");
  const { data: found } = useTaggable(
    place?.channelId ?? "",
    place?.roomId,
    asked?.sign === "@" ? query : null,
  );

  const choices = useMemo((): TChoice[] => {
    if (!place || !asked) return [];
    const typed = asked.query.toLowerCase();
    const isLike = (one: { name: string; detail?: string | null }) =>
      [one.name.replace(/^:/, ""), one.detail].some((word) =>
        word?.toLowerCase().includes(typed),
      );
    if (asked.sign === "#")
      return roomsOf(place.server).filter(isLike).slice(0, SHOWN);
    // ":" is in a time and in a smile as well: a letter or two first.
    if (asked.sign === ":")
      return typed.length < 2
        ? []
        : emojisOf(place.server).filter(isLike).slice(0, SHOWN);
    const all = [...place.recent, ...(found ?? [])].map(ofTaggable);
    const seen = new Set<string>();
    return all
      .filter((one) => !seen.has(one.key) && seen.add(one.key) && isLike(one))
      .slice(0, SHOWN);
  }, [place, asked, found]);
  const activeIndex = Math.min(active, Math.max(0, choices.length - 1));
  const open = !!asked && choices.length > 0;

  const sync = (text: string, caret: number) => {
    const match = place && ASKED.exec(text.slice(0, caret));
    setActive(0);
    setAsked(
      match
        ? { sign: match[1], query: match[2], at: caret - match[2].length - 1 }
        : null,
    );
  };
  const pick = ({ mention, detail }: TChoice) => {
    if (!asked) return;
    // Two people of one name are told apart by what nobody else is called.
    const isTaken = mentions.some(
      ({ text, id }) => text === mention.text && id !== mention.id,
    );
    const one =
      isTaken && detail && mention.kind === "person"
        ? { ...mention, text: `@${detail}` }
        : mention;
    const end = asked.at + 1 + asked.query.length;
    const put = `${one.text} `;
    onChange(
      value.slice(0, asked.at) + put + value.slice(end).replace(/^ /, ""),
      [...mentions.filter(({ text }) => text !== one.text), one],
    );
    setAsked(null);
    const caret = asked.at + put.length;
    requestAnimationFrame(() => {
      textareaRef.current?.focus();
      textareaRef.current?.setSelectionRange(caret, caret);
    });
  };

  /** True when the key was for the list. */
  const onKeyDown = (event: React.KeyboardEvent): boolean => {
    if (!open) return false;
    const { key } = event;
    if (key === "Escape") setAsked(null);
    else if (key === "ArrowDown" || key === "ArrowUp") {
      const step = key === "ArrowDown" ? 1 : -1;
      setActive((activeIndex + step + choices.length) % choices.length);
    } else if ((key === "Enter" && !event.shiftKey) || key === "Tab")
      pick(choices[activeIndex]);
    else return false;
    event.preventDefault();
    return true;
  };

  return {
    sync,
    onKeyDown,
    close: () => setAsked(null),
    list: open ? (
      <Choices
        choices={choices}
        activeIndex={activeIndex}
        onHover={setActive}
        onPick={pick}
      />
    ) : null,
  };
}

function Choices({
  choices,
  activeIndex,
  onHover,
  onPick,
}: {
  choices: TChoice[];
  activeIndex: number;
  onHover: (index: number) => void;
  onPick: (choice: TChoice) => void;
}) {
  const ref = useRef<HTMLUListElement>(null);
  useEffect(() => {
    ref.current?.children[activeIndex]?.scrollIntoView({ block: "nearest" });
  }, [activeIndex]);
  return (
    <ul
      ref={ref}
      role="listbox"
      aria-label={t("Who or what to tag")}
      // Keeps the caret in the text while the list is pressed.
      onMouseDown={(event) => event.preventDefault()}
      className="bg-popover shadow-elevated animate-in fade-in slide-in-from-bottom-1 custom-scrollbar absolute right-3 bottom-full left-3 z-30 mb-1 max-h-72 overflow-y-auto rounded-xl p-1 max-md:inset-x-2 sm:right-auto sm:w-80"
    >
      {choices.map((one, i) => (
        <li key={one.key} role="option" aria-selected={i === activeIndex}>
          <button
            type="button"
            tabIndex={-1}
            onMouseEnter={() => onHover(i)}
            onClick={() => onPick(one)}
            className={cn(
              "touch:h-11 flex h-9 w-full min-w-0 items-center gap-2.5 rounded-lg px-2 text-left text-sm",
              i === activeIndex && "bg-accent",
            )}
          >
            {one.glyph}
            <span className="min-w-0 truncate font-medium">{one.name}</span>
            {one.isBot ? <BotMark /> : null}
            {one.detail ? (
              <span className="text-subtle-foreground ml-auto max-w-[45%] shrink-0 truncate text-xs">
                {one.detail}
              </span>
            ) : null}
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Of what was picked, what is still in the text. */
export const stillIn = (text: string, mentions: TDiscordMention[]) =>
  mentions.filter((one) => text.includes(one.text));

/** A server's own emojis, over the ordinary ones. */
export function ServerEmojis({
  server,
  onPick,
}: {
  server: TDiscordServer;
  onPick: (mention: TDiscordMention) => void;
}) {
  if (server.emojis.length === 0) return null;
  return (
    <div className="border-b p-2">
      <p className="text-subtle-foreground flex items-center gap-1 px-1 pb-1 text-xs font-medium">
        <Icon icon="solar:smile-circle-linear" className="size-3" aria-hidden />
        <span className="truncate">{server.name}</span>
      </p>
      <div className="custom-scrollbar flex max-h-24 flex-wrap gap-0.5 overflow-y-auto">
        {emojisOf(server).map(({ key, mention, glyph }) => (
          <button
            key={key}
            type="button"
            title={mention.text}
            aria-label={mention.text}
            onClick={() => onPick(mention)}
            className="hover:bg-accent focus-visible:ring-ring/50 grid size-8 place-items-center rounded-md focus-visible:ring-2 focus-visible:outline-none"
          >
            {glyph}
          </button>
        ))}
      </div>
    </div>
  );
}

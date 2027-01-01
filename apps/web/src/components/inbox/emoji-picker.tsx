"use client";

import { useMemo, useRef, useState, type RefObject } from "react";
import { Icon } from "@/components/icon";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/utils/classname";

type EmojiEntry = [emoji: string, keywords: string];

const EMOJI_CATEGORIES: { id: string; label: string; emojis: EmojiEntry[] }[] =
  [
    {
      id: "smileys",
      label: "Smileys",
      emojis: [
        ["😀", "grin smile happy"],
        ["😃", "smile happy"],
        ["😄", "laugh smile"],
        ["😁", "beam grin"],
        ["😆", "laugh lol"],
        ["😅", "sweat relief"],
        ["😂", "joy tears lol"],
        ["🤣", "rofl laugh"],
        ["😊", "blush smile"],
        ["😇", "angel innocent"],
        ["🙂", "slight smile"],
        ["😉", "wink"],
        ["😍", "love heart eyes"],
        ["🥰", "love hearts"],
        ["😘", "kiss"],
        ["😋", "yum tasty"],
        ["😎", "cool sunglasses"],
        ["🤩", "star struck wow"],
        ["🥳", "party celebrate"],
        ["🤔", "think hmm"],
        ["🤗", "hug"],
        ["🤫", "shh quiet"],
        ["😐", "neutral meh"],
        ["😏", "smirk"],
        ["😴", "sleep tired"],
        ["😌", "relieved calm"],
        ["😢", "cry sad"],
        ["😭", "sob cry"],
        ["😡", "angry mad"],
        ["😱", "scream shock"],
        ["🥺", "pleading please"],
        ["😮", "wow surprised"],
      ],
    },
    {
      id: "gestures",
      label: "Gestures",
      emojis: [
        ["👍", "thumbs up yes like"],
        ["👎", "thumbs down no"],
        ["👌", "ok perfect"],
        ["✌️", "peace victory"],
        ["🤞", "fingers crossed luck"],
        ["🤝", "handshake deal"],
        ["🙏", "pray thanks please"],
        ["👏", "clap applause"],
        ["🙌", "raise hands celebrate"],
        ["👋", "wave hi bye hello"],
        ["🤙", "call me"],
        ["💪", "strong muscle"],
        ["👉", "point right"],
        ["👈", "point left"],
        ["👆", "point up"],
        ["👇", "point down"],
        ["☝️", "one index"],
        ["✋", "stop hand"],
        ["🤚", "raised hand"],
        ["🫶", "heart hands love"],
        ["🤲", "palms open"],
        ["✍️", "write sign"],
        ["🫡", "salute respect"],
        ["🤌", "pinched fingers"],
      ],
    },
    {
      id: "hearts",
      label: "Hearts",
      emojis: [
        ["❤️", "red heart love"],
        ["🧡", "orange heart"],
        ["💛", "yellow heart"],
        ["💚", "green heart"],
        ["💙", "blue heart"],
        ["💜", "purple heart"],
        ["🖤", "black heart"],
        ["🤍", "white heart"],
        ["🤎", "brown heart"],
        ["💔", "broken heart"],
        ["❣️", "heart exclamation"],
        ["💕", "two hearts love"],
        ["💖", "sparkling heart"],
        ["💗", "growing heart"],
        ["💘", "heart arrow cupid"],
        ["💝", "heart gift"],
      ],
    },
    {
      id: "objects",
      label: "Objects",
      emojis: [
        ["📈", "chart up growth stock"],
        ["📉", "chart down loss"],
        ["💰", "money bag"],
        ["💵", "dollar cash money"],
        ["💳", "card payment"],
        ["🪙", "coin"],
        ["🏦", "bank"],
        ["📊", "bar chart data"],
        ["💼", "briefcase business work"],
        ["📱", "phone mobile"],
        ["💻", "laptop computer"],
        ["📞", "telephone call"],
        ["📧", "email mail"],
        ["📅", "calendar date schedule"],
        ["⏰", "alarm clock time"],
        ["⌛", "hourglass wait"],
        ["📌", "pin"],
        ["📎", "paperclip attach"],
        ["📝", "memo note"],
        ["📄", "document page"],
        ["🔑", "key"],
        ["🔒", "lock secure"],
        ["🎁", "gift present"],
        ["🎉", "party popper celebrate"],
        ["🏆", "trophy win"],
        ["🚀", "rocket launch"],
        ["💡", "idea bulb"],
        ["☕", "coffee"],
      ],
    },
    {
      id: "symbols",
      label: "Symbols",
      emojis: [
        ["✅", "check done yes"],
        ["❌", "cross no wrong"],
        ["⚠️", "warning caution"],
        ["❗", "exclamation important"],
        ["❓", "question"],
        ["💯", "hundred perfect"],
        ["🔥", "fire hot"],
        ["⭐", "star"],
        ["✨", "sparkles new"],
        ["⚡", "zap fast"],
        ["🔔", "bell notification"],
        ["📣", "megaphone announce"],
        ["🆕", "new"],
        ["🆗", "ok"],
        ["🔝", "top"],
        ["➡️", "arrow right next"],
        ["⬆️", "arrow up"],
        ["⬇️", "arrow down"],
        ["🔄", "refresh repeat"],
        ["📍", "location pin"],
        ["🟢", "green circle online"],
        ["🔴", "red circle live"],
      ],
    },
  ];

const COLUMNS = 8;

type EmojiPickerButtonProps = {
  onPick: (emoji: string) => void;
  disabled?: boolean;
  /** Where focus lands when the picker closes, so typing continues without a click. */
  returnFocusRef?: RefObject<HTMLTextAreaElement | null>;
  className?: string;
  /** A server's own, over the ordinary ones. */
  own?: (close: () => void) => React.ReactNode;
};

export function EmojiPickerButton({
  onPick,
  disabled,
  returnFocusRef,
  className,
  own,
}: EmojiPickerButtonProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const buttonRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const sections = useMemo(() => {
    const q = query.trim().toLowerCase();
    const base = q
      ? [
          {
            id: "results",
            label: "Results",
            emojis: EMOJI_CATEGORIES.flatMap((c) =>
              c.emojis.filter(([, kw]) => kw.includes(q)),
            ),
          },
        ]
      : EMOJI_CATEGORIES;
    return base.map((s, i) => ({
      ...s,
      start: base.slice(0, i).reduce((n, prev) => n + prev.emojis.length, 0),
    }));
  }, [query]);

  const flat = useMemo(
    () => sections.flatMap((s) => s.emojis.map(([e]) => e)),
    [sections],
  );

  const pick = (emoji: string) => {
    onPick(emoji);
    setOpen(false);
    setQuery("");
  };

  const focusIndex = (i: number) =>
    buttonRefs.current[Math.max(0, Math.min(flat.length - 1, i))]?.focus();

  const handleGridKey = (e: React.KeyboardEvent, index: number) => {
    const moves: Record<string, number> = {
      ArrowRight: 1,
      ArrowLeft: -1,
      ArrowDown: COLUMNS,
      ArrowUp: -COLUMNS,
    };
    if (e.key in moves) {
      e.preventDefault();
      focusIndex(index + moves[e.key]);
    } else if (e.key === "Home") {
      e.preventDefault();
      focusIndex(0);
    } else if (e.key === "End") {
      e.preventDefault();
      focusIndex(flat.length - 1);
    }
  };

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setQuery("");
      }}
    >
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className={cn(className, open && "bg-accent text-foreground")}
          title="Emoji"
          aria-label="Insert emoji"
          disabled={disabled}
        >
          <Icon icon="solar:smile-circle-linear" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="start"
        className="w-[300px] overflow-hidden p-0"
        onCloseAutoFocus={(e) => {
          if (!returnFocusRef?.current) return;
          e.preventDefault();
          returnFocusRef.current.focus();
        }}
      >
        {own?.(() => setOpen(false))}
        <div className="border-border border-b p-2">
          <div className="bg-muted flex h-8 items-center gap-2 rounded-md px-2.5">
            <Icon
              icon="solar:magnifier-linear"
              className="text-muted-foreground h-3.5 w-3.5 shrink-0"
              aria-hidden
            />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown" && flat.length) {
                  e.preventDefault();
                  focusIndex(0);
                } else if (e.key === "Enter" && flat.length) {
                  e.preventDefault();
                  pick(flat[0]);
                }
              }}
              placeholder="Search emoji"
              aria-label="Search emoji"
              className="placeholder:text-muted-foreground/70 touch:text-base h-full w-full bg-transparent text-[13px] outline-none"
            />
          </div>
        </div>

        <div className="custom-scrollbar max-h-[260px] overflow-y-auto p-2">
          {flat.length === 0 ? (
            <p className="text-muted-foreground py-8 text-center text-xs">
              No emoji match “{query.trim()}”
            </p>
          ) : (
            sections.map((section) => (
              <div
                key={section.id}
                role="group"
                aria-label={section.label}
                className="mb-1.5 last:mb-0"
              >
                {section.label && (
                  <p className="text-muted-foreground px-1 pt-0.5 pb-1 text-xs font-medium">
                    {section.label}
                  </p>
                )}
                <div className="grid grid-cols-8 gap-0.5">
                  {section.emojis.map(([emoji, keywords], i) => {
                    const index = section.start + i;
                    return (
                      <button
                        key={emoji}
                        ref={(el) => {
                          buttonRefs.current[index] = el;
                        }}
                        type="button"
                        title={keywords.split(" ")[0]}
                        aria-label={keywords.split(" ")[0]}
                        tabIndex={index === 0 ? 0 : -1}
                        onClick={() => pick(emoji)}
                        onKeyDown={(e) => handleGridKey(e, index)}
                        className="hover:bg-muted focus-visible:bg-muted focus-visible:ring-primary/40 flex h-8 w-8 items-center justify-center rounded-md text-[19px] leading-none transition-colors focus-visible:ring-2 focus-visible:outline-none"
                      >
                        {emoji}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

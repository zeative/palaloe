"use client";

import { nextSlot } from "@palaloe/contracts";
import { Icon } from "@/components/icon";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { t } from "@/i18n";
import { getAllSnippet } from "@/services/snippet";
import type { TSnippet, TSnippetChannel } from "@/services/snippet/types";
import { cn } from "@/utils/classname";
import { SNIPPET_KEY } from "./channel-meta";

// "/keyword" right before the caret, at the start or after whitespace (so URLs like a/b don't trigger it).
const SLASH_QUERY = /(?:^|\s)\/([\w-]*)$/;

type PickerState = {
  open: boolean;
  query: string;
  slashStart: number | null;
  caret: number;
};
const CLOSED: PickerState = {
  open: false,
  query: "",
  slashStart: null,
  caret: 0,
};

function rank(s: TSnippet, q: string) {
  if (!q) return 0;
  if (s.shortcut.startsWith(q)) return 0;
  if (s.shortcut.includes(q)) return 1;
  if (s.title.toLowerCase().includes(q)) return 2;
  if (s.content.toLowerCase().includes(q)) return 3;
  return -1;
}

export function useSnippetPicker({
  channel,
  value,
  textareaRef,
  onChange,
  onPick,
  fill,
}: {
  // "ALL" lists only the snippets meant for every channel (marketplace inboxes).
  channel: TSnippetChannel;
  value: string;
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
  onChange: (next: string) => void;
  onPick: (snippet: TSnippet) => void;
  /** Puts what is known of this chat in the text. */
  fill: (text: string) => Promise<string>;
}) {
  const [state, setState] = useState<PickerState>(CLOSED);
  const [active, setActive] = useState(0);

  // One fetch per channel; filtering happens here so every keystroke is instant.
  const query = useQuery({
    queryKey: [...SNIPPET_KEY, "picker", channel],
    queryFn: async () =>
      (await getAllSnippet({ channel, rows: 200 })).content?.entries ?? [],
    enabled: state.open,
    staleTime: 60_000,
  });

  const items = useMemo(() => {
    const q = state.query.toLowerCase();
    return (query.data ?? [])
      .map((s) => ({ s, r: rank(s, q) }))
      .filter((x) => x.r >= 0)
      .sort((a, b) => a.r - b.r)
      .map((x) => x.s);
  }, [query.data, state.query]);

  const activeIndex = Math.min(active, Math.max(0, items.length - 1));

  // Call from the textarea's onChange with the new value and caret.
  const sync = (text: string, caret: number) => {
    const m = SLASH_QUERY.exec(text.slice(0, caret));
    if (m) {
      setState({
        open: true,
        query: m[1],
        slashStart: caret - m[1].length - 1,
        caret,
      });
      setActive(0);
    } else if (state.slashStart !== null || state.open) {
      setState(CLOSED);
    }
  };

  const toggle = () => {
    if (state.open) return setState(CLOSED);
    const caret = textareaRef.current?.selectionStart ?? value.length;
    setState({ open: true, query: "", slashStart: null, caret });
    setActive(0);
    textareaRef.current?.focus();
  };

  const close = () => setState(CLOSED);

  const pick = async (s: TSnippet) => {
    setState(CLOSED);
    const content = await fill(s.content);
    const start = state.slashStart ?? state.caret;
    const end =
      state.slashStart !== null
        ? state.slashStart + 1 + state.query.length
        : state.caret;
    const next = value.slice(0, start) + content + value.slice(end);
    onChange(next);
    onPick(s);
    const caret = start + content.length;
    // What nobody knows is next to be typed.
    const open = nextSlot(next, start);
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (!el) return;
      el.focus();
      if (open) el.setSelectionRange(open.start, open.end);
      else el.setSelectionRange(caret, caret);
    });
  };

  // Returns true when the key was used by the picker, so the composer skips its own handling (e.g. send on Enter).
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!state.open) return false;
    if (e.key === "Escape") {
      e.preventDefault();
      close();
      return true;
    }
    if (items.length === 0) return false;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const delta = e.key === "ArrowDown" ? 1 : -1;
      setActive((activeIndex + delta + items.length) % items.length);
      return true;
    }
    if ((e.key === "Enter" && !e.shiftKey) || e.key === "Tab") {
      e.preventDefault();
      void pick(items[activeIndex]);
      return true;
    }
    return false;
  };

  return {
    open: state.open,
    sync,
    toggle,
    close,
    onKeyDown,
    panelProps: {
      open: state.open,
      query: state.query,
      items,
      activeIndex,
      isLoading: query.isLoading,
      isError: query.isError,
      onRetry: () => query.refetch(),
      onHover: setActive,
      onPick: (s: TSnippet) => void pick(s),
      onClose: close,
    },
  };
}

export function SnippetPickerPanel({
  open,
  query,
  items,
  activeIndex,
  isLoading,
  isError,
  onRetry,
  onHover,
  onPick,
  onClose,
  className,
}: ReturnType<typeof useSnippetPicker>["panelProps"] & { className?: string }) {
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    listRef.current
      ?.querySelector(`[data-index="${activeIndex}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [activeIndex]);

  if (!open) return null;

  return (
    <div
      className={cn(
        "bg-popover shadow-elevated animate-in fade-in slide-in-from-bottom-1 absolute right-3 bottom-full left-3 z-30 mb-1 overflow-hidden rounded-lg max-md:inset-x-2 max-md:rounded-2xl sm:right-auto sm:w-96",
        className,
      )}
      // Keep focus in the textarea while clicking inside the panel.
      onMouseDown={(e) => e.preventDefault()}
    >
      <div className="text-muted-foreground flex items-center justify-between gap-2 border-b px-3 py-2 text-xs font-medium">
        <span className="truncate">
          {query ? t("Snippets matching “/{query}”", { query }) : t("Snippets")}
        </span>
        <span className="hidden shrink-0 font-normal sm:inline">
          {t("↑↓ to move · Enter to insert · Esc")}
        </span>
        <button
          type="button"
          onClick={onClose}
          className="hover:bg-muted touch:-my-1.5 touch:-mr-2 touch:size-9 grid shrink-0 place-items-center rounded p-0.5 sm:hidden"
          aria-label={t("Close snippets")}
        >
          <Icon icon="solar:close-linear" className="size-3.5" aria-hidden />
        </button>
      </div>

      {isLoading ? (
        <div className="text-muted-foreground flex items-center gap-2 px-3 py-4 text-sm">
          <Icon
            icon="solar:loader-linear"
            className="size-4 animate-spin"
            aria-hidden
          />
          {t("Loading snippets…")}
        </div>
      ) : isError ? (
        <div className="text-muted-foreground flex items-center justify-between gap-2 px-3 py-3 text-sm">
          <span>{t("Couldn't load snippets.")}</span>
          <button
            type="button"
            className="text-primary font-medium hover:underline"
            onClick={onRetry}
          >
            {t("Retry")}
          </button>
        </div>
      ) : items.length === 0 ? (
        <div className="flex flex-col gap-1 px-3 py-3 text-sm">
          <span className="text-muted-foreground">
            {query
              ? t("No snippet matches “/{query}”.", { query })
              : t("No snippets for this channel yet.")}
          </span>
          <Link
            href="/snippets"
            className="text-primary font-medium hover:underline"
          >
            {t("Manage snippets")}
          </Link>
        </div>
      ) : (
        <ul
          ref={listRef}
          role="listbox"
          aria-label={t("Snippets")}
          className="custom-scrollbar max-h-64 overflow-y-auto"
        >
          {items.map((s, i) => (
            <li
              key={s.id}
              role="option"
              aria-selected={i === activeIndex}
              data-index={i}
            >
              <button
                type="button"
                className={cn(
                  "border-border touch:py-3 flex w-full flex-col gap-0.5 border-b px-3 py-2 text-left text-sm transition-colors outline-none last:border-0",
                  i === activeIndex ? "bg-muted" : "hover:bg-muted/60",
                )}
                onMouseEnter={() => onHover(i)}
                onClick={() => onPick(s)}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span className="text-primary shrink-0 font-medium">
                    /{s.shortcut}
                  </span>
                  <span className="text-foreground truncate text-xs">
                    {s.title}
                  </span>
                  {s.attachments.length > 0 ? (
                    <span className="text-muted-foreground ml-auto inline-flex shrink-0 items-center gap-0.5 text-[11px]">
                      <Icon
                        icon="solar:paperclip-linear"
                        className="size-3"
                        aria-hidden
                      />
                      {s.attachments.length}
                    </span>
                  ) : null}
                </span>
                <span className="text-muted-foreground line-clamp-1 text-xs">
                  {s.content || t("Attachments only")}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

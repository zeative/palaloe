"use client";

import { Icon } from "@/components/icon";
import { useEffect, useRef } from "react";
import {
  StatusGlyph,
  type TStatusShape,
  type TStatusTone,
} from "@/components/status";
import { cn } from "@/utils/classname";
import { nf } from "@/utils/format";

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable ||
    /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));

/** Finds in the list below. "/" goes to it, Escape empties it. */
export function SearchField({
  value,
  onChange,
  placeholder = "Search",
  label,
  icon = "solar:magnifier-linear",
  shortcut = true,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  label: string;
  icon?: string;
  /** "/" goes to the first one on the page. */
  shortcut?: boolean;
  className?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!shortcut) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey)
        return;
      // Not from under a dialog, nor out of another field.
      if (isTyping(event.target) || document.querySelector("[role=dialog]"))
        return;
      event.preventDefault();
      input.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [shortcut]);

  return (
    <div
      className={cn(
        "group/search hover:bg-accent/60 focus-within:bg-background focus-within:border-subtle-foreground focus-within:ring-ring/8 relative flex h-7 w-56 shrink-0 items-center gap-2 rounded-md border border-transparent pr-1 pl-2 transition-[background-color,border-color,box-shadow] duration-(--duration-fast) focus-within:ring-3",
        "first:-ml-2",
        value && "bg-accent/60",
        className,
      )}
    >
      <Icon
        icon={icon}
        className="text-subtle-foreground size-4 shrink-0"
        aria-hidden
      />
      <input
        ref={input}
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Escape") return;
          if (value) onChange("");
          else event.currentTarget.blur();
        }}
        placeholder={placeholder}
        aria-label={label}
        aria-keyshortcuts={shortcut ? "/" : undefined}
        className="placeholder:text-subtle-foreground min-w-0 flex-1 bg-transparent text-sm outline-none [&::-webkit-search-cancel-button]:hidden"
      />
      {value ? (
        <button
          type="button"
          aria-label="Clear the search"
          onClick={() => {
            onChange("");
            input.current?.focus();
          }}
          className="text-subtle-foreground hover:text-foreground grid size-5 shrink-0 place-items-center rounded"
        >
          <Icon icon="solar:close-linear" className="size-3.5" aria-hidden />
        </button>
      ) : shortcut ? (
        <kbd
          aria-hidden
          className="text-subtle-foreground text-2xs hidden size-5 shrink-0 place-items-center rounded border font-sans opacity-0 transition-opacity group-focus-within/search:opacity-0 group-hover/search:opacity-100 md:grid"
        >
          /
        </kbd>
      ) : null}
    </div>
  );
}

export type TFilterOption<T extends string> = {
  value: T;
  label: string;
  count?: number;
  shape?: TStatusShape;
  tone?: TStatusTone;
  icon?: string;
  /** The class that paints its part of a chart. */
  swatch?: string;
};

/** Which part of the list shows. All of them in sight, with how many each has. */
export function FilterTabs<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly TFilterOption<T>[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="flex items-center gap-0.5 first:-ml-2"
    >
      {options.map((option) => {
        const on = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(option.value)}
            className={cn(
              "focus-visible:ring-ring/50 flex h-7 shrink-0 items-center gap-1.5 rounded-md px-2 text-sm whitespace-nowrap transition-colors duration-(--duration-fast) focus-visible:ring-2 focus-visible:outline-none",
              on
                ? "bg-accent text-foreground font-medium"
                : "text-muted-foreground hover:text-foreground hover:bg-accent/60",
            )}
          >
            {option.shape ? (
              <StatusGlyph
                shape={option.shape}
                tone={option.tone}
                still
                className="size-3.5"
              />
            ) : option.swatch ? (
              <span
                aria-hidden
                className={cn("size-2 rounded-full", option.swatch)}
              />
            ) : option.icon ? (
              <Icon icon={option.icon} className="size-3.5" aria-hidden />
            ) : null}
            {option.label}
            {option.count !== undefined ? (
              <span className="text-subtle-foreground text-xs font-normal tabular-nums">
                {nf.format(option.count)}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

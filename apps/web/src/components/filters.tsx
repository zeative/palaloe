"use client";

import { Icon } from "@/components/icon";
import Link from "next/link";
import { useEffect, useRef } from "react";
import {
  StatusGlyph,
  type TStatusShape,
  type TStatusTone,
} from "@/components/status";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { t } from "@/i18n";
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
  placeholder = t("Search"),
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
        "touch:h-11 touch:rounded-xl touch:bg-muted touch:pl-3 group/search hover:bg-accent/60 focus-within:bg-background focus-within:border-subtle-foreground focus-within:ring-ring/8 relative flex h-7 w-56 shrink-0 items-center gap-2 rounded-md border border-transparent pr-1 pl-2 transition-[background-color,border-color,box-shadow] duration-(--duration-fast) focus-within:ring-3 max-md:w-auto max-md:flex-1 max-md:basis-60",
        "md:first:-ml-2",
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
        className="placeholder:text-subtle-foreground touch:text-base min-w-0 flex-1 bg-transparent text-sm outline-none [&::-webkit-search-cancel-button]:hidden"
      />
      {value ? (
        <button
          type="button"
          aria-label={t("Clear the search")}
          onClick={() => {
            onChange("");
            input.current?.focus();
          }}
          className="text-subtle-foreground hover:text-foreground touch:size-9 grid size-5 shrink-0 place-items-center rounded"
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

/** In a page's toolbar, all but the search: on a phone a row to swipe along. */
export const Filters = ({ children }: { children: React.ReactNode }) => (
  <div className="custom-scrollbar max-md:-mx-(--gutter) max-md:flex max-md:w-[calc(100%+2*var(--gutter))] max-md:items-center max-md:gap-2 max-md:overflow-x-auto max-md:px-(--gutter) md:contents">
    {children}
  </div>
);

/** What narrows a list looks the same everywhere: a chip once it is a finger's. */
const CHIP =
  "focus-visible:ring-ring/50 touch:h-9 touch:rounded-full touch:border touch:px-3.5 flex h-7 shrink-0 items-center gap-1.5 rounded-md px-2 text-sm whitespace-nowrap transition-colors duration-(--duration-fast) focus-visible:ring-2 focus-visible:outline-none";
const CHIP_ON =
  "bg-accent text-foreground touch:border-transparent font-medium";
const CHIP_OFF =
  "text-muted-foreground hover:text-foreground hover:bg-accent/60";

/** One of many, or any of them: its name until one is picked, then that one. */
export function FilterMenu({
  label,
  options,
  value,
  onChange,
  edit,
}: {
  label: string;
  options: readonly { value: string; label: string; mark?: React.ReactNode }[];
  /** Where what is listed here is changed. */
  edit?: { href: string; label: string };
  /** "" for any. */
  value: string;
  onChange: (value: string) => void;
}) {
  const picked = options.find((option) => option.value === value);
  if (options.length === 0) return null;
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={picked ? `${label}: ${picked.label}` : label}
          className={cn(
            CHIP,
            "data-[state=open]:bg-accent max-w-44",
            picked ? CHIP_ON : CHIP_OFF,
          )}
        >
          {picked?.mark}
          <span className="truncate">{picked?.label ?? label}</span>
          <Icon
            icon="solar:alt-arrow-down-linear"
            className="text-subtle-foreground size-3 shrink-0"
            aria-hidden
          />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-80 w-48">
        {picked ? (
          <DropdownMenuItem onSelect={() => onChange("")}>
            {t("Any")}
          </DropdownMenuItem>
        ) : null}
        {options.map((option) => (
          <DropdownMenuItem
            key={option.value}
            onSelect={() => onChange(option.value)}
          >
            {option.mark}
            <span className="min-w-0 flex-1 truncate">{option.label}</span>
            {option.value === value ? (
              <Icon
                icon="solar:check-linear"
                className="size-3.5"
                aria-label={t("Now")}
              />
            ) : null}
          </DropdownMenuItem>
        ))}
        {edit ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild className="text-muted-foreground">
              <Link href={edit.href} prefetch={false}>
                <Icon
                  icon="solar:pen-linear"
                  className="size-3.5"
                  aria-hidden
                />
                {edit.label}
              </Link>
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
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
      className="touch:gap-2 flex items-center gap-0.5 md:first:-ml-2"
    >
      {options.map((option) => {
        const on = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(option.value)}
            className={cn(CHIP, on ? CHIP_ON : CHIP_OFF)}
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

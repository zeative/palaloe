"use client";

import { useState } from "react";
import { Icon } from "@/components/icon";
import { t } from "@/i18n";
import { cn } from "@/utils/classname";

/** A few short things in one field: words, numbers. Enter or a comma adds one. */
export function Chips({
  id,
  label,
  value,
  onChange,
  read,
  choices,
  show = (one) => one,
  mark,
  wrong,
  max,
  maxLength = 200,
  placeholder,
  disabled,
  className,
}: {
  id?: string;
  label: string;
  value: string[];
  onChange: (value: string[]) => void;
  /** What was typed, as it is kept; null when it is nothing that can be. */
  read: (text: string) => string | null;
  /** When what was typed can be several things: which of them is it? */
  choices?: (text: string) => { value: string; label: string; icon: string }[];
  show?: (one: string) => string;
  /** Before each of them. */
  mark?: (one: string) => React.ReactNode;
  /** Said when it cannot be read. */
  wrong: string;
  max: number;
  maxLength?: number;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}) {
  const [text, setText] = useState("");
  const [isWrong, setIsWrong] = useState(false);
  const isFull = value.length >= max;
  const open = isFull ? [] : (choices?.(text) ?? []);
  const pick = (one: string) => {
    if (!value.includes(one)) onChange([...value, one]);
    setText("");
    setIsWrong(false);
  };
  const add = (typed: string) => {
    // Several pasted at once, from a list or a sheet.
    const parts = typed.split(/[,;\n]+/).filter((part) => part.trim());
    if (parts.length === 0) return setText("");
    const next = [...value];
    const left: string[] = [];
    for (const part of parts) {
      const [only, ...more] = choices?.(part) ?? [];
      const one = only && more.length === 0 ? only.value : read(part);
      if (one === null || (next.length >= max && !next.includes(one)))
        left.push(part.trim());
      else if (!next.includes(one)) next.push(one);
    }
    setText(left.join(", "));
    setIsWrong(left.length > 0);
    if (next.length > value.length) onChange(next);
  };
  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", className)}>
      <div
        className={cn(
          "border-input focus-within:border-ring focus-within:ring-ring/15 touch:min-h-11 flex min-h-9 flex-wrap items-center gap-1 rounded-lg border p-1 transition-[border-color,box-shadow] focus-within:ring-3",
          disabled && "opacity-50",
        )}
      >
        {value.map((one) => (
          <span
            key={one}
            className="bg-muted touch:h-9 flex h-7 max-w-full items-center gap-0.5 rounded-md pl-2 text-sm"
          >
            {mark?.(one)}
            <span className="truncate">{show(one)}</span>
            <button
              type="button"
              disabled={disabled}
              aria-label={t("Take out {name}", { name: show(one) })}
              onClick={() => onChange(value.filter((other) => other !== one))}
              className="text-subtle-foreground hover:text-foreground focus-visible:ring-ring/50 touch:size-9 grid size-7 shrink-0 place-items-center rounded-md focus-visible:ring-2 focus-visible:outline-none"
            >
              <Icon icon="solar:close-linear" className="size-3" aria-hidden />
            </button>
          </span>
        ))}
        {isFull ? null : (
          <input
            id={id}
            value={text}
            disabled={disabled}
            aria-label={label}
            aria-invalid={isWrong}
            maxLength={maxLength}
            placeholder={value.length > 0 ? undefined : placeholder}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            onChange={(event) => {
              setIsWrong(false);
              const typed = event.target.value;
              if (/[,;\n]/.test(typed)) add(typed);
              else setText(typed);
            }}
            // One that is asked about waits for the answer.
            onBlur={() => (open.length > 1 ? undefined : add(text))}
            onKeyDown={(event) => {
              if (event.key === "Backspace" && !text && value.length > 0) {
                onChange(value.slice(0, -1));
              }
              if (event.key !== "Enter" || !text.trim()) return;
              // It adds this one, and does not save the form around it.
              event.preventDefault();
              add(text);
            }}
            className="placeholder:text-subtle-foreground touch:h-9 touch:text-base h-7 min-w-24 flex-1 bg-transparent px-1.5 text-sm outline-none"
          />
        )}
      </div>
      {open.length > 1 ? (
        <div
          role="group"
          aria-label={t("Where?")}
          className="flex flex-wrap gap-1"
        >
          {open.map(({ value: one, label: where, icon }) => (
            <button
              key={one}
              type="button"
              onClick={() => pick(one)}
              className="hover:bg-accent focus-visible:ring-ring/50 touch:h-10 flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-sm focus-visible:ring-2 focus-visible:outline-none"
            >
              <Icon icon={icon} className="size-4" aria-hidden />
              {where}
            </button>
          ))}
        </div>
      ) : isWrong ? (
        <p role="alert" className="text-destructive text-xs">
          {isFull ? t("{max} is the most there can be", { max }) : wrong}
        </p>
      ) : null}
    </div>
  );
}

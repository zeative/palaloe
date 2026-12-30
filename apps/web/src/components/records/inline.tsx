"use client";

import { numberIn } from "@palaloe/contracts";
import { useState } from "react";
import { t } from "@/i18n";
import { cn } from "@/utils/classname";
import { nf } from "@/utils/format";
import { PRESS, VALUE } from "./fact";

/**
 * Text without a box until you are in it. Leaving it, or Enter, keeps what was
 * written; Escape does not.
 */
export function InlineText({
  value,
  onSave,
  label,
  placeholder = t("Add"),
  required,
  readOnly,
  max = 300,
  className,
  ...props
}: Omit<
  React.ComponentProps<"input">,
  "value" | "onChange" | "defaultValue" | "maxLength"
> & {
  value: string | null;
  /** Null: it was emptied. */
  onSave: (value: string | null) => void;
  label: string;
  /** Emptied, it is what it was. */
  required?: boolean;
  max?: number;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const keep = () => {
    if (draft === null) return;
    const next = draft.trim() || null;
    setDraft(null);
    if (next === value || (next === null && required)) return;
    onSave(next);
  };
  return (
    <input
      {...props}
      aria-label={label}
      readOnly={readOnly}
      placeholder={readOnly ? "—" : placeholder}
      autoComplete="off"
      maxLength={max}
      value={draft ?? value ?? ""}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={keep}
      onKeyDown={(event) => {
        if (event.key === "Enter" && !event.nativeEvent.isComposing)
          event.currentTarget.blur();
        if (event.key === "Escape") {
          event.stopPropagation();
          setDraft(null);
        }
      }}
      className={cn(
        VALUE,
        !readOnly && PRESS,
        "placeholder:text-subtle-foreground touch:text-base w-full truncate bg-transparent focus:bg-transparent",
        className,
      )}
    />
  );
}

/** The same for a number: grouped while it is read, bare while it is written. */
export function InlineNumber({
  value,
  onSave,
  label,
  unit,
  placeholder = t("Add"),
  readOnly,
  className,
}: {
  value: number | null;
  onSave: (value: number | null) => void;
  label: string;
  /** What goes before it: "Rp". */
  unit?: string;
  placeholder?: string;
  readOnly?: boolean;
  className?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown =
    value === null ? "" : [unit, nf.format(value)].filter(Boolean).join(" ");
  const keep = () => {
    if (draft === null) return;
    const next = numberIn(draft);
    setDraft(null);
    // Emptied, or something that is no number, which leaves it as it was.
    if (next === null ? draft.trim() !== "" : false) return;
    if (next !== value) onSave(next === null ? null : Math.max(0, next));
  };
  return (
    <input
      aria-label={label}
      readOnly={readOnly}
      placeholder={readOnly ? "—" : placeholder}
      autoComplete="off"
      inputMode="decimal"
      maxLength={24}
      value={draft ?? shown}
      onFocus={() => readOnly || setDraft(value === null ? "" : String(value))}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={keep}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
        if (event.key === "Escape") {
          event.stopPropagation();
          setDraft(value === null ? "" : String(value));
        }
      }}
      className={cn(
        VALUE,
        !readOnly && PRESS,
        "placeholder:text-subtle-foreground touch:text-base w-full bg-transparent tabular-nums focus:bg-transparent",
        className,
      )}
    />
  );
}

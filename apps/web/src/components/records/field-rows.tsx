"use client";

import type { TField, TFieldSubject, TFieldValues } from "@palaloe/contracts";
import Link from "next/link";
import { Icon } from "@/components/icon";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Switch } from "@/components/ui/switch";
import { t } from "@/i18n";
import { useFields } from "@/services/fields";
import { useMay } from "@/stores/auth";
import { cn } from "@/utils/classname";
import { nf } from "@/utils/format";
import { DayPicker } from "./due";
import { Fact, PRESS, VALUE } from "./fact";
import { InlineNumber, InlineText } from "./inline";

type TValue = TFieldValues[string] | undefined;

/** The shop's own fields of one record, each changed where it stands. */
export function FieldRows({
  subject,
  values,
  onChange,
  disabled,
}: {
  subject: TFieldSubject;
  values: TFieldValues;
  onChange: (changes: Record<string, TFieldValues[string] | null>) => void;
  disabled?: boolean;
}) {
  const fields = useFields(subject);
  return fields.map((field) => (
    <Fact key={field.id} label={field.name}>
      <Value
        field={field}
        value={values[field.id]}
        disabled={disabled}
        onChange={(value) => onChange({ [field.id]: value })}
      />
    </Fact>
  ));
}

/** Where a new one is made, at the end of them. */
export function AddField() {
  const may = useMay();
  if (!may("labels", "edit")) return null;
  return (
    <Link
      href="/fields"
      prefetch={false}
      className="text-subtle-foreground hover:text-foreground focus-visible:ring-ring/50 touch:h-10 flex h-7 w-fit items-center gap-1.5 rounded-md text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:outline-none"
    >
      <Icon icon="solar:add-linear" className="size-3.5" aria-hidden />
      {t("Field")}
    </Link>
  );
}

const LINK = /^https?:\/\/\S+$/;

function Value({
  field: { name, kind, options },
  value,
  onChange,
  disabled,
}: {
  field: TField;
  value: TValue;
  onChange: (value: TFieldValues[string] | null) => void;
  disabled?: boolean;
}) {
  if (kind === "check")
    return (
      <Switch
        aria-label={name}
        checked={value === true}
        disabled={disabled}
        onCheckedChange={(next) => onChange(next)}
        className="mx-2"
      />
    );
  if (kind === "date")
    return (
      <DayPicker
        label={name}
        value={typeof value === "string" ? value : null}
        onChange={onChange}
        disabled={disabled}
      />
    );
  if (disabled)
    return value === undefined ? (
      <span className="text-subtle-foreground px-2">—</span>
    ) : (
      <span className="px-2 break-words">
        {typeof value === "number" ? nf.format(value) : String(value)}
      </span>
    );
  if (kind === "number")
    return (
      <InlineNumber
        label={name}
        value={typeof value === "number" ? value : null}
        onSave={onChange}
      />
    );
  if (kind === "choice")
    return (
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label={name}
            className={cn(VALUE, PRESS, "truncate text-left")}
          >
            {value === undefined ? (
              <span className="text-subtle-foreground">{t("Add")}</span>
            ) : (
              String(value)
            )}
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="max-h-80 w-48">
          {options.map((option) => (
            <DropdownMenuItem
              key={option}
              onSelect={() => option !== value && onChange(option)}
            >
              <span className="min-w-0 flex-1 truncate">{option}</span>
              {option === value ? (
                <Icon
                  icon="solar:check-linear"
                  className="size-3.5"
                  aria-label={t("Now")}
                />
              ) : null}
            </DropdownMenuItem>
          ))}
          {value === undefined ? null : (
            <DropdownMenuItem
              className="text-muted-foreground"
              onSelect={() => onChange(null)}
            >
              {t("None")}
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    );
  const text = value === undefined ? null : String(value);
  return (
    <>
      <InlineText label={name} value={text} max={2000} onSave={onChange} />
      {text && LINK.test(text) ? (
        <a
          href={text}
          target="_blank"
          rel="noreferrer"
          aria-label={t("Open {name}", { name })}
          className="text-subtle-foreground hover:text-foreground grid size-7 shrink-0 place-items-center"
        >
          <Icon
            icon="solar:arrow-right-up-linear"
            className="size-3.5"
            aria-hidden
          />
        </a>
      ) : null}
    </>
  );
}

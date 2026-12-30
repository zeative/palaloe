"use client";

import type { TCompanyRef, TContactRef } from "@palaloe/contracts";
import { useState } from "react";
import { Icon } from "@/components/icon";
import { ContactAvatar } from "@/components/inbox/contact-avatar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { useSettled } from "@/hooks/use-settled";
import { t } from "@/i18n";
import { useCompanies, useCompanyActions } from "@/services/companies";
import { useFindContacts } from "@/services/contacts";
import { useMay } from "@/stores/auth";
import { cn } from "@/utils/classname";
import { PRESS, VALUE } from "./fact";

/** One contact or company out of all of them: found by typing, or made. */

type TRow = { id: string; name: string; mark: React.ReactNode };

function Picker({
  label,
  placeholder,
  shown,
  boxed,
  text,
  onText,
  rows,
  isOpen,
  onOpen,
  onPick,
  onMake,
  onClear,
  className,
}: {
  label: string;
  placeholder: string;
  /** The one that is picked. */
  shown: React.ReactNode;
  /** In a form, where it is a field like the others. */
  boxed?: boolean;
  text: string;
  onText: (text: string) => void;
  rows: TRow[];
  isOpen: boolean;
  onOpen: (isOpen: boolean) => void;
  onPick: (id: string) => void;
  onMake?: () => void;
  onClear?: () => void;
  className?: string;
}) {
  const [at, setAt] = useState(0);
  const row =
    "hover:bg-accent focus-visible:ring-ring/50 touch:h-11 touch:gap-3 flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-sm focus-visible:ring-2 focus-visible:outline-none";
  const pick = (id: string) => {
    onPick(id);
    onOpen(false);
  };
  return (
    <Popover
      open={isOpen}
      onOpenChange={(next) => {
        onOpen(next);
        onText("");
        setAt(0);
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={label}
          className={cn(
            "flex items-center text-left",
            boxed
              ? "border-input hover:border-subtle-foreground/45 focus-visible:ring-ring/50 touch:h-11 h-9 w-full rounded-md border px-3 text-sm focus-visible:ring-2 focus-visible:outline-none"
              : cn(VALUE, PRESS),
            className,
          )}
        >
          {shown ?? (
            <span className="text-subtle-foreground">
              {boxed ? t("Pick one") : t("Add")}
            </span>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 p-1">
        <input
          value={text}
          maxLength={120}
          aria-label={placeholder}
          placeholder={placeholder}
          onChange={(event) => {
            onText(event.target.value);
            setAt(0);
          }}
          onKeyDown={(event) => {
            const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
            if (step && rows.length > 0) {
              event.preventDefault();
              setAt((at + step + rows.length) % rows.length);
            }
            if (event.key !== "Enter") return;
            event.preventDefault();
            if (rows[at]) pick(rows[at].id);
            else onMake?.();
          }}
          className="placeholder:text-subtle-foreground touch:h-11 touch:text-base mb-1 h-8 w-full border-b bg-transparent px-2 text-sm outline-none"
        />
        <ul className="custom-scrollbar max-h-64 overflow-y-auto">
          {rows.map(({ id, name, mark }, i) => (
            <li key={id}>
              <button
                type="button"
                className={cn(row, i === at && "bg-accent")}
                onClick={() => pick(id)}
              >
                {mark}
                <span className="min-w-0 flex-1 truncate">{name}</span>
              </button>
            </li>
          ))}
          {onMake ? (
            <li>
              <button type="button" className={row} onClick={onMake}>
                <Icon
                  icon="solar:add-linear"
                  className="text-subtle-foreground size-3.5"
                  aria-hidden
                />
                <span className="truncate">{text.trim()}</span>
              </button>
            </li>
          ) : null}
        </ul>
        {onClear ? (
          <div className="mt-1 border-t pt-1">
            <button
              type="button"
              className={cn(row, "text-muted-foreground")}
              onClick={() => {
                onClear();
                onOpen(false);
              }}
            >
              <Icon
                icon="solar:close-linear"
                className="size-3.5"
                aria-hidden
              />
              {t("Take out")}
            </button>
          </div>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}

const CompanyMark = () => (
  <Icon
    icon="solar:buildings-2-linear"
    className="text-muted-foreground size-4 shrink-0"
    aria-hidden
  />
);

export function CompanyPicker({
  value,
  onChange,
  boxed,
  disabled,
}: {
  value: TCompanyRef | null;
  onChange: (company: TCompanyRef | null) => void;
  boxed?: boolean;
  disabled?: boolean;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [text, setText] = useState("");
  const typed = text.trim();
  const { data } = useCompanies(
    { search: useSettled(typed), rows: 20 },
    isOpen,
  );
  const { add } = useCompanyActions();
  const may = useMay();
  const rows = data?.entries ?? [];
  const isNew =
    typed !== "" &&
    may("contacts", "edit") &&
    !rows.some(({ name }) => name.toLowerCase() === typed.toLowerCase());
  const shown = value ? <span className="truncate">{value.name}</span> : null;
  if (disabled)
    return (
      <span className="truncate px-2 text-sm">
        {shown ?? <span className="text-subtle-foreground">—</span>}
      </span>
    );
  return (
    <Picker
      label={t("Company")}
      placeholder={t("Find or make one")}
      shown={shown}
      boxed={boxed}
      text={text}
      onText={setText}
      isOpen={isOpen}
      onOpen={setIsOpen}
      rows={rows.map(({ id, name }) => ({ id, name, mark: <CompanyMark /> }))}
      onPick={(id) => {
        const company = rows.find((one) => one.id === id);
        if (company && id !== value?.id) onChange({ id, name: company.name });
      }}
      onMake={
        isNew
          ? () =>
              add.mutate(
                { name: typed },
                {
                  onSuccess: ({ id, name }) => {
                    onChange({ id, name });
                    setIsOpen(false);
                  },
                },
              )
          : undefined
      }
      onClear={value ? () => onChange(null) : undefined}
    />
  );
}

export function ContactPicker({
  value,
  onChange,
  boxed,
  disabled,
}: {
  value: TContactRef | null;
  onChange: (contact: TContactRef | null) => void;
  boxed?: boolean;
  disabled?: boolean;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [text, setText] = useState("");
  const { data: rows = [] } = useFindContacts(useSettled(text.trim()), isOpen);
  const shown = value ? (
    <span className="flex min-w-0 items-center gap-2">
      <ContactAvatar
        name={value.name}
        src={value.avatarUrl}
        size={18}
        className="text-[8px]!"
      />
      <span className="truncate">{value.name}</span>
    </span>
  ) : null;
  if (disabled)
    return (
      <span className="flex min-w-0 px-2 text-sm">
        {shown ?? <span className="text-subtle-foreground">—</span>}
      </span>
    );
  return (
    <Picker
      label={t("Contact")}
      placeholder={t("Find a contact")}
      shown={shown}
      boxed={boxed}
      text={text}
      onText={setText}
      isOpen={isOpen}
      onOpen={setIsOpen}
      rows={rows.map(({ id, name, avatarUrl }) => ({
        id,
        name,
        mark: <ContactAvatar name={name} src={avatarUrl} size={20} />,
      }))}
      onPick={(id) => {
        const contact = rows.find((one) => one.id === id);
        if (contact && id !== value?.id) {
          const { name, avatarUrl, category } = contact;
          onChange({ id, name, avatarUrl, category });
        }
      }}
      onClear={value ? () => onChange(null) : undefined}
    />
  );
}

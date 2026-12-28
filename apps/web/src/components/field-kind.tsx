"use client";

import {
  FIELD_KINDS,
  FIELD_OPTIONS_MAX,
  type TFieldKind,
} from "@palaloe/contracts";
import { useState } from "react";
import { Icon } from "@/components/icon";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { useCanEdit } from "@/stores/auth";
import { cn } from "@/utils/classname";

/** What kind of thing goes in a field, and picking one. */

export const KINDS: Record<TFieldKind, { icon: string; label: string }> = {
  text: { icon: "solar:text-field-linear", label: "Text" },
  number: { icon: "solar:hashtag-linear", label: "Number" },
  date: { icon: "solar:calendar-linear", label: "Date" },
  choice: { icon: "solar:list-check-linear", label: "Choice" },
  check: { icon: "solar:check-square-linear", label: "Yes or no" },
};

export function KindMenu({
  value,
  onChange,
}: {
  value: TFieldKind;
  onChange: (kind: TFieldKind) => void;
}) {
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label="Kind"
          className="hover:bg-accent data-[state=open]:bg-accent focus-visible:ring-ring/50 touch:h-9 flex h-7 items-center gap-1.5 rounded-md px-2 text-xs font-medium focus-visible:ring-2 focus-visible:outline-none"
        >
          <Icon
            icon={KINDS[value].icon}
            className="text-muted-foreground size-3.5"
            aria-hidden
          />
          {KINDS[value].label}
          <Icon
            icon="solar:alt-arrow-down-linear"
            className="text-subtle-foreground size-3"
            aria-hidden
          />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-40">
        {FIELD_KINDS.map((one) => (
          <DropdownMenuItem key={one} onSelect={() => onChange(one)}>
            <Icon
              icon={KINDS[one].icon}
              className="text-muted-foreground size-4"
              aria-hidden
            />
            {KINDS[one].label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** What there is to choose from: how many, and in what opens, which. */
export function KindOptions({
  name,
  value,
  onChange,
  isNew,
}: {
  name: string;
  value: string[];
  onChange: (options: string[]) => void;
  /** Nothing was chosen of them yet. */
  isNew?: boolean;
}) {
  const canEdit = useCanEdit();
  const [text, setText] = useState("");
  const add = () => {
    const next = text.trim();
    if (next && !value.includes(next) && value.length < FIELD_OPTIONS_MAX)
      onChange([...value, next]);
    setText("");
  };
  return (
    <Popover defaultOpen={isNew}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`Choices of ${name}`}
          className="text-muted-foreground hover:bg-accent hover:text-foreground data-[state=open]:bg-accent focus-visible:ring-ring/50 touch:h-9 h-7 max-w-48 truncate rounded-md px-2 text-xs focus-visible:ring-2 focus-visible:outline-none"
        >
          {value.length > 0 ? value.join(", ") : "Choices"}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-60 p-1">
        <ul className="custom-scrollbar max-h-60 overflow-y-auto">
          {value.map((option) => (
            <li
              key={option}
              className="touch:h-11 flex h-8 items-center gap-2 rounded-md pr-1 pl-2 text-sm"
            >
              <span className="min-w-0 flex-1 truncate">{option}</span>
              {canEdit && (isNew || value.length > 1) ? (
                <button
                  type="button"
                  aria-label={`Take out ${option}`}
                  onClick={() =>
                    onChange(value.filter((one) => one !== option))
                  }
                  className="text-subtle-foreground hover:text-foreground focus-visible:ring-ring/50 touch:size-9 grid size-6 place-items-center rounded focus-visible:ring-2 focus-visible:outline-none"
                >
                  <Icon
                    icon="solar:close-linear"
                    className="size-3"
                    aria-hidden
                  />
                </button>
              ) : null}
            </li>
          ))}
        </ul>
        {canEdit ? (
          <input
            value={text}
            maxLength={60}
            aria-label="Add a choice"
            placeholder="Add a choice"
            onChange={(event) => setText(event.target.value)}
            onBlur={add}
            onKeyDown={(event) => {
              if (event.key !== "Enter") return;
              event.preventDefault();
              event.stopPropagation();
              add();
            }}
            className={cn(
              "placeholder:text-subtle-foreground touch:h-11 touch:text-base h-8 w-full bg-transparent px-2 text-sm outline-none",
              value.length > 0 && "mt-1 border-t",
            )}
          />
        ) : null}
      </PopoverContent>
    </Popover>
  );
}

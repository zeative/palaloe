"use client";

import type { TColour } from "@palaloe/contracts";
import Link from "next/link";
import { useState } from "react";
import { Icon } from "@/components/icon";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { t } from "@/i18n";
import { useStage, useStages, useTags } from "@/services/labels";
import { useMay } from "@/stores/auth";
import { cn } from "@/utils/classname";
import { FILL } from "@/utils/colours";

/** Stages and tags wherever they are shown or picked. Their page is /labels. */

export const Dot = ({
  colour,
  className,
}: {
  colour: TColour | null | undefined;
  className?: string;
}) => (
  <span
    aria-hidden
    className={cn(
      "size-2 shrink-0 rounded-full",
      colour ? FILL[colour] : "border-subtle-foreground border",
      className,
    )}
  />
);

/** Where a contact is on the way to buying. */
export function StageBadge({
  id,
  className,
}: {
  id: string | null | undefined;
  className?: string;
}) {
  const stage = useStage(id);
  if (!stage) return <span className="text-subtle-foreground">—</span>;
  return (
    <span
      className={cn(
        "flex w-fit max-w-full min-w-0 items-center gap-2 text-sm",
        className,
      )}
    >
      <Dot colour={stage.colour} />
      <span className="truncate">{stage.name}</span>
    </span>
  );
}

export function TagBadge({
  name,
  onRemove,
  className,
}: {
  name: string;
  onRemove?: () => void;
  className?: string;
}) {
  const colour = useTags().find((tag) => tag.name === name)?.colour;
  return (
    <Badge
      variant="outline"
      className={cn(
        "bg-background max-w-40",
        onRemove && "touch:h-8 touch:rounded-lg touch:pl-2.5 pr-0.5",
        className,
      )}
    >
      {colour ? <Dot colour={colour} className="size-1.5" /> : null}
      <span className="truncate">{name}</span>
      {onRemove ? (
        <button
          type="button"
          onClick={onRemove}
          aria-label={t("Remove the tag {name}", { name })}
          className="tap text-subtle-foreground hover:text-foreground focus-visible:ring-ring/50 touch:size-7 grid size-4 place-items-center rounded-sm focus-visible:ring-2 focus-visible:outline-none"
        >
          <Icon icon="solar:close-linear" className="size-2.5" aria-hidden />
        </button>
      ) : null}
    </Badge>
  );
}

const EditLink = ({ children }: { children: string }) => (
  <Link
    href="/labels"
    prefetch={false}
    className="text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:ring-ring/50 touch:h-11 touch:gap-3 flex h-8 items-center gap-2 rounded-md px-2 text-sm focus-visible:ring-2 focus-visible:outline-none"
  >
    <Icon icon="solar:pen-linear" className="size-3.5" aria-hidden />
    {children}
  </Link>
);

/** The stage, to press: it opens the others. */
export function StagePicker({
  value,
  onChange,
  label,
  boxed,
  className,
}: {
  value: string | null;
  onChange: (id: string) => void;
  /** Whose it is, for whoever cannot see it. */
  label: string;
  /** In a form, where it is a field like the others. */
  boxed?: boolean;
  className?: string;
}) {
  const stages = useStages();
  const may = useMay();
  // In a form it is the form that knows; on its own it changes the contact.
  if (!boxed && !may("contacts", "edit"))
    return <StageBadge id={value} className="px-2" />;
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={label}
          className={cn(
            "group/stage focus-visible:ring-ring/50 flex max-w-full items-center gap-1.5 rounded-md px-2 transition-colors focus-visible:ring-2 focus-visible:outline-none",
            boxed
              ? "border-input hover:border-subtle-foreground/45 touch:h-11 h-9 w-full justify-between border px-3"
              : "hover:bg-accent data-[state=open]:bg-accent touch:h-10 h-7",
            className,
          )}
        >
          {value || !boxed ? (
            <StageBadge id={value} />
          ) : (
            <span className="text-subtle-foreground text-sm">
              {t("Pick one")}
            </span>
          )}
          <Icon
            icon="solar:alt-arrow-down-linear"
            className={cn(
              "text-subtle-foreground size-3 shrink-0",
              !boxed &&
                "hidden transition-opacity group-data-[state=open]/stage:opacity-100 md:block md:opacity-0 md:group-hover/stage:opacity-100",
            )}
            aria-hidden
          />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-48">
        {stages.map(({ id }) => (
          <DropdownMenuItem
            key={id}
            onSelect={() => id !== value && onChange(id)}
            className="justify-between"
          >
            <StageBadge id={id} />
            {id === value ? (
              <Icon
                icon="solar:check-linear"
                className="size-3.5"
                aria-label={t("Now")}
              />
            ) : null}
          </DropdownMenuItem>
        ))}
        {may("labels", "edit") ? (
          <>
            {stages.length > 0 ? <DropdownMenuSeparator /> : null}
            <DropdownMenuItem asChild className="p-0">
              <EditLink>{t("Edit stages")}</EditLink>
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The tags there are, and a button to add one: old ones to pick, new ones to type. */
export function TagPicker({
  value,
  onChange,
  max = 20,
  className,
}: {
  value: string[];
  onChange: (tags: string[]) => void;
  max?: number;
  className?: string;
}) {
  const tags = useTags();
  const may = useMay();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const typed = text.replaceAll(",", " ").replace(/\s+/g, " ").trim();
  const like = typed.toLowerCase();
  const found = tags.filter(({ name }) => name.toLowerCase().includes(like));
  const isNew =
    typed !== "" && !tags.some(({ name }) => name.toLowerCase() === like);

  const toggle = (name: string) => {
    onChange(
      value.includes(name)
        ? value.filter((tag) => tag !== name)
        : [...value, name].slice(0, max),
    );
    setText("");
  };
  const row =
    "hover:bg-accent focus-visible:ring-ring/50 touch:h-11 touch:gap-3 flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-sm focus-visible:ring-2 focus-visible:outline-none";

  if (!may("contacts", "edit"))
    return (
      <div
        className={cn("flex min-w-0 flex-wrap items-center gap-1", className)}
      >
        {value.map((name) => (
          <TagBadge key={name} name={name} />
        ))}
      </div>
    );
  return (
    <div className={cn("flex min-w-0 flex-wrap items-center gap-1", className)}>
      {value.map((name) => (
        <TagBadge key={name} name={name} onRemove={() => toggle(name)} />
      ))}
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label={t("Add a tag")}
            className="text-muted-foreground hover:bg-accent hover:text-foreground data-[state=open]:bg-accent focus-visible:ring-ring/50 touch:h-8 touch:min-w-8 touch:justify-center touch:rounded-lg touch:px-2.5 inline-flex h-5 items-center gap-1 rounded-[5px] border border-dashed px-1.5 text-xs transition-colors focus-visible:ring-2 focus-visible:outline-none"
          >
            <Icon icon="solar:add-linear" className="size-3" aria-hidden />
            {value.length > 0 ? null : t("Tag")}
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-56 p-1">
          <input
            value={text}
            maxLength={40}
            aria-label={t("Find or make a tag")}
            placeholder={t("Find or make one")}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== "Enter" && event.key !== ",") return;
              event.preventDefault();
              if (typed) toggle(isNew ? typed : (found[0]?.name ?? typed));
            }}
            className="placeholder:text-subtle-foreground touch:h-11 touch:text-base mb-1 h-8 w-full border-b bg-transparent px-2 text-sm outline-none"
          />
          <ul className="custom-scrollbar max-h-56 overflow-y-auto">
            {isNew ? (
              <li>
                <button
                  type="button"
                  className={row}
                  onClick={() => toggle(typed)}
                >
                  <Icon
                    icon="solar:add-linear"
                    className="text-subtle-foreground size-3.5"
                    aria-hidden
                  />
                  <span className="truncate">{typed}</span>
                </button>
              </li>
            ) : null}
            {found.map(({ name, colour }) => (
              <li key={name}>
                <button
                  type="button"
                  aria-pressed={value.includes(name)}
                  className={row}
                  onClick={() => toggle(name)}
                >
                  <Dot colour={colour} />
                  <span className="min-w-0 flex-1 truncate">{name}</span>
                  {value.includes(name) ? (
                    <Icon
                      icon="solar:check-linear"
                      className="size-3.5 shrink-0"
                      aria-hidden
                    />
                  ) : null}
                </button>
              </li>
            ))}
          </ul>
          {may("labels", "edit") ? (
            <div className="mt-1 border-t pt-1">
              <EditLink>{t("Edit tags")}</EditLink>
            </div>
          ) : null}
        </PopoverContent>
      </Popover>
    </div>
  );
}

/** Any number of a few, as pills. */
export function Pills<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { value: T; label: React.ReactNode }[];
  value: T[];
  onChange: (value: T[]) => void;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="touch:gap-2 flex flex-wrap gap-1.5"
    >
      {options.map((option) => {
        const isOn = value.includes(option.value);
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={isOn}
            onClick={() =>
              onChange(
                isOn
                  ? value.filter((one) => one !== option.value)
                  : [...value, option.value],
              )
            }
            className={cn(
              "focus-visible:ring-ring/50 touch:h-10 touch:px-3.5 flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-sm transition-colors focus-visible:ring-2 focus-visible:outline-none",
              isOn
                ? "border-foreground bg-accent font-medium"
                : "text-muted-foreground hover:text-foreground hover:bg-accent/60",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

/** Every stage as a pill, for a filter or a condition. */
export function StagePills({
  value,
  onChange,
}: {
  value: string[];
  onChange: (ids: string[]) => void;
}) {
  const stages = useStages();
  return (
    <Pills
      label={t("Stages")}
      value={value}
      onChange={onChange}
      options={stages.map(({ id, name, colour }) => ({
        value: id,
        label: (
          <>
            <Dot colour={colour} />
            {name}
          </>
        ),
      }))}
    />
  );
}

"use client";

import Link from "next/link";
import { forwardRef } from "react";
import { Icon } from "@/components/icon";
import { Dot } from "@/components/labels";
import { Button, type ButtonProps } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { t } from "@/i18n";
import { useStages, useTags } from "@/services/labels";
import { useMay } from "@/stores/auth";
import { cn } from "@/utils/classname";
import { nf } from "@/utils/format";

/** What can be done with the rows that are chosen: it floats over their list. */
export function SelectionBar({
  count,
  onClear,
  more,
  isBusy,
  children,
  className,
}: {
  count: number;
  onClear: () => void;
  /** Takes in more of them: all that are there, say. */
  more?: { label: string; onClick: () => void };
  isBusy?: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      role="toolbar"
      aria-label={t("With what is selected")}
      aria-busy={isBusy}
      className={cn(
        "bg-popover shadow-elevated animate-in fade-in slide-in-from-bottom-2 touch:h-13 flex h-11 items-center gap-0.5 rounded-xl px-1.5",
        className,
      )}
    >
      <Button
        variant="ghost"
        size="icon"
        className="text-muted-foreground touch:size-10 size-7"
        aria-label={t("Stop selecting")}
        title={t("Stop selecting")}
        onClick={onClear}
      >
        <Icon icon="solar:close-linear" className="size-3.5" aria-hidden />
      </Button>
      <span
        aria-live="polite"
        className="px-1 text-sm font-medium whitespace-nowrap tabular-nums"
      >
        {nf.format(count)}
        <span className="sr-only"> {t("selected")}</span>
      </span>
      {more ? (
        <Button
          variant="ghost"
          size="xs"
          className="text-muted-foreground touch:h-10"
          onClick={more.onClick}
        >
          {more.label}
        </Button>
      ) : null}
      <div
        className={cn(
          "ml-auto flex items-center gap-0.5",
          (isBusy || count === 0) && "pointer-events-none opacity-50",
        )}
      >
        {children}
      </div>
    </div>
  );
}

/** One of them, as an icon with its name under the pointer. */
export const BarButton = forwardRef<
  HTMLButtonElement,
  ButtonProps & { icon: string; label: string; isDanger?: boolean }
>(({ icon, label, isDanger, ...props }, ref) => (
  <Button
    ref={ref}
    variant="ghost"
    size="icon-sm"
    title={label}
    aria-label={label}
    className={cn(
      "touch:size-10",
      isDanger
        ? "text-destructive hover:text-destructive"
        : "text-muted-foreground",
    )}
    {...props}
  >
    <Icon icon={icon} className="size-4" aria-hidden />
  </Button>
));
BarButton.displayName = "BarButton";

export type TSort =
  { stageId: string } | { addTag: string } | { removeTag: string };

/** A stage for all of them, and tags to put on or take off. */
export function SortMenus({ onSort }: { onSort: (sort: TSort) => void }) {
  const may = useMay();
  const stages = useStages();
  const tags = useTags();
  const mayName = may("labels", "edit");
  const tagItems = (key: "addTag" | "removeTag") =>
    tags.map(({ name, colour }) => (
      <DropdownMenuItem
        key={name}
        onSelect={() =>
          onSort(key === "addTag" ? { addTag: name } : { removeTag: name })
        }
      >
        <Dot colour={colour} />
        <span className="truncate">{name}</span>
      </DropdownMenuItem>
    ));
  const edit = (label: string) =>
    mayName ? (
      <DropdownMenuItem asChild>
        <Link href="/labels" className="text-muted-foreground">
          <Icon icon="solar:pen-linear" className="size-4" aria-hidden />
          {label}
        </Link>
      </DropdownMenuItem>
    ) : null;
  return (
    <>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <BarButton icon="solar:flag-linear" label={t("Stage")} />
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          className="max-h-80 w-48 overflow-y-auto"
        >
          {stages.map(({ id, name, colour }) => (
            <DropdownMenuItem key={id} onSelect={() => onSort({ stageId: id })}>
              <Dot colour={colour} />
              <span className="truncate">{name}</span>
            </DropdownMenuItem>
          ))}
          {stages.length > 0 && mayName ? <DropdownMenuSeparator /> : null}
          {edit(t("Edit stages"))}
        </DropdownMenuContent>
      </DropdownMenu>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <BarButton icon="solar:tag-linear" label={t("Tags")} />
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          className="max-h-80 w-48 overflow-y-auto"
        >
          {tagItems("addTag")}
          {tags.length > 0 ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuSub>
                <DropdownMenuSubTrigger>{t("Take off")}</DropdownMenuSubTrigger>
                <DropdownMenuSubContent className="max-h-80 w-48 overflow-y-auto">
                  {tagItems("removeTag")}
                </DropdownMenuSubContent>
              </DropdownMenuSub>
            </>
          ) : null}
          {edit(t("Edit tags"))}
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}

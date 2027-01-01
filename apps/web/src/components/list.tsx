"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "@/components/icon";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { TableCell, TableRow } from "@/components/ui/table";
import { t } from "@/i18n";
import { useCanEdit } from "@/stores/auth";
import { cn } from "@/utils/classname";
import { nf } from "@/utils/format";

/**
 * A row that opens what it is about, by mouse or keyboard. What is inside
 * `RowActions` acts on its own.
 */
export function OpenRow({
  onOpen,
  label,
  className,
  ...props
}: Omit<React.ComponentProps<typeof TableRow>, "onClick" | "ref"> & {
  onOpen: (event: React.MouseEvent | React.KeyboardEvent) => void;
  label: string;
}) {
  return (
    <TableRow
      tabIndex={0}
      aria-label={label}
      onClick={onOpen}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        onOpen(event);
      }}
      className={cn(
        "focus-visible:bg-accent/60 cursor-pointer focus-visible:shadow-[inset_2px_0_0_var(--foreground)] focus-visible:outline-none",
        className,
      )}
      {...props}
    />
  );
}

/**
 * What can be done with one row, at its end. With a mouse it shows on the row
 * under it, so a page of rows is not a page of buttons.
 */
export function RowActions({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const canEdit = useCanEdit();
  if (!canEdit) return null;
  return (
    <div
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => event.stopPropagation()}
      className={cn(
        "flex items-center justify-end gap-0.5 transition-opacity duration-(--duration-fast)",
        "[@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-focus-within/row:opacity-100 [@media(hover:hover)]:group-hover/row:opacity-100 [@media(hover:hover)]:has-data-[state=open]:opacity-100",
        className,
      )}
    >
      {children}
    </div>
  );
}

/**
 * The "…" at the end of a row. A right click anywhere on the row (`group/row`) opens
 * the same menu under the pointer.
 */
export function RowMenu({
  label,
  children,
  className,
}: {
  label: string;
  children: React.ReactNode;
  className?: string;
}) {
  const canEdit = useCanEdit();
  const button = useRef<HTMLButtonElement>(null);
  const [at, setAt] = useState<TPlace | null>(null);
  useEffect(() => {
    const row = button.current?.closest<HTMLElement>(".group\\/row");
    if (!row) return;
    const open = (event: MouseEvent) => {
      // Shift is for the browser's own, and marked text is to be copied.
      if (event.shiftKey || window.getSelection()?.toString()) return;
      event.preventDefault();
      setAt({
        x: event.clientX,
        y: event.clientY,
        link: row.querySelector<HTMLAnchorElement>("a[href]")?.href,
      });
    };
    row.addEventListener("contextmenu", open);
    return () => row.removeEventListener("contextmenu", open);
  }, [canEdit]);
  if (!canEdit) return null;
  const content = (
    <DropdownMenuContent
      align={at ? "start" : "end"}
      className={cn("min-w-40", className)}
      onClick={(event) => event.stopPropagation()}
    >
      {at?.link ? (
        <>
          <DropdownMenuItem asChild>
            <a href={at.link} target="_blank" rel="noreferrer">
              <Icon
                icon="solar:arrow-right-up-linear"
                className="size-4"
                aria-hidden
              />
              {t("Open in a new tab")}
            </a>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
        </>
      ) : null}
      {children}
    </DropdownMenuContent>
  );
  return (
    <>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button
            ref={button}
            variant="ghost"
            size="icon-xs"
            aria-label={label}
            className="text-muted-foreground"
          >
            <Icon icon="solar:menu-dots-bold" className="size-4" aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        {at ? null : content}
      </DropdownMenu>
      {at ? (
        <DropdownMenu
          // Another place is another menu, even while one is open.
          key={`${at.x}-${at.y}`}
          modal={false}
          open
          onOpenChange={(open) => !open && setAt(null)}
        >
          {createPortal(
            <DropdownMenuTrigger asChild>
              <span
                aria-hidden
                className="pointer-events-none fixed size-0"
                style={{ left: at.x, top: at.y }}
              />
            </DropdownMenuTrigger>,
            document.body,
          )}
          {content}
        </DropdownMenu>
      ) : null}
    </>
  );
}

/** Where the pointer was, and the page the row leads to. */
type TPlace = { x: number; y: number; link?: string };

/** Rows on their way: the same height as the ones that come. */
export function SkeletonRows({
  rows = 8,
  widths,
  tall,
}: {
  rows?: number;
  /** One per column: the width of its bar, or "" for an empty cell. */
  widths: readonly string[];
  /** Two lines in the first column. */
  tall?: boolean;
}) {
  return Array.from({ length: rows }).map((_, row) => (
    <TableRow
      key={row}
      className="hover:bg-transparent"
      style={{ opacity: Math.max(0.15, 1 - row / rows) }}
    >
      {widths.map((width, column) => (
        <TableCell key={column} className={cn(column > 1 && "max-md:hidden")}>
          {width ? (
            <div className="flex flex-col gap-1.5 py-0.5">
              <Skeleton className={cn("h-3.5", width)} />
              {tall && column === 0 ? (
                <Skeleton className="h-3 w-64 max-w-full" />
              ) : null}
            </div>
          ) : null}
        </TableCell>
      ))}
    </TableRow>
  ));
}

/** Under a list with more than one page. */
export function Pager({
  page,
  pages,
  total,
  noun,
  disabled,
  onPage,
  children,
}: {
  page: number;
  pages: number;
  total: number;
  /** In the plural. */
  noun: string;
  disabled?: boolean;
  onPage: (page: number) => void;
  children?: React.ReactNode;
}) {
  if (pages <= 1 && !children) return null;
  return (
    <div className="text-muted-foreground flex items-center justify-between gap-3 px-(--gutter) py-2.5 text-xs">
      <span className="tabular-nums">
        {nf.format(total)} {noun}
      </span>
      <div className="flex items-center gap-1">
        {children}
        {pages > 1 ? (
          <>
            <span className="mr-1 tabular-nums">
              {nf.format(page)} / {nf.format(pages)}
            </span>
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={t("Previous page")}
              disabled={page <= 1 || disabled}
              onClick={() => onPage(page - 1)}
            >
              <Icon
                icon="solar:alt-arrow-left-linear"
                className="size-4"
                aria-hidden
              />
            </Button>
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={t("Next page")}
              disabled={page >= pages || disabled}
              onClick={() => onPage(page + 1)}
            >
              <Icon
                icon="solar:alt-arrow-right-linear"
                className="size-4"
                aria-hidden
              />
            </Button>
          </>
        ) : null}
      </div>
    </div>
  );
}

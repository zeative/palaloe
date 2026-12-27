"use client";

import { Icon } from "@/components/icon";
import Link from "next/link";
import * as React from "react";

import { Button } from "@/components/ui/button";
import { useCanEdit } from "@/stores/auth";
import { cn } from "@/utils/classname";

export type TEmptyStateAction =
  | { label: string; href: string; onClick?: never }
  | { label: string; onClick: () => void; href?: never };

type EmptyStateProps = {
  icon?: React.ReactNode;
  title: string;
  description?: React.ReactNode;
  /** The one thing to do next. */
  action?: TEmptyStateAction;
  /** Beside it, for a choice that is as good. */
  secondary?: React.ReactNode;
  /** Under it, such as examples to start from. */
  children?: React.ReactNode;
  className?: string;
};

/**
 * Where there is nothing yet: what goes here, why it is empty, and the one
 * thing to do about it. See "Empty states" in DESIGN.md.
 */
function EmptyState({
  icon,
  title,
  description,
  action,
  secondary,
  children,
  className,
}: EmptyStateProps) {
  // Nothing to begin where someone may only look.
  const canEdit = useCanEdit();
  return (
    <div
      className={cn(
        "flex flex-1 flex-col items-center justify-center px-6 py-12 text-center",
        className,
      )}
    >
      <EmptyMark>
        {icon ?? <Icon icon="solar:inbox-bold-duotone" aria-hidden />}
      </EmptyMark>
      <h3 className="mt-2 text-sm font-semibold">{title}</h3>
      {description ? (
        <p className="text-muted-foreground mt-0.5 max-w-xs text-sm text-balance">
          {description}
        </p>
      ) : null}
      {(action || secondary) && canEdit ? (
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          {action?.href ? (
            <Button asChild size="sm">
              <Link href={action.href}>{action.label}</Link>
            </Button>
          ) : action ? (
            <Button size="sm" onClick={action.onClick}>
              {action.label}
            </Button>
          ) : null}
          {secondary}
        </div>
      ) : null}
      {canEdit ? children : null}
    </div>
  );
}

/** What goes here, on a drafting sheet: the place is there, nothing is yet. */
function EmptyMark({ children }: { children: React.ReactNode }) {
  return (
    <div
      aria-hidden
      className="text-muted-foreground relative grid h-24 w-56 place-items-center [&_svg]:size-10!"
    >
      <span className="texture-dots absolute inset-0 [mask-image:radial-gradient(closest-side,transparent_28%,black_44%,transparent)]" />
      {children}
    </div>
  );
}

/** Examples to start from: the hard part of a first entry is what to write. */
function Starters<T extends { label: string }>({
  title,
  items,
  onPick,
}: {
  title: string;
  items: readonly T[];
  onPick: (item: T) => void;
}) {
  return (
    <div className="mt-8 flex max-w-xl flex-col items-center gap-2.5 px-4">
      <p className="text-subtle-foreground text-xs">{title}</p>
      <ul className="flex flex-wrap justify-center gap-1.5">
        {items.map((item) => (
          <li key={item.label}>
            <Button
              variant="outline"
              size="sm"
              className="h-auto min-h-7 rounded-full px-3 py-1 text-xs whitespace-normal"
              onClick={() => onPick(item)}
            >
              {item.label}
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}

export { EmptyMark, EmptyState, Starters };

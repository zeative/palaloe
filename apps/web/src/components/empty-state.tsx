"use client";

import { InboxIcon } from "lucide-react";
import Link from "next/link";
import * as React from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/utils/classname";

export type TEmptyStateAction =
  | { label: string; href: string; onClick?: never }
  | { label: string; onClick: () => void; href?: never };

type EmptyStateProps = {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: TEmptyStateAction;
  className?: string;
};

function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center gap-3 py-12 text-center",
        className,
      )}
    >
      <div className="text-muted-foreground">
        {icon ?? <InboxIcon className="size-10" aria-hidden="true" />}
      </div>
      <h3
        className="font-semibold"
        style={{
          fontSize: "var(--text-h3)",
          lineHeight: "var(--text-h3--line-height)",
        }}
      >
        {title}
      </h3>
      {description ? (
        <p
          className="text-muted-foreground max-w-md"
          style={{
            fontSize: "var(--text-body)",
            lineHeight: "var(--text-body--line-height)",
          }}
        >
          {description}
        </p>
      ) : null}
      {action ? (
        <div className="mt-1">
          {"href" in action && action.href ? (
            <Button asChild size="sm">
              <Link href={action.href}>{action.label}</Link>
            </Button>
          ) : (
            <Button size="sm" onClick={action.onClick}>
              {action.label}
            </Button>
          )}
        </div>
      ) : null}
    </div>
  );
}

export { EmptyState };

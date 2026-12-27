import type * as React from "react";
import { cn } from "@/utils/classname";

type SectionCardProps = {
  title: string;
  description?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
};

// Same header, padding and height behaviour for every block, so side-by-side cards line up.
export function SectionCard({
  title,
  description,
  action,
  children,
  className,
  bodyClassName,
}: SectionCardProps) {
  return (
    <section
      className={cn(
        "bg-card flex h-full min-w-0 flex-col rounded-xl border",
        className,
      )}
    >
      <header className="flex items-start justify-between gap-3 border-b px-4 py-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h2 className="text-sm font-semibold">{title}</h2>
          {description ? (
            <p className="text-muted-foreground text-xs">{description}</p>
          ) : null}
        </div>
        {action ? <div className="shrink-0">{action}</div> : null}
      </header>
      <div className={cn("flex min-h-0 flex-1 flex-col p-4", bodyClassName)}>
        {children}
      </div>
    </section>
  );
}

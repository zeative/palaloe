import type * as React from "react";

import { cn } from "@/utils/classname";

type PageHeaderProps = {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  breadcrumbs?: React.ReactNode;
  className?: string;
};

function PageHeader({
  title,
  description,
  actions,
  breadcrumbs,
  className,
}: PageHeaderProps) {
  return (
    <header
      className={cn(
        "flex flex-col gap-3 pb-6 md:flex-row md:items-end md:justify-between md:gap-6",
        className,
      )}
    >
      <div className="flex flex-col gap-2">
        {breadcrumbs ? <div>{breadcrumbs}</div> : null}
        <h1 className="font-display text-h1 font-bold">{title}</h1>
        {description ? (
          <p
            className="text-muted-foreground max-w-2xl"
            style={{
              fontSize: "var(--text-body)",
              lineHeight: "var(--text-body--line-height)",
            }}
          >
            {description}
          </p>
        ) : null}
      </div>
      {actions ? (
        <div className="flex items-center gap-2">{actions}</div>
      ) : null}
    </header>
  );
}

export { PageHeader };

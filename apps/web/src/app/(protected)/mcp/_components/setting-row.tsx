import type * as React from "react";
import { Icon } from "@/components/icon";
import { cn } from "@/utils/classname";

type SettingRowProps = {
  label: React.ReactNode;
  description?: React.ReactNode;
  htmlFor?: string;
  children: React.ReactNode;
  className?: string;
};

// One settings line: what it is on the left, the control on the right. Stacks on narrow screens.
export function SettingRow({
  label,
  description,
  htmlFor,
  children,
  className,
}: SettingRowProps) {
  return (
    <div
      className={cn(
        "flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between sm:gap-6",
        className,
      )}
    >
      <div className="flex min-w-0 flex-col gap-0.5">
        {htmlFor ? (
          <label htmlFor={htmlFor} className="text-sm font-medium">
            {label}
          </label>
        ) : (
          <span className="text-sm font-medium">{label}</span>
        )}
        {description ? (
          <p className="text-muted-foreground text-xs">{description}</p>
        ) : null}
      </div>
      <div className="flex shrink-0 items-center gap-2 sm:justify-end">
        {children}
      </div>
    </div>
  );
}

export function SettingList({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col divide-y", className)}>{children}</div>
  );
}

export function SettingsGroupHeading({
  title,
  description,
  aside,
}: {
  title: string;
  description: string;
  aside?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-2">
      <div className="flex flex-col gap-0.5">
        <h2 className="text-base font-semibold tracking-tight">{title}</h2>
        <p className="text-muted-foreground text-sm">{description}</p>
      </div>
      {aside}
    </div>
  );
}

export function UpdatingMarker() {
  return (
    <span
      className="text-muted-foreground inline-flex items-center gap-1.5 text-xs"
      role="status"
    >
      <Icon
        icon="solar:loader-linear"
        className="size-3.5 animate-spin"
        aria-hidden
      />
      Updating…
    </span>
  );
}

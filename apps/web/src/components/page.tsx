"use client";

import { Icon } from "@/components/icon";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type * as React from "react";
import { findNav, hasPanel } from "@/app/(protected)/_constants/nav";
import { Button } from "@/components/ui/button";
import { useSidebar } from "@/components/ui/sidebar";
import { Spinner } from "@/components/ui/spinner";
import { APP_NAME } from "@/constants/brand";
import { cn } from "@/utils/classname";
import { nf } from "@/utils/format";

type PageProps = {
  /** Left out, it is the page's name in the navigation. */
  title?: React.ReactNode;
  /** How many of them there are, beside the title. */
  count?: number;
  /** The list this page belongs to, on a page about one thing. */
  back?: {
    href: string;
    label: string;
    /** To ask first, when there is something to lose. */
    onClick?: (event: React.MouseEvent) => void;
  };
  /** After the title, such as where the thing stands. */
  meta?: React.ReactNode;
  /** The main one last. */
  actions?: React.ReactNode;
  /** Something is being fetched again behind what is showing. */
  busy?: boolean;
  /** What narrows the page: search, filters, a period. */
  toolbar?: React.ReactNode;
  /** A pane down the right side; under the content on a narrow window. */
  aside?: React.ReactNode;
  asideClassName?: string;
  /** A form or settings: one column in the middle, no wider than it reads. */
  narrow?: boolean;
  children: React.ReactNode;
  className?: string;
};

/** Opens the side panel where it is closed: from the bar it would cover. */
function PanelButton() {
  const pathname = usePathname();
  const { open, toggleSidebar } = useSidebar();
  return (
    <Button
      variant="ghost"
      size="icon-xs"
      aria-label="Open the side panel"
      onClick={toggleSidebar}
      className={cn(
        "text-muted-foreground -ml-1.5",
        (open || !hasPanel(pathname)) && "md:hidden",
      )}
    >
      <Icon icon="solar:panel-left-linear" className="size-4" aria-hidden />
    </Button>
  );
}

/**
 * Every page outside the inbox: one bar with its name and what you can do,
 * then the thing itself, in the shape that is its own. The name is said once,
 * here.
 */
export function Page({
  title,
  count,
  back,
  meta,
  actions,
  busy,
  toolbar,
  aside,
  asideClassName,
  narrow,
  children,
  className,
}: PageProps) {
  const pathname = usePathname();
  const name = title ?? findNav(pathname)?.item.title ?? APP_NAME;

  return (
    <>
      {/* One line: what it is, what narrows it, what can be done. The hairline
          under it only comes once something has gone behind it. */}
      <header className="page-bar bg-background/90 sticky top-0 z-30 shrink-0 border-b backdrop-blur-md">
        <div className="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-1 px-(--gutter) py-2.5">
          <PanelButton />
          <div className="flex min-w-0 flex-1 items-center gap-2 max-sm:min-w-32">
            {back ? (
              <>
                <Link
                  href={back.href}
                  onClick={back.onClick}
                  className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 shrink-0 rounded text-sm transition-colors focus-visible:ring-2 focus-visible:outline-none"
                >
                  {back.label}
                </Link>
                <span className="text-subtle-foreground/60" aria-hidden>
                  /
                </span>
              </>
            ) : null}
            <h1
              className={cn(
                "font-display truncate font-bold",
                back
                  ? "text-[0.9375rem] leading-6 tracking-[-0.012em]"
                  : "text-[1.1875rem] leading-7 tracking-[-0.02em]",
              )}
            >
              {name}
            </h1>
            {count ? (
              <span className="text-subtle-foreground text-sm tabular-nums">
                {nf.format(count)}
              </span>
            ) : null}
            {meta}
            {busy ? (
              // Only once it takes a while: most answers are quicker.
              <Spinner className="animate-in fade-in text-subtle-foreground fill-mode-backwards size-3.5 delay-500" />
            ) : null}
          </div>
          {toolbar ? (
            <div className="custom-scrollbar flex items-center gap-1 overflow-x-auto max-lg:order-last max-lg:-mx-1 max-lg:basis-full max-lg:px-1">
              {toolbar}
            </div>
          ) : null}
          {actions ? (
            <div className="flex shrink-0 items-center gap-1.5">{actions}</div>
          ) : null}
        </div>
      </header>
      {aside ? (
        <div className="grid flex-1 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <div className={cn("flex min-w-0 flex-col", className)}>
            {children}
          </div>
          <aside
            className={cn("min-w-0 border-t lg:border-t-0", asideClassName)}
          >
            {aside}
          </aside>
        </div>
      ) : (
        <div
          className={cn(
            "flex min-w-0 flex-1 flex-col",
            // A notice keeps to the column, so it gets corners.
            narrow &&
              "mx-auto w-full max-w-[47rem] pt-2 pb-14 [&_[data-notice]]:mx-2 [&_[data-notice]]:mt-1 [&_[data-notice]]:rounded-xl [&_[data-notice]]:border-b-0 [&_[data-notice]]:px-4",
            className,
          )}
        >
          {children}
        </div>
      )}
    </>
  );
}

/**
 * One part of a page that is read or filled in: what it is on the left, the
 * thing itself on the right, a line between it and the next.
 */
export function Section({
  title,
  description,
  action,
  children,
  className,
  bodyClassName,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section
      className={cn(
        "@container border-b px-(--gutter) py-5 not-has-[~section]:border-b-0 md:py-6",
        className,
      )}
    >
      <div className="grid gap-x-10 gap-y-4 @3xl:grid-cols-[11rem_minmax(0,1fr)]">
        <header className="flex items-start justify-between gap-4 @3xl:flex-col @3xl:justify-start">
          <div className="flex min-w-0 flex-col gap-1">
            <h2 className="text-sm font-semibold">{title}</h2>
            {description ? (
              <p className="text-muted-foreground text-xs text-pretty">
                {description}
              </p>
            ) : null}
          </div>
          {action}
        </header>
        <div className={cn("flex min-w-0 flex-col", bodyClassName)}>
          {children}
        </div>
      </div>
    </section>
  );
}

const NOTICE = {
  neutral: {
    icon: "solar:info-circle-bold-duotone",
    box: "bg-muted/60",
    mark: "text-muted-foreground",
  },
  brand: {
    icon: "solar:sparkles-bold-duotone",
    box: "bg-brand-soft",
    mark: "text-brand-text",
  },
  danger: {
    icon: "solar:danger-circle-bold-duotone",
    box: "bg-destructive-soft",
    mark: "text-destructive",
  },
} as const;

/** A line across the page about the whole of it. */
export function Notice({
  tone = "neutral",
  icon,
  action,
  children,
  role,
  className,
}: {
  tone?: keyof typeof NOTICE;
  icon?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  role?: "alert" | "status";
  className?: string;
}) {
  const look = NOTICE[tone];
  return (
    <div
      role={role}
      data-notice=""
      className={cn(
        "flex shrink-0 flex-wrap items-center gap-x-2.5 gap-y-2 border-b px-(--gutter) py-2 text-sm",
        look.box,
        className,
      )}
    >
      <Icon
        icon={icon ?? look.icon}
        className={cn("size-[1.125rem] shrink-0", look.mark)}
        aria-hidden
      />
      <div className="min-w-0 flex-1 basis-56">{children}</div>
      {action}
    </div>
  );
}

/** The last load worked and this one did not: say so, keep the rest. */
export function RefreshFailed({
  what,
  onRetry,
  retrying,
}: {
  what: string;
  onRetry: () => void;
  retrying: boolean;
}) {
  return (
    <Notice
      tone="danger"
      role="alert"
      action={
        <Button
          variant="outline"
          size="xs"
          onClick={onRetry}
          disabled={retrying}
        >
          {retrying ? "Retrying…" : "Retry"}
        </Button>
      }
    >
      Couldn&apos;t refresh {what}. These are the last ones loaded.
    </Notice>
  );
}

"use client";

import { useState } from "react";
import { Page } from "@/components/page";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { t } from "@/i18n";
import { cn } from "@/utils/classname";

/**
 * A page about someone or something: what happened in the middle, what is known down
 * the side. A narrow window has room for one of the two at a time.
 */
export function RecordColumns({
  head,
  facts,
  children,
}: {
  /** Its name, and what stands right under it. */
  head: React.ReactNode;
  facts: React.ReactNode;
  /** What happened. */
  children: React.ReactNode;
}) {
  const [shown, setShown] = useState<"activity" | "details">("activity");
  return (
    <div className="grid flex-1 lg:grid-cols-[minmax(0,1fr)_21rem]">
      <div className="flex min-w-0 flex-col">
        <div className="mx-auto flex w-full max-w-[44rem] flex-col gap-6 px-(--gutter) pt-5 pb-20 sm:px-8 lg:pt-8">
          {head}
          <Segmented
            wide
            label={t("What to show")}
            value={shown}
            onChange={setShown}
            className="lg:hidden"
            options={[
              { value: "activity", label: t("Activity") },
              { value: "details", label: t("Details") },
            ]}
          />
          <div className={cn(shown === "details" && "max-lg:hidden")}>
            {children}
          </div>
          {/* The same facts, where they have no column of their own. */}
          {shown === "details" ? (
            <div className="-mx-4 lg:hidden">{facts}</div>
          ) : null}
        </div>
      </div>
      <aside
        aria-label={t("Details")}
        className="min-w-0 max-lg:hidden lg:pt-3 lg:pr-2"
      >
        {facts}
      </aside>
    </div>
  );
}

/** Some of the facts, under a small name. */
export function Part({
  title,
  count,
  action,
  children,
}: {
  title?: string;
  count?: number;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="mx-4 flex flex-col gap-2 border-t pt-4 pb-5 first:border-t-0">
      {title ? (
        <div className="flex h-6 items-center justify-between gap-3">
          <h2 className="text-sm font-semibold">
            {title}
            {count ? (
              <span className="text-subtle-foreground ml-1.5 font-normal tabular-nums">
                {count}
              </span>
            ) : null}
          </h2>
          {action}
        </div>
      ) : null}
      {children}
    </section>
  );
}

export function RecordSkeleton({
  back,
  title,
}: {
  back: { href: string; label: string };
  title: string;
}) {
  return (
    <Page back={back} title={title}>
      <RecordColumns
        head={
          <div className="flex items-center gap-4" aria-busy="true">
            <Skeleton className="size-14 rounded-full" />
            <div className="flex flex-col gap-2">
              <Skeleton className="h-6 w-48" />
              <Skeleton className="h-3.5 w-32" />
            </div>
          </div>
        }
        facts={
          <Part>
            {["w-40", "w-32", "w-44", "w-36", "w-28"].map((width) => (
              <Skeleton key={width} className={cn("h-5", width)} />
            ))}
          </Part>
        }
      >
        <Skeleton className="h-24 w-full rounded-xl" />
      </RecordColumns>
    </Page>
  );
}

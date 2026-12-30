"use client";

import type { TActivity, TActivityGroup } from "@palaloe/contracts";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { EmptyState } from "@/components/empty-state";
import { ErrorState } from "@/components/error-state";
import { FilterMenu, FilterTabs, Filters } from "@/components/filters";
import { Icon } from "@/components/icon";
import { ContactAvatar } from "@/components/inbox/contact-avatar";
import { Page } from "@/components/page";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { STANDS_OUT, saysOf } from "@/constants/activity";
import { inWords, t } from "@/i18n";
import { TEAM_KEY, listTeam } from "@/services/account";
import { useActivity } from "@/services/activity";
import { useSite } from "@/stores/site";
import { cn } from "@/utils/classname";
import { formatClock, formatDate, formatExact } from "@/utils/format";

const GROUPS = inWords(
  (): { value: TActivityGroup | "all"; label: string }[] => [
    { value: "all", label: t("All") },
    { value: "access", label: t("Sign-in") },
    { value: "team", label: t("Team") },
    { value: "customers", label: t("Customers") },
    { value: "app", label: t("Settings") },
  ],
);

/** "Today", "Yesterday", "24 Dec" */
function dayOf(at: string) {
  const day = formatDate(at);
  const now = Date.now();
  if (day === formatDate(new Date(now).toISOString())) return t("Today");
  if (day === formatDate(new Date(now - 86_400_000).toISOString()))
    return t("Yesterday");
  return day;
}

/** Who did what, to look back at when something is not as it was. */
export function ActivityView() {
  const [group, setGroup] = useState<TActivityGroup | "all">("all");
  const [who, setWho] = useState("");
  const { data: team = [] } = useQuery({
    queryKey: TEAM_KEY,
    queryFn: listTeam,
  });
  const { data, isError, refetch, hasNextPage, fetchNextPage, ...query } =
    useActivity({ group: group === "all" ? "" : group, who });

  const days = new Map<string, TActivity[]>();
  for (const one of data?.pages.flatMap(({ entries }) => entries) ?? []) {
    const day = dayOf(one.at);
    days.set(day, [...(days.get(day) ?? []), one]);
  }

  return (
    <Page
      toolbar={
        <Filters>
          <FilterTabs
            label={t("What it is about")}
            options={GROUPS()}
            value={group}
            onChange={setGroup}
          />
          <FilterMenu
            label={t("Anyone")}
            options={team.map(({ id, fullName }) => ({
              value: id,
              label: fullName,
            }))}
            value={who}
            onChange={setWho}
          />
        </Filters>
      }
    >
      {isError && !data ? (
        <ErrorState
          title={t("Couldn't load the activity")}
          onRetry={() => void refetch()}
        />
      ) : data && days.size === 0 ? (
        <EmptyState
          icon={<Icon icon="solar:history-linear" aria-hidden />}
          title={t("Nothing here yet")}
        />
      ) : (
        <div
          className="mx-auto w-full max-w-[47rem] px-(--gutter) pt-3 pb-12"
          aria-busy={!data}
        >
          {!data
            ? [0, 1, 2, 3, 4].map((i) => (
                <div key={i} className="flex items-center gap-3 py-2.5">
                  <Skeleton className="size-7 rounded-full" />
                  <Skeleton className="h-4 w-64 max-w-full" />
                </div>
              ))
            : [...days].map(([day, entries]) => (
                <section key={day} aria-label={day} className="not-first:mt-6">
                  <h2 className="text-muted-foreground mb-1 text-xs font-medium">
                    {day}
                  </h2>
                  <ol>
                    {entries.map((entry) => (
                      <Entry key={entry.id} entry={entry} />
                    ))}
                  </ol>
                </section>
              ))}
          {hasNextPage ? (
            <Button
              variant="outline"
              size="sm"
              className="mt-6"
              isLoading={query.isFetchingNextPage}
              onClick={() => void fetchNextPage()}
            >
              {t("Show more")}
            </Button>
          ) : null}
        </div>
      )}
    </Page>
  );
}

function Entry({ entry }: { entry: TActivity }) {
  const { text, more } = saysOf(entry);
  const { name: app } = useSite();
  const name = entry.who?.name ?? app;
  const from = [entry.device, entry.address].filter(Boolean).join(" · ");
  return (
    <li className="flex gap-3 border-b py-2.5 last:border-b-0">
      <ContactAvatar name={name} size={28} />
      <div className="flex min-w-0 flex-1 flex-col">
        <p className="text-sm">
          <span className="font-semibold">{name}</span>{" "}
          <span className={cn(STANDS_OUT.has(entry.kind) && "text-warning")}>
            {text}
          </span>
          {more ? (
            <span className="text-muted-foreground"> · {more}</span>
          ) : null}
        </p>
        {from ? (
          <p className="text-subtle-foreground truncate text-xs">{from}</p>
        ) : null}
      </div>
      <time
        dateTime={entry.at}
        title={formatExact(entry.at)}
        className="text-subtle-foreground shrink-0 text-xs leading-5 tabular-nums"
      >
        {formatClock(entry.at)}
      </time>
    </li>
  );
}

"use client";

import type { TCrmAnalyticsRange, TCrmOverview } from "@palaloe/contracts";
import Link from "next/link";
import { useState } from "react";
import { RollingNumber } from "@/components/analytics/rolling-number";
import { EmptyState } from "@/components/empty-state";
import { ErrorState } from "@/components/error-state";
import { GithubStar } from "@/components/github-star";
import { Icon } from "@/components/icon";
import { ChatAvatar } from "@/components/inbox/chat-avatar";
import { Dot } from "@/components/labels";
import { AddChannelButton } from "@/components/onboarding/add-channel";
import { OpenSampleShop } from "@/components/onboarding/sample-shop";
import { Page, RefreshFailed } from "@/components/page";
import { StatusGlyph } from "@/components/status";
import { Time } from "@/components/time";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { PLATFORM_META, type TPlatform } from "@/constants/platforms";
import { inWords, said, t, tn } from "@/i18n";
import { useOnboarding } from "@/services/onboarding";
import { useMay } from "@/stores/auth";
import { cn } from "@/utils/classname";
import { FILL } from "@/utils/colours";
import { money, nf } from "@/utils/format";
import { useDashboardOverview } from "../_api";
import { BusyHours } from "./busy-hours";
import { WHO, Wave } from "./wave";

const RANGES = inWords((): { value: TCrmAnalyticsRange; label: string }[] => [
  { value: "today", label: t("Today") },
  { value: "7", label: t("7 days") },
  { value: "30", label: t("30 days") },
  { value: "90", label: t("90 days") },
]);

/** Before the first chat every number is a zero, and says nothing. */
function NothingToCount() {
  const { data } = useOnboarding();
  const connected = data?.steps.channel;
  return (
    <EmptyState
      icon={<Icon icon="solar:chart-2-bold-duotone" aria-hidden />}
      title={t("Your numbers start with the first chat")}
      action={
        connected ? { label: t("Open the inbox"), href: "/inbox" } : undefined
      }
      secondary={
        <>
          {connected ? null : <AddChannelButton />}
          {data?.sample.available ? <OpenSampleShop /> : null}
        </>
      }
    />
  );
}

/** Against as long a time before it; left out while that says little. */
function Change({ now, before }: { now: number; before: number }) {
  if (before < 5) return null;
  const change = Math.round(((now - before) / before) * 100);
  if (change === 0 || Math.abs(change) > 999) return null;
  return (
    <span
      title={t("{n} in the same time before", { n: before })}
      className="text-muted-foreground flex items-center gap-0.5 text-sm font-medium tabular-nums"
    >
      <Icon
        icon={change > 0 ? "solar:arrow-up-linear" : "solar:arrow-down-linear"}
        className="size-3.5"
        aria-label={change > 0 ? t("Up") : t("Down")}
      />
      {Math.abs(change)}%
    </span>
  );
}

function Headline({ data }: { data: TCrmOverview }) {
  const { kpis, range } = data;
  const by = {
    incoming: { value: kpis.incomingMessages, share: null },
    ai: { value: kpis.aiReplies, share: kpis.aiReplyShare },
    agent: { value: kpis.agentReplies, share: kpis.agentReplyShare },
  };
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-12 gap-y-6">
      <div>
        <div className="flex items-baseline gap-3">
          <RollingNumber
            value={kpis.incomingMessages}
            resetKey={range}
            className="font-display text-[3.75rem] leading-[3.5rem] font-bold tracking-[-0.045em] max-sm:text-5xl max-sm:leading-12"
          />
          <Change now={kpis.incomingMessages} before={kpis.incomingBefore} />
        </div>
        <p className="text-muted-foreground mt-1.5 text-sm">
          {tn(
            kpis.activeConversations,
            "messages from {n} person",
            "messages from {n} people",
          )}
        </p>
      </div>
      {/* The numbers are the legend of the drawing under them. */}
      <dl className="flex gap-x-10 max-sm:gap-x-7">
        {WHO().map(({ key, name, color }) => (
          <div key={key}>
            <dt className="text-muted-foreground flex items-center gap-1.5 text-xs">
              <span
                aria-hidden
                className="size-2 rounded-[3px]"
                style={{ backgroundColor: color }}
              />
              {name}
            </dt>
            <dd className="mt-0.5 flex items-baseline gap-1.5">
              <RollingNumber
                value={by[key].value}
                resetKey={range}
                className="font-display text-2xl leading-8 font-bold tracking-[-0.03em]"
              />
              {by[key].share === null ? null : (
                <span className="text-subtle-foreground text-sm tabular-nums">
                  {by[key].share}%
                </span>
              )}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** What was sold, and what may be: the open ones side by side, by their stage. */
function Deals({ deals }: { deals: NonNullable<TCrmOverview["deals"]> }) {
  const { won, wonBefore, lost, currency } = deals;
  const stages = deals.stages.filter(({ count }) => count > 0);
  const open = stages.reduce(
    (sum, stage) => ({
      count: sum.count + stage.count,
      amount: sum.amount + stage.amount,
    }),
    { count: 0, amount: 0 },
  );
  const number =
    "font-display text-2xl leading-8 font-bold tracking-[-0.03em] tabular-nums";
  return (
    <section
      aria-label={t("Deals")}
      className="mt-8 grid gap-x-14 gap-y-6 border-t pt-6 md:grid-cols-[auto_auto_minmax(0,1fr)]"
    >
      <div>
        <h2 className="text-muted-foreground text-xs">{t("Won")}</h2>
        <p className="mt-0.5 flex items-baseline gap-2">
          <span className={number}>{money(won.amount, currency)}</span>
          <Change now={won.amount} before={wonBefore} />
        </p>
        <p className="text-muted-foreground text-xs">
          {tn(won.count, "{n} deal", "{n} deals")}
          {lost > 0 ? `, ${t("{n} lost", { n: lost })}` : null}
        </p>
      </div>
      <div>
        <h2 className="text-muted-foreground text-xs">
          {t("Open|a deal, not won or lost yet")}
        </h2>
        <p className={cn("mt-0.5", number)}>{money(open.amount, currency)}</p>
        <p className="text-muted-foreground text-xs">
          {tn(open.count, "{n} deal", "{n} deals")}
        </p>
      </div>
      {open.count > 0 ? (
        <Link
          href="/deals"
          aria-label={t("To the deals")}
          className="focus-visible:ring-ring/50 flex min-w-0 flex-col justify-end gap-3 rounded-lg focus-visible:ring-2 focus-visible:outline-none"
        >
          <span className="flex h-2.5 gap-0.5" aria-hidden>
            {stages.map(({ id, colour, count, amount }) => (
              <span
                key={id}
                className={cn(
                  "min-w-1.5 rounded-[3px] first:rounded-l-full last:rounded-r-full",
                  FILL[colour],
                )}
                // Without a single amount, by how many there are.
                style={{ flexGrow: open.amount > 0 ? amount : count }}
              />
            ))}
          </span>
          <ul className="flex flex-wrap gap-x-5 gap-y-1">
            {stages.map(({ id, name, colour, count }) => (
              <li key={id} className="flex items-center gap-1.5 text-xs">
                <Dot colour={colour} />
                {name}
                <span className="text-subtle-foreground tabular-nums">
                  {nf.format(count)}
                </span>
              </li>
            ))}
          </ul>
        </Link>
      ) : null}
    </section>
  );
}

function Waiting({ data }: { data: TCrmOverview }) {
  const { escalations, kpis } = data;
  const more = kpis.openEscalations - escalations.length;
  return (
    <section className="flex min-w-0 flex-col">
      <header className="flex h-8 items-center justify-between">
        <h2 className="text-sm font-semibold">{t("Waiting for you")}</h2>
        {more > 0 ? (
          <Link
            href="/inbox?queue=unassigned"
            className="text-muted-foreground hover:text-foreground text-xs"
          >
            {t("{n} more", { n: more })}
          </Link>
        ) : null}
      </header>
      {escalations.length === 0 ? (
        <p className="text-muted-foreground flex h-11 items-center gap-2 text-sm">
          <StatusGlyph shape="done" />
          {t("All caught up")}
        </p>
      ) : (
        <ul className="-mx-2.5 flex flex-col">
          {escalations.slice(0, 4).map((chat) => (
            <li key={chat.conversationId}>
              <Link
                href={`/inbox?chat=${encodeURIComponent(chat.conversationId)}`}
                className="hover:bg-accent/60 focus-visible:bg-accent flex items-center gap-3 rounded-xl px-2.5 py-2 transition-colors duration-(--duration-fast) focus-visible:outline-none"
              >
                <ChatAvatar
                  name={chat.customerName}
                  from={{ type: chat.platform as TPlatform }}
                  size={34}
                  ring="ring-background"
                />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm leading-[1.15rem] font-medium">
                    {chat.customerName}
                  </span>
                  <span className="text-muted-foreground truncate text-xs">
                    {chat.reason
                      ? said(chat.reason)
                      : t("Handed over by the AI")}
                  </span>
                </span>
                <Time
                  value={chat.at}
                  empty=""
                  className="text-brand-text shrink-0 text-xs"
                />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Where they write from. One place is no comparison, so it is left out. */
function Channels({ platforms }: { platforms: TCrmOverview["platforms"] }) {
  return (
    <section className="flex min-w-0 flex-col">
      <header className="flex h-8 items-center justify-between">
        <h2 className="text-sm font-semibold">{t("Channels")}</h2>
        <span className="text-subtle-foreground text-xs">{t("Chats")}</span>
      </header>
      <ul className="flex flex-col">
        {platforms.map(({ platform, count, share }) => {
          const meta = PLATFORM_META[platform as TPlatform];
          return (
            <li
              key={platform}
              className="flex h-9 items-center gap-2.5 text-sm"
            >
              {meta ? (
                <Icon
                  icon={meta.logo}
                  className="size-4 shrink-0"
                  aria-hidden
                />
              ) : null}
              <span className="flex-1 truncate">{meta?.label ?? platform}</span>
              <span className="font-medium tabular-nums">
                {nf.format(count)}
              </span>
              <span className="text-subtle-foreground w-9 text-right text-xs tabular-nums">
                {share}%
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Loading() {
  return (
    <div className="flex flex-col gap-8" aria-busy="true">
      <div className="flex items-end justify-between">
        <div className="flex flex-col gap-3">
          <Skeleton className="h-12 w-32" />
          <Skeleton className="h-3.5 w-40" />
        </div>
        <Skeleton className="h-11 w-72 max-sm:hidden" />
      </div>
      <Skeleton className="h-72 w-full" />
    </div>
  );
}

export default function Container() {
  const may = useMay();
  const [range, setRange] = useState<TCrmAnalyticsRange>("7");
  const { data, isError, isFetching, isPlaceholderData, refetch } =
    useDashboardOverview(range);
  const isNew = !!data && !isPlaceholderData && !data.hasChats;

  if (isError && !data)
    return (
      <Page>
        <ErrorState
          title={t("The dashboard didn't load")}
          onRetry={() => void refetch()}
        />
      </Page>
    );
  if (isNew)
    return (
      <Page actions={<GithubStar />}>
        <NothingToCount />
      </Page>
    );

  const compares = (data?.platforms.length ?? 0) > 1;
  // Who they are is in the inbox.
  const seesChats = may("inbox");
  return (
    <Page
      busy={isFetching && !!data}
      toolbar={
        <Segmented
          label={t("Period")}
          options={RANGES()}
          value={range}
          onChange={setRange}
          wide
        />
      }
      actions={<GithubStar />}
    >
      {isError ? (
        <RefreshFailed
          what={t("the numbers")}
          onRetry={() => void refetch()}
          retrying={isFetching}
        />
      ) : null}
      <div className="flex flex-col px-(--gutter) pt-5 pb-10">
        {data ? (
          <>
            <Headline data={data} />
            <div className="mt-6">
              <Wave data={data} />
            </div>
            <div
              className={cn(
                "mt-8 grid gap-x-14 gap-y-9 lg:grid-cols-2",
                !seesChats
                  ? "xl:grid-cols-[minmax(0,1fr)_25rem]"
                  : compares
                    ? "xl:grid-cols-[minmax(0,1fr)_16rem_25rem]"
                    : "xl:grid-cols-[minmax(0,1fr)_25rem]",
              )}
            >
              {seesChats ? <Waiting data={data} /> : null}
              {compares ? <Channels platforms={data.platforms} /> : null}
              <BusyHours hours={data.hours} />
            </div>
            {data.deals ? <Deals deals={data.deals} /> : null}
          </>
        ) : (
          <Loading />
        )}
      </div>
    </Page>
  );
}

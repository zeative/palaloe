"use client";

import { isReviewed } from "@palaloe/contracts";
import { AddButton } from "@/components/add-button";
import { Icon } from "@/components/icon";
import Link from "next/link";
import { useMemo, useState } from "react";
import { EmptyState } from "@/components/empty-state";
import { ErrorState } from "@/components/error-state";
import { Filters, FilterTabs, SearchField } from "@/components/filters";
import { Pager, RowMenu } from "@/components/list";
import {
  ConnectFirst,
  useHasAccount,
} from "@/components/onboarding/connect-first";
import { Page, RefreshFailed } from "@/components/page";
import { Time } from "@/components/time";
import { isUsable, type Template } from "@/components/templates/shared";
import { Skeleton } from "@/components/ui/skeleton";
import {
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { t, tn } from "@/i18n";
import { useGetBroadcasts } from "@/services/campaigns";
import { isOffered, useChannels } from "@/services/channels";
import { useGetTemplates } from "@/services/templates";
import { percent } from "@/utils/format";
import {
  CAMPAIGN_STATUS,
  CampaignActionDialog,
  CampaignStatusLabel,
  PeopleDots,
  SENDING,
  canCancel,
  canPause,
  canStart,
  reachedCount,
  type Campaign,
  type CampaignAction,
  type CampaignStatus,
  type TSendChannel,
} from "./shared";

const PAGE_SIZE = 25;

/** In words, how far it got. */
function progressOf(campaign: Campaign, channel: TSendChannel) {
  const sent = reachedCount(campaign);
  const total = campaign.totalRecipients;
  if (sent + campaign.failedCount === 0)
    return tn(total, "{n} person", "{n} people");
  return [
    campaign.status === "COMPLETED"
      ? t("{n} sent", { n: sent })
      : t("{sent} of {total} sent", { sent, total }),
    SENDING()[channel].receipts && campaign.readCount > 0
      ? t("{percent}% read", { percent: percent(campaign.readCount, sent) })
      : null,
  ]
    .filter(Boolean)
    .join(", ");
}

/** A campaign: what it was, and everyone it went to. */
function CampaignRow({
  campaign: c,
  channel,
  from,
  onAction,
}: {
  campaign: Campaign;
  channel: TSendChannel;
  /** Its account, when there is more than one. */
  from?: string;
  onAction: (action: CampaignAction) => void;
}) {
  const href = `/${channel}/campaigns/${c.id}`;
  const goesOut =
    c.scheduledAt && (c.status === "DRAFT" || c.status === "QUEUED");
  return (
    <li className="group/row hover:bg-accent/35 relative -mx-3 grid items-center gap-x-10 gap-y-4 rounded-2xl px-3 py-5 transition-colors duration-(--duration-fast) md:grid-cols-[minmax(0,1fr)_minmax(0,22rem)_2rem]">
      <div className="flex min-w-0 flex-col">
        <Link
          href={href}
          className="font-display truncate text-[1.0625rem] leading-6 font-bold tracking-[-0.02em] after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-[color-mix(in_srgb,var(--ring)_50%,transparent)]"
        >
          {c.name}
        </Link>
        <span className="text-muted-foreground mt-1 flex flex-wrap items-center gap-x-2 text-sm">
          <CampaignStatusLabel status={c.status} />
          <span aria-hidden className="text-subtle-foreground/50">
            ·
          </span>
          {goesOut ? (
            <Time value={c.scheduledAt} as="datetime" />
          ) : (
            <Time value={c.startedAt ?? c.createdAt} as="date" />
          )}
          {from ? (
            <>
              <span aria-hidden className="text-subtle-foreground/50">
                ·
              </span>
              <span className="truncate">{from}</span>
            </>
          ) : null}
        </span>
      </div>
      <div className="flex flex-col gap-2.5">
        <PeopleDots campaign={c} />
        <span className="text-muted-foreground flex gap-2 text-xs tabular-nums">
          {progressOf(c, channel)}
          {c.failedCount > 0 ? (
            <span className="text-destructive">
              {t("{n} failed", { n: c.failedCount })}
            </span>
          ) : null}
        </span>
      </div>
      <span className="relative z-10 max-md:absolute max-md:top-4 max-md:right-2 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-focus-within/row:opacity-100 [@media(hover:hover)]:group-hover/row:opacity-100">
        <RowMenu label={t("Actions for {name}", { name: c.name })}>
          <ActionItems campaign={c} href={href} onAction={onAction} />
        </RowMenu>
      </span>
    </li>
  );
}

function ActionItems({
  campaign,
  href,
  onAction,
}: {
  campaign: Campaign;
  href: string;
  onAction: (action: CampaignAction) => void;
}) {
  const { status } = campaign;
  return (
    <>
      <DropdownMenuItem asChild>
        <Link href={href}>
          <Icon
            icon="solar:arrow-right-up-linear"
            className="size-4"
            aria-hidden
          />
          {t("Open")}
        </Link>
      </DropdownMenuItem>
      {canStart(status) ? (
        <DropdownMenuItem onSelect={() => onAction("start")}>
          <Icon icon="solar:play-bold" className="size-4" aria-hidden />
          {status === "PAUSED" ? t("Resume sending") : t("Start sending")}
        </DropdownMenuItem>
      ) : null}
      {canPause(status) ? (
        <DropdownMenuItem onSelect={() => onAction("pause")}>
          <Icon icon="solar:pause-linear" className="size-4" aria-hidden />
          {t("Pause")}
        </DropdownMenuItem>
      ) : null}
      {canCancel(status) ? (
        <>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onSelect={() => onAction("cancel")}
            className="text-destructive focus:text-destructive"
          >
            <Icon
              icon="solar:forbidden-circle-linear"
              className="size-4"
              aria-hidden
            />
            {t("Cancel campaign")}
          </DropdownMenuItem>
        </>
      ) : null}
    </>
  );
}

/** Every campaign of one channel, newest first. */
export function CampaignList({ channel }: { channel: TSendChannel }) {
  const { type } = SENDING()[channel];
  const base = `/${channel}/campaigns`;
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<"all" | CampaignStatus>("all");
  const [page, setPage] = useState(1);
  const [actionTarget, setActionTarget] = useState<{
    campaign: Campaign;
    action: CampaignAction;
  } | null>(null);

  const { data, isLoading, isError, isFetching, refetch } = useGetBroadcasts({
    platform: type,
  });
  const campaigns = useMemo<Campaign[]>(() => {
    const list: Campaign[] = data?.content ?? (Array.isArray(data) ? data : []);
    return list.filter((c) => (c.channel?.type ?? type) === type);
  }, [data, type]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return campaigns.filter(
      (c) =>
        (status === "all" || c.status === status) &&
        (!q ||
          c.name.toLowerCase().includes(q) ||
          c.template?.displayName?.toLowerCase().includes(q)),
    );
  }, [campaigns, search, status]);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current = Math.min(page, pages);
  const rows = filtered.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);

  const accounts = new Set(campaigns.map((c) => c.channel?.id)).size;

  const canSend = useHasAccount(channel);
  const { data: templates } = useGetTemplates();
  // Until they are in, assume the best: the wrong hint would only flash.
  const hasTemplate =
    !templates?.content ||
    (templates.content as Template[]).some(
      (template) => template.channel?.type === type && isUsable(template),
    );
  const { data: numbers } = useChannels();
  const needsMeta = !numbers?.some(
    (one) => one.type === type && isOffered(one) && !isReviewed(one),
  );
  const clearFilters = () => {
    setSearch("");
    setStatus("all");
    setPage(1);
  };

  const actions =
    canSend === false ? null : (
      <AddButton href={`${base}/create`}>{t("New campaign")}</AddButton>
    );

  if (isError && !data)
    return (
      <Page actions={actions}>
        <ErrorState
          title={t("Couldn't load campaigns")}
          onRetry={() => void refetch()}
        />
      </Page>
    );
  if (!isLoading && campaigns.length === 0)
    return (
      <Page actions={canSend && hasTemplate ? actions : null}>
        {canSend === false ? (
          <ConnectFirst channel={channel} />
        ) : !hasTemplate ? (
          <EmptyState
            icon={
              <Icon icon="solar:panels-top-left-bold-duotone" aria-hidden />
            }
            title={t("Start with a template")}
            description={
              needsMeta
                ? t("Campaigns need one that Meta has approved.")
                : t("It's the message a campaign sends.")
            }
            action={{
              label: t("New template"),
              href: `/${channel}/templates/create`,
            }}
          />
        ) : (
          <EmptyState
            icon={<Icon icon="solar:megaphone-bold-duotone" aria-hidden />}
            title={t("No campaigns yet")}
            action={{ label: t("New campaign"), href: `${base}/create` }}
          />
        )}
      </Page>
    );

  return (
    <Page
      count={isLoading ? undefined : campaigns.length}
      busy={isFetching && !isLoading}
      actions={actions}
      toolbar={
        <>
          <SearchField
            value={search}
            onChange={(value) => {
              setSearch(value);
              setPage(1);
            }}
            placeholder={t("Search campaigns")}
            label={t("Search campaigns")}
          />
          <Filters>
            <FilterTabs
              label={t("Status")}
              value={status}
              onChange={(value) => {
                setStatus(value);
                setPage(1);
              }}
              options={[
                { value: "all" as const, label: t("All") },
                ...(Object.keys(CAMPAIGN_STATUS()) as CampaignStatus[])
                  .map((value) => ({
                    value,
                    label: CAMPAIGN_STATUS()[value].label,
                    shape: CAMPAIGN_STATUS()[value].shape,
                    count: campaigns.filter((c) => c.status === value).length,
                  }))
                  // Only what there is: a tab that leads nowhere is noise.
                  .filter(({ count, value }) => count > 0 || value === status),
              ]}
            />
          </Filters>
        </>
      }
    >
      {isError ? (
        <RefreshFailed
          what={t("the campaigns")}
          onRetry={() => void refetch()}
          retrying={isFetching}
        />
      ) : null}

      {!isLoading && rows.length === 0 ? (
        <EmptyState
          icon={
            <Icon
              icon="solar:minimalistic-magnifier-x-bold-duotone"
              aria-hidden
            />
          }
          title={t("No campaigns match")}
          action={{ label: t("Clear filters"), onClick: clearFilters }}
        />
      ) : (
        <ul
          className="mx-auto flex w-full max-w-[60rem] flex-col px-(--gutter) pt-3 pb-12"
          aria-busy={isFetching}
        >
          {isLoading
            ? [0, 1, 2].map((i) => (
                <li
                  key={i}
                  className="grid gap-10 py-6 md:grid-cols-[minmax(0,1fr)_22rem]"
                >
                  <div className="flex flex-col gap-2.5">
                    <Skeleton className="h-5 w-44" />
                    <Skeleton className="h-3.5 w-32" />
                  </div>
                  <Skeleton className="h-8 w-full rounded-full" />
                </li>
              ))
            : rows.map((c) => (
                <CampaignRow
                  key={c.id}
                  campaign={c}
                  channel={channel}
                  from={accounts > 1 ? c.channel?.name : undefined}
                  onAction={(action) =>
                    setActionTarget({ campaign: c, action })
                  }
                />
              ))}
        </ul>
      )}
      <Pager
        page={current}
        pages={pages}
        total={filtered.length}
        noun="campaigns"
        onPage={setPage}
      />

      <CampaignActionDialog
        channel={channel}
        target={actionTarget}
        onClose={() => setActionTarget(null)}
      />
    </Page>
  );
}

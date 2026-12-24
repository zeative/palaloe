"use client";

import { useState, type ReactNode } from "react";
import { useParams } from "next/navigation";
import { Icon } from "@iconify/react";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/empty-state";
import { ErrorState } from "@/components/error-state";
import { BackLink } from "@/components/analytics/back-link";
import { StatCard } from "@/components/analytics/stat-card";
import { SectionCard } from "@/components/analytics/section-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { getError } from "@/utils/api";
import { cn } from "@/utils/classname";
import {
  useGetBroadcastById,
  useGetBroadcastRecipients,
} from "@/services/campaigns";
import {
  CampaignActionDialog,
  StatusBadge,
  InstagramChannel,
  canCancel,
  canPause,
  canStart,
  reachedCount,
  formatWib,
  isLive,
  nf,
  pct,
  useNow,
  type Campaign,
  type CampaignAction,
} from "../_components/campaign-shared";

type RecipientStatus =
  "PENDING" | "SENT" | "DELIVERED" | "READ" | "FAILED" | "SKIPPED";

type Recipient = {
  id: string;
  status: RecipientStatus;
  sentAt?: string | null;
  errorMessage?: string | null;
  contact?: { id: string; name?: string | null } | null;
};

type RecipientsPage = {
  recipients: Recipient[];
  total: number;
  page: number;
  limit: number;
};

const RECIPIENT_STATUS: Record<
  RecipientStatus,
  { label: string; icon: string; tone: string }
> = {
  PENDING: {
    label: "Pending",
    icon: "lucide:clock",
    tone: "bg-muted text-muted-foreground",
  },
  SENT: { label: "Sent", icon: "lucide:check", tone: "bg-info/10 text-info" },
  DELIVERED: {
    label: "Delivered",
    icon: "lucide:check-check",
    tone: "bg-success/10 text-success",
  },
  READ: {
    label: "Read",
    icon: "lucide:eye",
    tone: "bg-primary/10 text-primary",
  },
  FAILED: {
    label: "Failed",
    icon: "lucide:alert-triangle",
    tone: "bg-destructive/10 text-destructive",
  },
  SKIPPED: {
    label: "Skipped",
    icon: "lucide:skip-forward",
    tone: "bg-muted text-muted-foreground",
  },
};

// Instagram never reports delivery or read for campaign DMs, so those statuses aren't offered as filters.
const FILTER_STATUSES: RecipientStatus[] = [
  "PENDING",
  "SENT",
  "FAILED",
  "SKIPPED",
];

// The sender stores machine reasons for skips; show what they mean.
const REASON_COPY: Record<string, string> = {
  window_expired:
    "Outside the 24-hour window — they haven't messaged this account recently",
  "No Instagram username": "Not linked to an Instagram account",
};

const PAGE_SIZE = 50;

function unwrap<T>(data: unknown): T | undefined {
  if (!data || typeof data !== "object") return undefined;
  return ("content" in data ? (data as { content: T }).content : data) as T;
}

function DetailSkeleton() {
  return (
    <section className="flex w-full flex-col gap-6" aria-busy="true">
      <div className="flex flex-col gap-3">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-8 w-72" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <StatCard key={i} label=" " icon="lucide:circle" value={0} loading />
        ))}
      </div>
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <Skeleton className="h-72 rounded-xl xl:col-span-2" />
        <Skeleton className="h-72 rounded-xl" />
      </div>
      <Skeleton className="h-96 rounded-xl" />
    </section>
  );
}

function Funnel({
  campaign,
  pending,
}: {
  campaign: Campaign;
  pending?: number;
}) {
  const total = campaign.totalRecipients;
  const rows = [
    {
      label: "Sent",
      value: reachedCount(campaign),
      icon: "lucide:check",
      bar: "bg-info",
    },
    {
      label: "Failed",
      value: campaign.failedCount,
      icon: "lucide:alert-triangle",
      bar: "bg-destructive",
    },
    {
      label: "Skipped",
      value: campaign.skippedCount,
      icon: "lucide:skip-forward",
      bar: "bg-muted-foreground/50",
    },
  ];
  // Exact when the pending count loaded; otherwise estimated from the counters.
  const processed =
    pending !== undefined
      ? Math.max(0, total - pending)
      : Math.min(
          total,
          reachedCount(campaign) + campaign.failedCount + campaign.skippedCount,
        );
  const overall = pct(processed, total);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-sm">
            <span className="text-2xl font-semibold tabular-nums">
              {overall}%
            </span>
            <span className="text-muted-foreground ml-2 tabular-nums">
              {nf.format(processed)} of {nf.format(total)} recipients processed
            </span>
          </span>
          {pending !== undefined && pending > 0 ? (
            <span className="text-muted-foreground text-xs tabular-nums">
              {nf.format(pending)} waiting
            </span>
          ) : null}
        </div>
        <div
          className="bg-muted h-2.5 w-full overflow-hidden rounded-full"
          role="progressbar"
          aria-valuenow={overall}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Recipients processed"
        >
          <div
            className={cn(
              "h-full rounded-full transition-[width] duration-500",
              campaign.status === "FAILED" ? "bg-destructive" : "bg-primary",
            )}
            style={{ width: `${overall}%` }}
          />
        </div>
      </div>

      <ul className="flex flex-col gap-3">
        {rows.map((r) => (
          <li
            key={r.label}
            className="grid grid-cols-[6.5rem_1fr_auto] items-center gap-3 text-sm"
          >
            <span className="text-muted-foreground inline-flex items-center gap-1.5">
              <Icon icon={r.icon} className="size-3.5" aria-hidden />
              {r.label}
            </span>
            <div
              className="bg-muted h-1.5 overflow-hidden rounded-full"
              aria-hidden
            >
              <div
                className={cn(
                  "h-full rounded-full transition-[width] duration-500",
                  r.bar,
                )}
                style={{ width: `${pct(r.value, total)}%` }}
              />
            </div>
            <span className="w-24 text-right tabular-nums">
              <span className="font-medium">{nf.format(r.value)}</span>
              <span className="text-muted-foreground ml-1.5 text-xs">
                {pct(r.value, total)}%
              </span>
            </span>
          </li>
        ))}
      </ul>
      <p className="text-muted-foreground text-xs">
        Percentages are of all recipients. Sent means Instagram accepted the DM;
        Instagram doesn&apos;t report delivery or read for campaigns. Skipped
        recipients were outside the 24-hour window when their turn came.
      </p>
    </div>
  );
}

function DetailRow({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-muted-foreground text-xs">{label}</dt>
      <dd className="text-sm font-medium">{children}</dd>
    </div>
  );
}

function Details({ campaign }: { campaign: Campaign }) {
  const labels = campaign.filterLabels ?? [];
  const tags = campaign.filterTags ?? [];
  const anyFilter = labels.length + tags.length > 0;
  return (
    <div className="flex flex-col gap-5">
      <dl className="grid grid-cols-2 gap-x-4 gap-y-4">
        <DetailRow label="Template">
          {campaign.template?.displayName ?? (
            <span className="text-muted-foreground">Deleted</span>
          )}
        </DetailRow>
        <DetailRow label="Account">
          <InstagramChannel name={campaign.channel?.name} />
        </DetailRow>
        <DetailRow label="Created by">
          {campaign.createdBy?.fullName ?? "—"}
        </DetailRow>
        <DetailRow label="Created">
          <span className="tabular-nums">
            {formatWib(campaign.createdAt)} WIB
          </span>
        </DetailRow>
        <DetailRow label="Send time">
          <span className="tabular-nums">
            {campaign.scheduledAt
              ? `${formatWib(campaign.scheduledAt)} WIB`
              : "As soon as started"}
          </span>
        </DetailRow>
        {campaign.startedAt ? (
          <DetailRow label="Started">
            <span className="tabular-nums">
              {formatWib(campaign.startedAt)} WIB
            </span>
          </DetailRow>
        ) : null}
        {campaign.completedAt ? (
          <DetailRow label="Finished">
            <span className="tabular-nums">
              {formatWib(campaign.completedAt)} WIB
            </span>
          </DetailRow>
        ) : null}
      </dl>

      <div className="flex flex-col gap-3 border-t pt-4">
        <span className="text-muted-foreground text-xs font-medium">
          Audience
        </span>
        {!anyFilter ? (
          <p className="text-muted-foreground text-sm">
            All Instagram contacts, or an imported list.
          </p>
        ) : (
          <div className="flex flex-col gap-2.5">
            {labels.length > 0 ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-muted-foreground w-14 text-xs">
                  Labels
                </span>
                {labels.map((l) => (
                  <Badge key={l} variant="secondary" className="font-medium">
                    {l.replaceAll("_", " ").toLowerCase()}
                  </Badge>
                ))}
              </div>
            ) : null}
            {tags.length > 0 ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-muted-foreground w-14 text-xs">Tags</span>
                {tags.map((t) => (
                  <Badge key={t} variant="outline" className="font-medium">
                    {t}
                  </Badge>
                ))}
              </div>
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
}

function Recipients({
  campaignId,
  live,
}: {
  campaignId: string;
  live: boolean;
}) {
  const [status, setStatus] = useState<"ALL" | RecipientStatus>("ALL");
  const [page, setPage] = useState(1);
  const { data, isLoading, isError, isFetching, isPlaceholderData, refetch } =
    useGetBroadcastRecipients(
      campaignId,
      { page, limit: PAGE_SIZE, status: status === "ALL" ? undefined : status },
      { live },
    );
  const result = unwrap<RecipientsPage>(data);
  const recipients = result?.recipients ?? [];
  const total = result?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const refreshing = isFetching && !isLoading;

  return (
    <SectionCard
      title="Recipients"
      description={
        result
          ? `${nf.format(total)} ${status === "ALL" ? "in this campaign" : `with status ${RECIPIENT_STATUS[status].label.toLowerCase()}`}`
          : "Everyone this campaign sends to"
      }
      action={
        <div className="flex items-center gap-3">
          {refreshing ? (
            <span
              className="text-muted-foreground inline-flex items-center gap-1.5 text-xs"
              role="status"
            >
              <Icon
                icon="lucide:loader-2"
                className="size-3.5 animate-spin"
                aria-hidden
              />
              Updating…
            </span>
          ) : null}
          <Select
            value={status}
            onValueChange={(v) => {
              setStatus(v as "ALL" | RecipientStatus);
              setPage(1);
            }}
          >
            <SelectTrigger className="h-9 w-40" aria-label="Recipient status">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All statuses</SelectItem>
              {FILTER_STATUSES.map((s) => (
                <SelectItem key={s} value={s}>
                  {RECIPIENT_STATUS[s].label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      }
      bodyClassName="p-0"
    >
      {isError ? (
        result ? (
          <div
            className="bg-destructive/5 flex items-center justify-between gap-3 border-b px-5 py-3 text-sm"
            role="alert"
          >
            <span className="inline-flex items-center gap-2">
              <Icon
                icon="lucide:alert-circle"
                className="text-destructive size-4 shrink-0"
                aria-hidden
              />
              Couldn&apos;t refresh recipients — showing the last loaded page.
            </span>
            <Button
              variant="outline"
              size="sm"
              onClick={() => refetch()}
              disabled={isFetching}
            >
              {isFetching ? "Retrying…" : "Retry"}
            </Button>
          </div>
        ) : (
          <ErrorState
            title="Couldn't load recipients"
            description="The recipient list didn't load. Try again."
            onRetry={() => refetch()}
          />
        )
      ) : null}

      {!(isError && !result) ? (
        <div
          className={cn(
            "transition-opacity",
            isPlaceholderData && "opacity-60",
          )}
          aria-busy={isFetching}
        >
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-14 pl-5">#</TableHead>
                <TableHead>Contact</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="hidden md:table-cell">
                  Sent (WIB)
                </TableHead>
                <TableHead className="pr-5">Reason</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                Array.from({ length: 8 }).map((_, i) => (
                  <TableRow key={i}>
                    <TableCell className="pl-5">
                      <Skeleton className="h-4 w-6" />
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-col gap-1.5">
                        <Skeleton className="h-4 w-36" />
                        <Skeleton className="h-3 w-28" />
                      </div>
                    </TableCell>
                    <TableCell>
                      <Skeleton className="h-5 w-20" />
                    </TableCell>
                    <TableCell className="hidden md:table-cell">
                      <Skeleton className="h-4 w-32" />
                    </TableCell>
                    <TableCell className="pr-5">
                      <Skeleton className="h-4 w-40" />
                    </TableCell>
                  </TableRow>
                ))
              ) : recipients.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="py-14 text-center">
                    <div className="text-muted-foreground flex flex-col items-center gap-2">
                      <Icon
                        icon="lucide:users"
                        className="size-8"
                        aria-hidden
                      />
                      <span className="text-sm">
                        {status === "ALL"
                          ? "This campaign has no recipients."
                          : `No recipients are ${RECIPIENT_STATUS[status].label.toLowerCase()}.`}
                      </span>
                      {status !== "ALL" ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setStatus("ALL")}
                        >
                          Show all recipients
                        </Button>
                      ) : null}
                    </div>
                  </TableCell>
                </TableRow>
              ) : (
                recipients.map((r, i) => {
                  const s =
                    RECIPIENT_STATUS[r.status] ?? RECIPIENT_STATUS.PENDING;
                  return (
                    <TableRow key={r.id}>
                      <TableCell className="text-muted-foreground pl-5 tabular-nums">
                        {(page - 1) * PAGE_SIZE + i + 1}
                      </TableCell>
                      <TableCell>
                        <span className="font-medium">
                          {r.contact?.name || "Unknown"}
                        </span>
                      </TableCell>
                      <TableCell>
                        <span
                          className={cn(
                            "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium",
                            s.tone,
                          )}
                        >
                          <Icon icon={s.icon} className="size-3" aria-hidden />
                          {s.label}
                        </span>
                      </TableCell>
                      <TableCell className="hidden text-sm tabular-nums md:table-cell">
                        {r.sentAt ? (
                          formatWib(r.sentAt)
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell className="max-w-80 pr-5">
                        {r.errorMessage ? (
                          <span
                            className={cn(
                              "line-clamp-2 text-xs leading-snug whitespace-normal",
                              r.status === "FAILED"
                                ? "text-destructive"
                                : "text-muted-foreground",
                            )}
                          >
                            {REASON_COPY[r.errorMessage] ?? r.errorMessage}
                          </span>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>
      ) : null}

      {result && totalPages > 1 ? (
        <div className="flex items-center justify-between gap-3 border-t px-5 py-3 text-sm">
          <span className="text-muted-foreground tabular-nums">
            Page {page} of {totalPages} · {nf.format(total)} recipients
          </span>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={page <= 1 || isFetching}
              onClick={() => setPage((p) => p - 1)}
            >
              Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={page >= totalPages || isFetching}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      ) : null}
    </SectionCard>
  );
}

function StateNotice({ campaign }: { campaign: Campaign }) {
  const now = useNow();
  const scheduledFuture =
    !!campaign.scheduledAt && Date.parse(campaign.scheduledAt) > now;
  const notice =
    campaign.status === "FAILED"
      ? {
          icon: "lucide:alert-triangle",
          tone: "border-destructive/30 bg-destructive/6 text-destructive",
          text: "Sending stopped because of an error. Check failed recipients below for the reason Instagram gave.",
        }
      : campaign.status === "DRAFT"
        ? {
            icon: "lucide:info",
            tone: "border-border bg-muted/40 text-foreground",
            text: scheduledFuture
              ? `Nothing has been sent. Start the campaign and it will begin sending at ${formatWib(campaign.scheduledAt!)} WIB. Only people who messaged this account in the 24 hours before their DM goes out receive it.`
              : "Nothing has been sent yet. Start it soon: only people who messaged this account in the last 24 hours receive the DM, the rest are skipped.",
          }
        : campaign.status === "QUEUED" && scheduledFuture
          ? {
              icon: "lucide:calendar-clock",
              tone: "border-border bg-muted/40 text-foreground",
              text: `Waiting for its send time: ${formatWib(campaign.scheduledAt!)} WIB.`,
            }
          : campaign.status === "PAUSED"
            ? {
                icon: "lucide:pause-circle",
                tone: "border-warning/30 bg-warning/6 text-warning",
                text: "Paused. Recipients not yet sent to stay pending until you resume.",
              }
            : null;
  if (!notice) return null;
  return (
    <div
      className={cn(
        "flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm",
        notice.tone,
      )}
      role={campaign.status === "FAILED" ? "alert" : undefined}
    >
      <Icon icon={notice.icon} className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span>{notice.text}</span>
    </div>
  );
}

export default function BroadcastDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [actionTarget, setActionTarget] = useState<{
    campaign: Campaign;
    action: CampaignAction;
  } | null>(null);

  const { data, isLoading, isError, error, isFetching, refetch } =
    useGetBroadcastById(id);
  const campaign = unwrap<Campaign>(data);
  const live = campaign ? isLive(campaign.status) : false;

  // Limit 1: only the total is needed, to compute an exact processed count.
  const { data: pendingData } = useGetBroadcastRecipients(
    id,
    { page: 1, limit: 1, status: "PENDING" },
    { live },
  );
  const pending = unwrap<RecipientsPage>(pendingData)?.total;

  const back = <BackLink href="/instagram/campaigns" label="Campaigns" />;

  if (isLoading) return <DetailSkeleton />;

  if (!campaign) {
    const notFound = getError(error).status === 404 || !isError;
    return (
      <section className="flex w-full flex-col gap-6">
        <PageHeader title="Campaign" breadcrumbs={back} className="pb-0" />
        <div className="bg-card rounded-xl border shadow-sm">
          {notFound ? (
            <EmptyState
              icon={
                <Icon icon="lucide:megaphone" className="size-10" aria-hidden />
              }
              title="Campaign not found"
              description="It may have been removed, or the link is wrong."
              action={{
                label: "Back to campaigns",
                href: "/instagram/campaigns",
              }}
            />
          ) : (
            <ErrorState
              title="Couldn't load this campaign"
              description="The campaign didn't load. Try again."
              onRetry={() => refetch()}
            />
          )}
        </div>
      </section>
    );
  }

  if (campaign.channel && campaign.channel.type !== "INSTAGRAM") {
    return (
      <section className="flex w-full flex-col gap-6">
        <PageHeader title={campaign.name} breadcrumbs={back} className="pb-0" />
        <div className="bg-card rounded-xl border shadow-sm">
          <EmptyState
            icon={
              <Icon icon="lucide:megaphone" className="size-10" aria-hidden />
            }
            title="This isn't an Instagram campaign"
            description="It sends through WhatsApp, so it's managed with the WhatsApp campaigns."
            action={{
              label: "Open in WhatsApp campaigns",
              href: `/whatsapp/campaigns/${campaign.id}`,
            }}
          />
        </div>
      </section>
    );
  }

  const status = campaign.status;
  const openAction = (action: CampaignAction) =>
    setActionTarget({ campaign, action });
  const total = campaign.totalRecipients;

  return (
    <section className="flex w-full flex-col gap-6">
      <PageHeader
        breadcrumbs={back}
        title={
          <span className="flex flex-wrap items-center gap-3">
            <span className="min-w-0 wrap-break-word">{campaign.name}</span>
            <StatusBadge status={status} className="text-sm" />
          </span>
        }
        description={
          <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>{campaign.template?.displayName ?? "Template deleted"}</span>
            <span aria-hidden>·</span>
            <InstagramChannel name={campaign.channel?.name} />
            {live ? (
              <>
                <span aria-hidden>·</span>
                <span className="inline-flex items-center gap-1.5 text-xs">
                  <span
                    className="bg-primary size-1.5 animate-pulse rounded-full motion-reduce:animate-none"
                    aria-hidden
                  />
                  {isFetching ? "Updating…" : "Live · refreshes every 10 s"}
                </span>
              </>
            ) : null}
          </span>
        }
        actions={
          <>
            {canCancel(status) ? (
              <Button
                variant="outline"
                onClick={() => openAction("cancel")}
                className="text-destructive hover:text-destructive"
              >
                <Icon icon="lucide:ban" className="size-4" aria-hidden />
                Cancel
              </Button>
            ) : null}
            {canPause(status) ? (
              <Button variant="outline" onClick={() => openAction("pause")}>
                <Icon icon="lucide:pause" className="size-4" aria-hidden />
                Pause
              </Button>
            ) : null}
            {canStart(status) ? (
              <Button onClick={() => openAction("start")}>
                <Icon icon="lucide:play" className="size-4" aria-hidden />
                {status === "PAUSED" ? "Resume sending" : "Start sending"}
              </Button>
            ) : null}
          </>
        }
        className="pb-0"
      />

      {isError ? (
        <div
          className="border-destructive/30 bg-destructive/5 flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm"
          role="alert"
        >
          <span className="inline-flex items-center gap-2">
            <Icon
              icon="lucide:alert-circle"
              className="text-destructive size-4 shrink-0"
              aria-hidden
            />
            Couldn&apos;t refresh this campaign — showing the last loaded
            numbers.
          </span>
          <Button
            variant="outline"
            size="sm"
            onClick={() => refetch()}
            disabled={isFetching}
          >
            {isFetching ? "Retrying…" : "Retry"}
          </Button>
        </div>
      ) : null}

      <StateNotice campaign={campaign} />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Recipients"
          icon="lucide:users"
          value={total}
          hint="targeted by this campaign"
        />
        <StatCard
          label="Sent"
          icon="lucide:check"
          value={reachedCount(campaign)}
          badge={`${pct(reachedCount(campaign), total)}%`}
          hint="accepted by Instagram"
        />
        <StatCard
          label="Skipped"
          icon="lucide:skip-forward"
          value={campaign.skippedCount}
          badge={`${pct(campaign.skippedCount, total)}%`}
          hint="outside the 24-hour window or canceled"
        />
        <StatCard
          label="Failed"
          icon="lucide:alert-triangle"
          value={campaign.failedCount}
          badge={`${pct(campaign.failedCount, total)}%`}
          tone={campaign.failedCount > 0 ? "attention" : "default"}
          hint="see the reason per recipient below"
        />
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <SectionCard
          title="Delivery progress"
          description="Where every recipient stands right now"
          className="xl:col-span-2"
        >
          <Funnel campaign={campaign} pending={pending} />
        </SectionCard>
        <SectionCard
          title="Details"
          description="What is sent, to whom and when"
        >
          <Details campaign={campaign} />
        </SectionCard>
      </div>

      <Recipients campaignId={id} live={live} />

      <CampaignActionDialog
        target={actionTarget}
        onClose={() => setActionTarget(null)}
      />
    </section>
  );
}

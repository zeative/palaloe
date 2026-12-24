"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Icon } from "@iconify/react";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/empty-state";
import { ErrorState } from "@/components/error-state";
import { StatCard } from "@/components/analytics/stat-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/utils/classname";
import { useGetBroadcasts } from "@/services/campaigns";
import {
  CAMPAIGN_STATUS,
  CampaignActionDialog,
  StatusBadge,
  WhatsAppChannel,
  canCancel,
  canPause,
  canStart,
  formatWib,
  isLive,
  nf,
  pct,
  type Campaign,
  type CampaignAction,
  type CampaignStatus,
  reachedCount,
} from "./campaign-shared";

const PAGE_SIZE = 20;
const COLUMNS = 6;

function processedOf(c: Campaign) {
  return Math.min(
    c.totalRecipients,
    reachedCount(c) + c.failedCount + c.skippedCount,
  );
}

function ProgressCell({ campaign }: { campaign: Campaign }) {
  const total = campaign.totalRecipients ?? 0;
  const processed = processedOf(campaign);
  const value = pct(processed, total);
  return (
    <div className="flex min-w-36 flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="text-muted-foreground tabular-nums">
          {nf.format(processed)} / {nf.format(total)}
        </span>
        <span className="font-medium tabular-nums">{value}%</span>
      </div>
      <div
        className="bg-muted h-1.5 w-full overflow-hidden rounded-full"
        role="progressbar"
        aria-valuenow={value}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`${campaign.name} progress`}
      >
        <div
          className={cn(
            "h-full rounded-full transition-[width] duration-500",
            campaign.status === "FAILED" ? "bg-destructive" : "bg-primary",
          )}
          style={{ width: `${value}%` }}
        />
      </div>
    </div>
  );
}

function RowActions({
  campaign,
  onAction,
}: {
  campaign: Campaign;
  onAction: (action: CampaignAction) => void;
}) {
  const start = canStart(campaign.status);
  const pause = canPause(campaign.status);
  const cancel = canCancel(campaign.status);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`Actions for ${campaign.name}`}
          onClick={(e) => e.stopPropagation()}
        >
          <Icon icon="lucide:more-horizontal" className="size-4" aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
        <DropdownMenuItem asChild>
          <Link href={`/whatsapp/campaigns/${campaign.id}`}>
            <Icon icon="lucide:bar-chart-3" className="size-4" aria-hidden />
            View details
          </Link>
        </DropdownMenuItem>
        {start ? (
          <DropdownMenuItem onSelect={() => onAction("start")}>
            <Icon icon="lucide:play" className="size-4" aria-hidden />
            {campaign.status === "PAUSED" ? "Resume sending" : "Start sending"}
          </DropdownMenuItem>
        ) : null}
        {pause ? (
          <DropdownMenuItem onSelect={() => onAction("pause")}>
            <Icon icon="lucide:pause" className="size-4" aria-hidden />
            Pause
          </DropdownMenuItem>
        ) : null}
        {cancel ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onSelect={() => onAction("cancel")}
              className="text-destructive focus:text-destructive"
            >
              <Icon icon="lucide:ban" className="size-4" aria-hidden />
              Cancel campaign
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function RowsSkeleton() {
  return Array.from({ length: 6 }).map((_, i) => (
    <TableRow key={i}>
      <TableCell>
        <div className="flex flex-col gap-1.5">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-3 w-28" />
        </div>
      </TableCell>
      <TableCell>
        <Skeleton className="h-5 w-20" />
      </TableCell>
      <TableCell>
        <div className="flex flex-col gap-1.5">
          <Skeleton className="h-3 w-32" />
          <Skeleton className="h-1.5 w-36" />
        </div>
      </TableCell>
      <TableCell className="hidden lg:table-cell">
        <Skeleton className="h-4 w-28" />
      </TableCell>
      <TableCell className="hidden md:table-cell">
        <Skeleton className="h-4 w-32" />
      </TableCell>
      <TableCell>
        <Skeleton className="ml-auto size-8" />
      </TableCell>
    </TableRow>
  ));
}

export default function BroadcastsContainer() {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | CampaignStatus>(
    "all",
  );
  const [page, setPage] = useState(1);
  const [actionTarget, setActionTarget] = useState<{
    campaign: Campaign;
    action: CampaignAction;
  } | null>(null);

  const { data, isLoading, isError, isFetching, refetch } = useGetBroadcasts();

  // The endpoint returns every platform's broadcasts; this page is WhatsApp only.
  const campaigns = useMemo<Campaign[]>(() => {
    const list: Campaign[] = data?.content ?? (Array.isArray(data) ? data : []);
    return list.filter((c) => c.channel?.type !== "INSTAGRAM");
  }, [data]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return campaigns.filter(
      (c) =>
        (statusFilter === "all" || c.status === statusFilter) &&
        (!q ||
          c.name.toLowerCase().includes(q) ||
          c.template?.displayName?.toLowerCase().includes(q)),
    );
  }, [campaigns, search, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const rows = filtered.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE,
  );
  const isFiltered = statusFilter !== "all" || search.trim() !== "";

  const totals = useMemo(
    () => ({
      live: campaigns.filter((c) => isLive(c.status)).length,
      sent: campaigns.reduce((sum, c) => sum + reachedCount(c), 0),
      read: campaigns.reduce((sum, c) => sum + (c.readCount ?? 0), 0),
      failed: campaigns.reduce((sum, c) => sum + (c.failedCount ?? 0), 0),
    }),
    [campaigns],
  );

  const hasData = !!data;
  const open = (c: Campaign) => router.push(`/whatsapp/campaigns/${c.id}`);
  const clearFilters = () => {
    setSearch("");
    setStatusFilter("all");
    setPage(1);
  };

  return (
    <section className="flex w-full flex-col gap-6">
      <PageHeader
        title="Campaigns"
        description="Send an approved WhatsApp template to a group of contacts and track each delivery."
        actions={
          <Button asChild>
            <Link href="/whatsapp/campaigns/create">
              <Icon icon="lucide:plus" className="size-4" aria-hidden />
              New campaign
            </Link>
          </Button>
        }
        className="pb-0"
      />

      {isError && !hasData ? (
        <div className="bg-card rounded-xl border shadow-sm">
          <ErrorState
            title="Couldn't load campaigns"
            description="The campaign list didn't load. Try again."
            onRetry={() => refetch()}
          />
        </div>
      ) : !isLoading && campaigns.length === 0 ? (
        <div className="bg-card rounded-xl border shadow-sm">
          <EmptyState
            icon={
              <Icon icon="lucide:megaphone" className="size-10" aria-hidden />
            }
            title="No campaigns yet"
            description="Pick an approved template, choose who receives it, then start sending when you're ready."
            action={{
              label: "New campaign",
              href: "/whatsapp/campaigns/create",
            }}
          />
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Active"
              icon="lucide:send"
              value={totals.live}
              loading={isLoading}
              hint={`queued or sending, of ${nf.format(campaigns.length)} campaigns`}
            />
            <StatCard
              label="Messages sent"
              icon="lucide:check"
              value={totals.sent}
              loading={isLoading}
              hint="accepted by WhatsApp, all campaigns"
            />
            <StatCard
              label="Read"
              icon="lucide:check-check"
              value={totals.read}
              loading={isLoading}
              badge={
                totals.sent ? `${pct(totals.read, totals.sent)}%` : undefined
              }
              hint="of messages sent"
            />
            <StatCard
              label="Failed"
              icon="lucide:alert-triangle"
              value={totals.failed}
              loading={isLoading}
              tone={totals.failed > 0 ? "attention" : "default"}
              hint="rejected by WhatsApp or undeliverable"
            />
          </div>

          <div className="flex flex-col gap-3 md:flex-row md:items-center">
            <div className="relative md:w-72">
              <Icon
                icon="lucide:search"
                className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
                aria-hidden
              />
              <Input
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search campaign or template…"
                aria-label="Search campaigns"
                className="h-9 pl-9"
              />
            </div>
            <Select
              value={statusFilter}
              onValueChange={(v) => {
                setStatusFilter(v as "all" | CampaignStatus);
                setPage(1);
              }}
            >
              <SelectTrigger className="h-9 md:w-44" aria-label="Status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                {(Object.keys(CAMPAIGN_STATUS) as CampaignStatus[]).map((s) => (
                  <SelectItem key={s} value={s}>
                    {CAMPAIGN_STATUS[s].label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {isFetching && !isLoading ? (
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
            ) : totals.live > 0 ? (
              <span className="text-muted-foreground inline-flex items-center gap-1.5 text-xs">
                <span
                  className="bg-primary size-1.5 animate-pulse rounded-full motion-reduce:animate-none"
                  aria-hidden
                />
                Live · refreshes every 15 s while sending
              </span>
            ) : null}
          </div>

          {isError && hasData ? (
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
                Couldn&apos;t refresh campaigns — showing the last loaded list.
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

          <div
            className="bg-card overflow-hidden rounded-xl border shadow-sm"
            aria-busy={isFetching}
          >
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Campaign</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Progress</TableHead>
                  <TableHead className="hidden lg:table-cell">
                    Channel
                  </TableHead>
                  <TableHead className="hidden md:table-cell">
                    Created (WIB)
                  </TableHead>
                  <TableHead className="w-12">
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading ? (
                  <RowsSkeleton />
                ) : rows.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={COLUMNS} className="py-14 text-center">
                      <div className="text-muted-foreground flex flex-col items-center gap-2">
                        <Icon
                          icon="lucide:search-x"
                          className="size-8"
                          aria-hidden
                        />
                        <span className="text-sm">
                          No campaigns match these filters.
                        </span>
                        {isFiltered ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={clearFilters}
                          >
                            Clear filters
                          </Button>
                        ) : null}
                      </div>
                    </TableCell>
                  </TableRow>
                ) : (
                  rows.map((c) => (
                    <TableRow
                      key={c.id}
                      tabIndex={0}
                      onClick={() => open(c)}
                      onKeyDown={(e) => {
                        if (
                          e.target === e.currentTarget &&
                          (e.key === "Enter" || e.key === " ")
                        ) {
                          e.preventDefault();
                          open(c);
                        }
                      }}
                      className="focus-visible:bg-muted cursor-pointer focus-visible:outline-none"
                    >
                      <TableCell className="max-w-72">
                        <div className="flex min-w-0 flex-col">
                          <span className="truncate font-medium">{c.name}</span>
                          <span className="text-muted-foreground inline-flex min-w-0 items-center gap-1 text-xs">
                            <Icon
                              icon="lucide:layout-template"
                              className="size-3 shrink-0"
                              aria-hidden
                            />
                            <span className="truncate">
                              {c.template?.displayName ?? "Template deleted"}
                            </span>
                          </span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-col items-start gap-1">
                          <StatusBadge status={c.status} />
                          {c.scheduledAt &&
                          (c.status === "DRAFT" || c.status === "QUEUED") ? (
                            <span className="text-muted-foreground text-xs tabular-nums">
                              Sends {formatWib(c.scheduledAt)}
                            </span>
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell>
                        <ProgressCell campaign={c} />
                        {c.failedCount > 0 ? (
                          <span className="text-destructive mt-1 inline-flex items-center gap-1 text-xs">
                            <Icon
                              icon="lucide:alert-triangle"
                              className="size-3"
                              aria-hidden
                            />
                            {nf.format(c.failedCount)} failed
                          </span>
                        ) : null}
                      </TableCell>
                      <TableCell className="hidden text-sm lg:table-cell">
                        <WhatsAppChannel
                          name={c.channel?.name}
                          className="max-w-44"
                        />
                      </TableCell>
                      <TableCell className="hidden text-sm tabular-nums md:table-cell">
                        {formatWib(c.createdAt)}
                      </TableCell>
                      <TableCell className="text-right">
                        <RowActions
                          campaign={c}
                          onAction={(action) =>
                            setActionTarget({ campaign: c, action })
                          }
                        />
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>

          {!isLoading && filtered.length > 0 ? (
            <div className="flex items-center justify-between gap-3 text-sm">
              <span className="text-muted-foreground tabular-nums">
                {totalPages > 1
                  ? `Page ${currentPage} of ${totalPages} · `
                  : ""}
                {nf.format(filtered.length)}{" "}
                {filtered.length === 1 ? "campaign" : "campaigns"}
              </span>
              {totalPages > 1 ? (
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={currentPage <= 1}
                    onClick={() => setPage(currentPage - 1)}
                  >
                    Previous
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={currentPage >= totalPages}
                    onClick={() => setPage(currentPage + 1)}
                  >
                    Next
                  </Button>
                </div>
              ) : null}
            </div>
          ) : null}
        </>
      )}

      <CampaignActionDialog
        target={actionTarget}
        onClose={() => setActionTarget(null)}
      />
    </section>
  );
}

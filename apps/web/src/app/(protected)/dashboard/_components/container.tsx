"use client";

import Link from "next/link";
import { useState } from "react";
import { formatDistanceToNowStrict } from "date-fns";
import { Icon } from "@iconify/react";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/empty-state";
import { ErrorState } from "@/components/error-state";
import { StatCard } from "@/components/analytics/stat-card";
import { SectionCard } from "@/components/analytics/section-card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/utils/classname";
import {
  useDashboardOverview,
  type DashboardOverview,
  type DashboardRange,
} from "../_api";
import VolumeChart from "./volume-chart";
import ChannelChart from "./channel-chart";

const RANGES: { value: DashboardRange; label: string }[] = [
  { value: "today", label: "Today" },
  { value: "7", label: "Last 7 days" },
  { value: "30", label: "Last 30 days" },
  { value: "90", label: "Last 90 days" },
  { value: "month", label: "This month" },
];

const STATUS: Record<string, { label: string; className: string }> = {
  AI_HANDLED: { label: "AI", className: "bg-primary/10 text-primary" },
  AGENT_HANDLED: { label: "Agent", className: "bg-info/10 text-info" },
  ESCALATED: {
    label: "Escalated",
    className: "bg-destructive/10 text-destructive",
  },
  RESOLVED: { label: "Resolved", className: "bg-muted text-muted-foreground" },
};

const nf = new Intl.NumberFormat("id-ID");

function chatHref(platform: string, conversationId: string) {
  return `/inbox?chat=${encodeURIComponent(conversationId)}`;
}

function ago(iso: string | null) {
  return iso
    ? formatDistanceToNowStrict(new Date(iso), { addSuffix: true })
    : "";
}

function PlatformIcon({ platform }: { platform: string }) {
  return platform === "INSTAGRAM" ? (
    <Icon
      icon="brand:instagram"
      className="size-3.5 shrink-0"
      aria-label="Instagram"
    />
  ) : (
    <Icon
      icon="logos:whatsapp-icon"
      className="size-3.5 shrink-0"
      aria-label="WhatsApp"
    />
  );
}

function ListSkeleton({ rows }: { rows: number }) {
  return (
    <div className="flex flex-col gap-4" aria-busy="true">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-center gap-3">
          <Skeleton className="size-9 rounded-full" />
          <div className="flex flex-1 flex-col gap-1.5">
            <Skeleton className="h-3.5 w-1/3" />
            <Skeleton className="h-3 w-2/3" />
          </div>
        </div>
      ))}
    </div>
  );
}

function RecentList({ items }: { items: DashboardOverview["recent"] }) {
  if (items.length === 0) {
    return (
      <EmptyState
        title="No conversations yet"
        description="New chats from WhatsApp and Instagram appear here."
        className="py-8"
      />
    );
  }
  return (
    <ul className="-mx-5 -my-2 flex flex-col">
      {items.map((c) => {
        const status = STATUS[c.status] ?? {
          label: c.status,
          className: "bg-muted text-muted-foreground",
        };
        const prefix =
          c.lastSender === "AI"
            ? "AI: "
            : c.lastSender === "AGENT"
              ? "You: "
              : "";
        return (
          <li key={c.conversationId}>
            <Link
              href={chatHref(c.platform, c.conversationId)}
              className="hover:bg-muted/50 focus-visible:bg-muted/50 flex items-center gap-3 px-5 py-2.5 transition-colors focus-visible:outline-none"
            >
              <span className="bg-muted flex size-9 shrink-0 items-center justify-center rounded-full text-sm font-semibold">
                {c.customerName.charAt(0).toUpperCase()}
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="flex items-center gap-1.5">
                  <span className="truncate text-sm font-medium">
                    {c.customerName}
                  </span>
                  <PlatformIcon platform={c.platform} />
                </span>
                <span className="text-muted-foreground truncate text-xs">
                  {prefix}
                  {c.lastMessage || "—"}
                </span>
              </span>
              <span className="flex shrink-0 flex-col items-end gap-1">
                <span className="text-muted-foreground text-[11px]">
                  {ago(c.at)}
                </span>
                <span
                  className={cn(
                    "rounded px-1.5 py-0.5 text-[10px] font-semibold",
                    status.className,
                  )}
                >
                  {status.label}
                </span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function EscalationList({
  items,
  total,
}: {
  items: DashboardOverview["escalations"];
  total: number;
}) {
  if (items.length === 0) {
    return (
      <EmptyState
        icon={
          <Icon
            icon="lucide:check-circle-2"
            className="text-primary size-9"
            aria-hidden
          />
        }
        title="All clear"
        description="No chat is waiting for an admin."
        className="py-8"
      />
    );
  }
  return (
    <div className="flex flex-col gap-3">
      <ul className="-mx-5 -my-2 flex flex-col">
        {items.map((e) => (
          <li key={e.conversationId}>
            <Link
              href={chatHref(e.platform, e.conversationId)}
              className="hover:bg-muted/50 focus-visible:bg-muted/50 flex flex-col gap-1 px-5 py-2.5 transition-colors focus-visible:outline-none"
            >
              <span className="flex items-center gap-1.5">
                <span className="truncate text-sm font-medium">
                  {e.customerName}
                </span>
                <PlatformIcon platform={e.platform} />
                <span className="text-muted-foreground ml-auto shrink-0 text-[11px]">
                  {ago(e.at)}
                </span>
              </span>
              <span className="text-muted-foreground line-clamp-2 text-xs">
                {e.reason || "Handed over by the AI"}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {total > items.length ? (
        <span className="text-muted-foreground text-xs">
          +{total - items.length} more in the inbox
        </span>
      ) : null}
    </div>
  );
}

export default function Container() {
  const [range, setRange] = useState<DashboardRange>("30");
  const { data, isLoading, isError, isFetching, isPlaceholderData, refetch } =
    useDashboardOverview(range);
  const loading = isLoading && !data;
  const k = data?.kpis;

  return (
    <section className="flex w-full flex-col gap-6">
      <PageHeader
        title="Dashboard"
        description="How customers are reaching you, and how the AI and your team are keeping up."
        actions={
          <div className="flex items-center gap-3">
            {isFetching && data ? (
              <span
                className="text-muted-foreground hidden items-center gap-1.5 text-xs sm:inline-flex"
                role="status"
              >
                <Icon
                  icon="lucide:loader-2"
                  className="size-3.5 animate-spin"
                  aria-hidden
                />
                {isPlaceholderData ? "Refreshing…" : "Updating…"}
              </span>
            ) : null}
            <Select
              value={range}
              onValueChange={(v) => setRange(v as DashboardRange)}
            >
              <SelectTrigger className="h-9 w-[160px]" aria-label="Period">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {RANGES.map((r) => (
                  <SelectItem key={r.value} value={r.value}>
                    {r.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        }
        className="pb-0"
      />

      {isError && !data ? (
        <div className="bg-card rounded-xl border">
          <ErrorState
            description="The dashboard couldn't load. Check your connection and try again."
            onRetry={() => refetch()}
          />
        </div>
      ) : (
        <>
          {isError ? (
            <div
              className="border-destructive/30 bg-destructive/5 flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm"
              role="alert"
            >
              <span>
                Couldn&apos;t refresh — showing the last loaded numbers.
              </span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => refetch()}
                disabled={isFetching}
              >
                Retry
              </Button>
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Customer messages"
              icon="lucide:message-square"
              loading={loading}
              value={k?.incomingMessages ?? 0}
              resetKey={data?.range}
              hint={`across ${nf.format(k?.activeConversations ?? 0)} active chats`}
            />
            <StatCard
              label="AI replies"
              icon="lucide:bot"
              loading={loading}
              value={k?.aiReplies ?? 0}
              resetKey={data?.range}
              badge={`${k?.aiReplyShare ?? 0}%`}
              hint="of all replies, sent by the AI agent"
            />
            <StatCard
              label="Agent replies"
              icon="lucide:headset"
              loading={loading}
              value={k?.agentReplies ?? 0}
              resetKey={data?.range}
              badge={`${k?.agentReplyShare ?? 0}%`}
              hint="of all replies, sent by your team"
            />
            <StatCard
              label="Open escalations"
              icon="lucide:alert-circle"
              loading={loading}
              value={k?.openEscalations ?? 0}
              resetKey={data?.range}
              tone={(k?.openEscalations ?? 0) > 0 ? "attention" : "default"}
              hint="waiting for an admin right now"
            />
          </div>

          <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
            <SectionCard
              title="Message volume"
              description="Per day, WIB"
              className="xl:col-span-2"
            >
              {loading ? (
                <Skeleton className="h-[300px] w-full" />
              ) : (
                <VolumeChart data={data?.trend ?? []} />
              )}
            </SectionCard>
            <SectionCard
              title="Chats by channel"
              description="Conversations with activity in this period"
            >
              {loading ? (
                <Skeleton className="h-[300px] w-full" />
              ) : data?.platforms.length ? (
                <ChannelChart data={data.platforms} />
              ) : (
                <EmptyState
                  title="No activity"
                  description="No chats in this period."
                  className="py-8"
                />
              )}
            </SectionCard>
          </div>

          <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
            <SectionCard
              title="Needs attention"
              description="Escalated chats waiting for an admin"
              action={
                <Button
                  asChild
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-xs"
                >
                  <Link href="/whatsapp">Open inbox</Link>
                </Button>
              }
            >
              {loading ? (
                <ListSkeleton rows={4} />
              ) : (
                <EscalationList
                  items={data?.escalations ?? []}
                  total={k?.openEscalations ?? 0}
                />
              )}
            </SectionCard>
            <SectionCard
              title="Recent conversations"
              description="Latest activity across channels"
              className="xl:col-span-2"
            >
              {loading ? (
                <ListSkeleton rows={6} />
              ) : (
                <RecentList items={data?.recent ?? []} />
              )}
            </SectionCard>
          </div>
        </>
      )}
    </section>
  );
}

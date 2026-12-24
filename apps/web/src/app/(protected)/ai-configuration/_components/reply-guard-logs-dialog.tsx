"use client";

import { Icon } from "@iconify/react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/empty-state";
import { ErrorState } from "@/components/error-state";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { PLATFORM_META, type TPlatform } from "@/constants/platforms";
import { cn } from "@/utils/classname";
import {
  useGetReplyGuardLogs,
  type ReplyGuardVerdict,
} from "../../accounts/_api";

export type GuardLogChannel = { id: string; name: string; type?: TPlatform };

const VERDICT: Record<
  ReplyGuardVerdict,
  { label: string; icon: string; tone: string }
> = {
  answer: {
    label: "Answered",
    icon: "lucide:check",
    tone: "bg-success/10 text-success",
  },
  off_topic: {
    label: "Off-topic",
    icon: "lucide:circle-slash",
    tone: "bg-warning/10 text-warning",
  },
  no_knowledge: {
    label: "No knowledge",
    icon: "lucide:book-x",
    tone: "bg-warning/10 text-warning",
  },
  no_answer: {
    label: "AI had no answer",
    icon: "lucide:message-circle-x",
    tone: "bg-warning/10 text-warning",
  },
  unavailable: {
    label: "Check failed",
    icon: "lucide:alert-triangle",
    tone: "bg-muted text-muted-foreground",
  },
};

// What the guard silences once the channel is switched to Active.
const SILENCING: ReplyGuardVerdict[] = [
  "off_topic",
  "no_knowledge",
  "no_answer",
];

function formatWib(iso: string) {
  return new Date(iso).toLocaleString("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

function LogSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-busy="true">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="flex flex-col gap-1.5 rounded-xl border px-4 py-3"
          >
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-7 w-12" />
          </div>
        ))}
      </div>
      <div className="flex flex-col gap-3 rounded-xl border p-4">
        {[0, 1, 2, 3, 4].map((row) => (
          <div key={row} className="flex items-center gap-4">
            <Skeleton className="h-4 w-20" />
            <Skeleton className="h-4 flex-1" />
            <Skeleton className="h-5 w-24" />
          </div>
        ))}
      </div>
    </div>
  );
}

function Figure({
  label,
  value,
  hint,
}: {
  label: string;
  value: number;
  hint?: string;
}) {
  return (
    <div className="flex flex-col gap-1 rounded-xl border px-4 py-3">
      <span className="text-muted-foreground text-xs">{label}</span>
      <span className="text-2xl font-semibold tabular-nums">{value}</span>
      {hint ? (
        <span className="text-muted-foreground text-xs">{hint}</span>
      ) : null}
    </div>
  );
}

type ReplyGuardLogsDialogProps = {
  channel: GuardLogChannel | null;
  onOpenChange: (open: boolean) => void;
};

export function ReplyGuardLogsDialog({
  channel,
  onOpenChange,
}: ReplyGuardLogsDialogProps) {
  const { data, isLoading, isError, isFetching, refetch } =
    useGetReplyGuardLogs(channel?.id ?? null);
  const summary = data?.summary;
  const days = data?.windowDays ?? 7;
  const wouldSilence = summary
    ? SILENCING.reduce((sum, verdict) => sum + summary[verdict], 0)
    : 0;
  const logo = channel?.type ? PLATFORM_META[channel.type].logo : null;

  return (
    <Dialog open={!!channel} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90vh] max-w-3xl flex-col gap-5">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            {logo ? (
              <Icon icon={logo} className="size-4 shrink-0" aria-hidden />
            ) : null}
            Knowledge guard log · {channel?.name}
          </DialogTitle>
          <DialogDescription className="text-xs">
            Every AI decision from the last {days} days. Review it before
            switching this channel to Active.
          </DialogDescription>
        </DialogHeader>

        {isError && data ? (
          <div
            className="border-destructive/30 bg-destructive/5 flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm"
            role="alert"
          >
            <span>
              Couldn&apos;t refresh the log. Showing the last loaded decisions.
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

        {isLoading ? (
          <LogSkeleton />
        ) : isError && !data ? (
          <ErrorState
            title="Couldn't load the log"
            description="Decisions are still being recorded. Try again in a moment."
            onRetry={() => refetch()}
            retryLabel={isFetching ? "Retrying…" : "Retry"}
            className="py-8"
          />
        ) : !summary || summary.total === 0 ? (
          <EmptyState
            icon={
              <Icon
                icon="lucide:shield-check"
                className="size-10"
                aria-hidden
              />
            }
            title="Nothing logged yet"
            description={`No decisions in the last ${days} days. One is logged each time a customer message reaches the AI on a Shadow or Active channel.`}
            className="py-8"
          />
        ) : (
          <div
            className={cn(
              "flex min-h-0 flex-col gap-4 transition-opacity",
              isFetching && "opacity-70",
            )}
            aria-busy={isFetching}
          >
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <Figure label="Messages checked" value={summary.total} />
              <Figure
                label="No AI reply in Active"
                value={wouldSilence}
                hint="off-topic, no knowledge or no answer"
              />
              <Figure
                label="Actually silenced"
                value={summary.silenced}
                hint="while the guard was Active"
              />
            </div>

            <ul
              className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 text-xs"
              aria-label="Decisions by type"
            >
              {(Object.keys(VERDICT) as ReplyGuardVerdict[]).map((verdict) => (
                <li key={verdict} className="tabular-nums">
                  {VERDICT[verdict].label}:{" "}
                  <span className="text-foreground font-medium">
                    {summary[verdict]}
                  </span>
                </li>
              ))}
            </ul>

            <div className="min-h-0 overflow-auto rounded-xl border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="whitespace-nowrap">
                      Time (WIB)
                    </TableHead>
                    <TableHead>Message</TableHead>
                    <TableHead>Decision</TableHead>
                    <TableHead className="hidden sm:table-cell">
                      Intent
                    </TableHead>
                    <TableHead className="text-right">Relevance</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.entries.map((entry) => {
                    const verdict = VERDICT[entry.verdict];
                    return (
                      <TableRow key={entry.id}>
                        <TableCell className="text-muted-foreground text-xs whitespace-nowrap tabular-nums">
                          {formatWib(entry.createdAt)}
                        </TableCell>
                        <TableCell className="max-w-70">
                          {entry.message ? (
                            <p className="line-clamp-2 text-sm">
                              {entry.message}
                            </p>
                          ) : (
                            <span className="text-muted-foreground text-xs italic">
                              No text (image)
                            </span>
                          )}
                        </TableCell>
                        <TableCell>
                          <span
                            className={cn(
                              "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium whitespace-nowrap",
                              verdict?.tone ?? "bg-muted text-muted-foreground",
                            )}
                          >
                            <Icon
                              icon={verdict?.icon ?? "lucide:circle"}
                              className="size-3"
                              aria-hidden
                            />
                            {verdict?.label ?? entry.verdict}
                          </span>
                          {entry.silenced ? (
                            <span className="text-muted-foreground mt-1 flex items-center gap-1 text-xs">
                              <Icon
                                icon="lucide:volume-x"
                                className="size-3"
                                aria-hidden
                              />
                              Silenced
                            </span>
                          ) : null}
                        </TableCell>
                        <TableCell className="text-muted-foreground hidden text-xs sm:table-cell">
                          {entry.intent ?? "—"}
                        </TableCell>
                        <TableCell className="text-right text-xs tabular-nums">
                          {entry.topScore === null ? (
                            <span className="text-muted-foreground">—</span>
                          ) : (
                            entry.topScore.toFixed(2)
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
            {data.entries.length < summary.total ? (
              <p className="text-muted-foreground text-xs tabular-nums">
                Showing the latest {data.entries.length} of {summary.total}{" "}
                decisions.
              </p>
            ) : null}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

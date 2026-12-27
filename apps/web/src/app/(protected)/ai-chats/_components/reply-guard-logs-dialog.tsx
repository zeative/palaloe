"use client";

import { Icon } from "@/components/icon";
import {
  Status,
  type TStatusShape,
  type TStatusTone,
} from "@/components/status";
import { Time } from "@/components/time";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/empty-state";
import { ErrorState } from "@/components/error-state";
import {
  Dialog,
  DialogContent,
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
import { nf, plural } from "@/utils/format";
import {
  useGetReplyGuardLogs,
  type ReplyGuardVerdict,
} from "../../accounts/_api";

export type GuardLogChannel = { id: string; name: string; type?: TPlatform };

const VERDICT: Record<
  ReplyGuardVerdict,
  { label: string; shape: TStatusShape; tone?: TStatusTone }
> = {
  answer: { label: "Answered", shape: "done" },
  off_topic: { label: "Off topic", shape: "off" },
  no_knowledge: { label: "Not covered", shape: "off" },
  no_answer: { label: "No answer", shape: "off" },
  unavailable: { label: "Check failed", shape: "failed", tone: "neutral" },
};

// What the guard silences once the channel is switched to Active.
const SILENCING: ReplyGuardVerdict[] = [
  "off_topic",
  "no_knowledge",
  "no_answer",
];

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
      <DialogContent
        aria-describedby={undefined}
        className="flex max-h-[85vh] max-w-3xl flex-col"
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {logo ? (
              <Icon icon={logo} className="size-4 shrink-0" aria-hidden />
            ) : null}
            {channel?.name}, last {days} days
          </DialogTitle>
        </DialogHeader>

        {isLoading ? (
          <Skeleton className="h-64 rounded-lg" />
        ) : isError && !data ? (
          <ErrorState
            title="Couldn't load the log"
            onRetry={() => void refetch()}
          />
        ) : !summary || summary.total === 0 ? (
          <EmptyState
            icon={<Icon icon="solar:shield-check-bold-duotone" aria-hidden />}
            title="Nothing logged yet"
          />
        ) : (
          <div
            className={cn(
              "flex min-h-0 flex-col gap-3 transition-opacity",
              isFetching && "opacity-70",
            )}
            aria-busy={isFetching}
          >
            <p className="text-muted-foreground text-sm">
              {plural(summary.total, "message")}, {nf.format(wouldSilence)} it
              would leave to your team
            </p>
            <div className="min-h-0 overflow-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead>Message</TableHead>
                    <TableHead>Decision</TableHead>
                    <TableHead className="text-right">Match</TableHead>
                    <TableHead className="text-right">When</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.entries.map((entry) => {
                    const { label, ...look } = VERDICT[entry.verdict] ?? {
                      label: entry.verdict,
                      shape: "off" as const,
                    };
                    return (
                      <TableRow key={entry.id}>
                        <TableCell className="max-w-72 truncate">
                          {entry.message || (
                            <span className="text-subtle-foreground">
                              A picture
                            </span>
                          )}
                        </TableCell>
                        <TableCell>
                          <Status {...look}>{label}</Status>
                        </TableCell>
                        <TableCell className="text-muted-foreground text-right tabular-nums">
                          {entry.topScore === null
                            ? "—"
                            : `${Math.round(entry.topScore * 100)}%`}
                        </TableCell>
                        <TableCell className="text-muted-foreground text-right">
                          <Time value={entry.createdAt} />
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

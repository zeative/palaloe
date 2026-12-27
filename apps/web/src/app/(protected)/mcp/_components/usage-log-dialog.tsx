"use client";

import { useState } from "react";
import { Icon } from "@/components/icon";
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
import { cn } from "@/utils/classname";
import { useGetMcpKeyLogs, type McpKey, type McpUsageLog } from "../_api";

function formatWib(iso: string) {
  return new Date(iso).toLocaleString("en-GB", {
    timeZone: "Asia/Jakarta",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

// The dataset (or range/batch) is what an admin scans for, so it gets pulled out of the raw arguments.
function subjectOf(log: McpUsageLog): string | null {
  const args = log.arguments ?? {};
  const parts = [
    args.dataset,
    args.range && `range ${args.range}`,
    args.batch && `batch ${args.batch}`,
  ].filter(Boolean);
  return parts.length ? parts.join(" · ") : null;
}

function LogSkeleton() {
  return (
    <div className="flex flex-col gap-3 rounded-xl border p-4" aria-busy="true">
      {[0, 1, 2, 3, 4, 5].map((row) => (
        <div key={row} className="flex items-center gap-4">
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-4 flex-1" />
          <Skeleton className="h-5 w-14" />
          <Skeleton className="h-4 w-12" />
        </div>
      ))}
    </div>
  );
}

function Figure({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone?: string;
}) {
  return (
    <div className="flex flex-col gap-1 rounded-xl border px-4 py-3">
      <span className="text-muted-foreground text-xs">{label}</span>
      <span className={cn("text-2xl font-semibold tabular-nums", tone)}>
        {value}
      </span>
    </div>
  );
}

function LogBody({ apiKey }: { apiKey: McpKey }) {
  const [page, setPage] = useState(1);
  const { data, isLoading, isError, isFetching, refetch } = useGetMcpKeyLogs(
    apiKey.id,
    page,
  );
  const content = data?.content;

  if (isLoading) return <LogSkeleton />;
  if (isError && !content) {
    return (
      <ErrorState
        title="Couldn't load the usage log"
        description="Calls are still being recorded. Try again in a moment."
        onRetry={() => refetch()}
        retryLabel={isFetching ? "Retrying…" : "Retry"}
        className="py-8"
      />
    );
  }
  if (!content || content.totalData === 0) {
    return (
      <EmptyState
        icon={
          <Icon
            icon="solar:pulse-bold-duotone"
            className="size-10"
            aria-hidden
          />
        }
        title="No calls yet"
        description="Every tool call made with this key shows up here, including failed ones."
        className="py-8"
      />
    );
  }

  return (
    <div
      className={cn(
        "flex min-h-0 flex-col gap-4 transition-opacity",
        isFetching && "opacity-70",
      )}
      aria-busy={isFetching}
    >
      {isError ? (
        <div
          className="border-destructive/30 bg-destructive/5 flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm"
          role="alert"
        >
          <span>
            Couldn&apos;t refresh the log. Showing the last loaded calls.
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

      <div className="grid grid-cols-2 gap-3">
        <Figure label="Calls, last 7 days" value={apiKey.usage.calls7d} />
        <Figure
          label="Failed, last 7 days"
          value={apiKey.usage.errors7d}
          tone={apiKey.usage.errors7d > 0 ? "text-warning" : undefined}
        />
      </div>

      <div className="min-h-0 overflow-auto rounded-xl border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="whitespace-nowrap">Time (WIB)</TableHead>
              <TableHead>Tool</TableHead>
              <TableHead>Result</TableHead>
              <TableHead className="text-right">Rows</TableHead>
              <TableHead className="hidden text-right sm:table-cell">
                Duration
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {content.entries.map((log) => {
              const ok = log.status === "OK";
              const subject = subjectOf(log);
              return (
                <TableRow key={log.id}>
                  <TableCell className="text-muted-foreground text-xs whitespace-nowrap tabular-nums">
                    {formatWib(log.createdAt)}
                  </TableCell>
                  <TableCell className="max-w-64">
                    <span className="font-mono text-xs">{log.tool}</span>
                    {subject ? (
                      <p className="text-muted-foreground truncate text-xs">
                        {String(subject)}
                      </p>
                    ) : null}
                  </TableCell>
                  <TableCell className="max-w-64">
                    <span
                      className={cn(
                        "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium whitespace-nowrap",
                        ok
                          ? "bg-success/10 text-success"
                          : "bg-destructive/10 text-destructive",
                      )}
                    >
                      <Icon
                        icon={ok ? "solar:check-linear" : "solar:close-linear"}
                        className="size-3"
                        aria-hidden
                      />
                      {ok ? "OK" : "Failed"}
                    </span>
                    {log.errorMessage ? (
                      <p className="text-muted-foreground mt-1 line-clamp-2 text-xs">
                        {log.errorMessage}
                      </p>
                    ) : null}
                  </TableCell>
                  <TableCell className="text-right text-xs tabular-nums">
                    {log.rowCount ?? (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell className="text-muted-foreground hidden text-right text-xs tabular-nums sm:table-cell">
                    {log.durationMs} ms
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      <div className="flex items-center justify-between gap-3">
        <p className="text-muted-foreground text-xs tabular-nums">
          Page {page} of {content.totalPage} · {content.totalData} calls
        </p>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setPage((p) => p - 1)}
            disabled={page <= 1 || isFetching}
          >
            <Icon
              icon="solar:alt-arrow-left-linear"
              className="size-4"
              aria-hidden
            />
            Newer
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setPage((p) => p + 1)}
            disabled={page >= content.totalPage || isFetching}
          >
            Older
            <Icon
              icon="solar:alt-arrow-right-linear"
              className="size-4"
              aria-hidden
            />
          </Button>
        </div>
      </div>
    </div>
  );
}

export function UsageLogDialog({
  apiKey,
  onClose,
}: {
  apiKey: McpKey | null;
  onClose: () => void;
}) {
  return (
    <Dialog open={!!apiKey} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex max-h-[90vh] flex-col gap-5 sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="text-base">
            Usage log · {apiKey?.name}
          </DialogTitle>
          <DialogDescription className="text-xs">
            Every tool call made with this key, newest first. Arguments are kept
            for auditing.
          </DialogDescription>
        </DialogHeader>
        {apiKey ? <LogBody key={apiKey.id} apiKey={apiKey} /> : null}
      </DialogContent>
    </Dialog>
  );
}

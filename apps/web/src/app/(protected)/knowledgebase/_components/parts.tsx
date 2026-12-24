"use client";

import { Icon } from "@iconify/react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/utils/classname";
import type { VectorStatus } from "./api";

export const STATUS_META: Record<
  VectorStatus,
  { label: string; icon: string; tone: string }
> = {
  INDEXED: {
    label: "Indexed",
    icon: "lucide:circle-check",
    tone: "bg-success/10 text-success",
  },
  PENDING: {
    label: "Indexing",
    icon: "lucide:loader-2",
    tone: "bg-warning/10 text-warning",
  },
  FAILED: {
    label: "Failed",
    icon: "lucide:circle-alert",
    tone: "bg-destructive/10 text-destructive",
  },
  DISABLED: {
    label: "Not used by AI",
    icon: "lucide:circle-off",
    tone: "bg-muted text-muted-foreground",
  },
};

export function StatusBadge({ status }: { status: VectorStatus }) {
  const meta = STATUS_META[status];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium",
        meta.tone,
      )}
    >
      <Icon
        icon={meta.icon}
        className={cn(
          "size-3",
          status === "PENDING" && "motion-safe:animate-spin",
        )}
        aria-hidden
      />
      {meta.label}
    </span>
  );
}

export function InactiveTag() {
  return (
    <span className="bg-muted text-muted-foreground inline-flex shrink-0 items-center rounded-md px-1.5 py-0.5 text-xs font-medium">
      Inactive
    </span>
  );
}

const STATUS_VALUES: VectorStatus[] = [
  "INDEXED",
  "PENDING",
  "FAILED",
  "DISABLED",
];

// Page, search and status live in the URL so a filtered list survives reloads and can be shared.
export function useListParams() {
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();

  const page = Math.max(1, Number.parseInt(sp.get("page") ?? "", 10) || 1);
  const search = sp.get("q")?.trim() ?? "";
  const rawStatus = sp.get("status") as VectorStatus | null;
  const status =
    rawStatus && STATUS_VALUES.includes(rawStatus) ? rawStatus : null;

  const update = useCallback(
    (patch: {
      page?: number;
      search?: string;
      status?: VectorStatus | null;
    }) => {
      const next = new URLSearchParams(sp.toString());
      const put = (key: string, value: string | null) =>
        value ? next.set(key, value) : next.delete(key);
      if ("search" in patch) put("q", patch.search?.trim() || null);
      if ("status" in patch) put("status", patch.status ?? null);
      // Any filter change goes back to page 1.
      const nextPage = patch.page ?? 1;
      put("page", nextPage > 1 ? String(nextPage) : null);
      const qs = next.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [sp, router, pathname],
  );

  return { page, search, status, update };
}

export function ListToolbar({
  search,
  status,
  onSearch,
  onStatus,
  searchPlaceholder,
  searchLabel,
  children,
}: {
  search: string;
  status: VectorStatus | null;
  onSearch: (value: string) => void;
  onStatus: (value: VectorStatus | null) => void;
  searchPlaceholder: string;
  searchLabel: string;
  children?: React.ReactNode;
}) {
  const [input, setInput] = useState(search);
  const [syncedSearch, setSyncedSearch] = useState(search);

  // Follow URL changes made elsewhere (clear filters, back/forward) without clobbering what's being typed.
  if (search !== syncedSearch) {
    setSyncedSearch(search);
    if (input.trim() !== search) setInput(search);
  }

  useEffect(() => {
    if (input.trim() === search) return;
    const timer = setTimeout(() => onSearch(input), 350);
    return () => clearTimeout(timer);
  }, [input, search, onSearch]);

  return (
    <div className="flex flex-col gap-3 md:flex-row md:items-center">
      <div className="relative md:w-72">
        <Icon
          icon="lucide:search"
          className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
          aria-hidden
        />
        <Input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={searchPlaceholder}
          aria-label={searchLabel}
          className="h-9 pl-9"
        />
      </div>
      <Select
        value={status ?? "ALL"}
        onValueChange={(v) =>
          onStatus(v === "ALL" ? null : (v as VectorStatus))
        }
      >
        <SelectTrigger className="h-9 md:w-44" aria-label="Indexing status">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="ALL">All statuses</SelectItem>
          {STATUS_VALUES.map((s) => (
            <SelectItem key={s} value={s}>
              {STATUS_META[s].label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <div className="flex items-center gap-3 md:ml-auto">{children}</div>
    </div>
  );
}

export function ListStatus({
  isFetching,
  isLoading,
  pendingCount,
  total,
  noun,
}: {
  isFetching: boolean;
  isLoading: boolean;
  pendingCount: number;
  total: number | null;
  noun: [string, string];
}) {
  return (
    <>
      {pendingCount > 0 ? (
        <span
          className="text-muted-foreground inline-flex items-center gap-1.5 text-xs"
          role="status"
        >
          <Icon
            icon="lucide:loader-2"
            className="size-3.5 motion-safe:animate-spin"
            aria-hidden
          />
          Indexing {pendingCount} on this page…
        </span>
      ) : isFetching && !isLoading ? (
        <span
          className="text-muted-foreground inline-flex items-center gap-1.5 text-xs"
          role="status"
        >
          <Icon
            icon="lucide:loader-2"
            className="size-3.5 motion-safe:animate-spin"
            aria-hidden
          />
          Updating…
        </span>
      ) : null}
      {total !== null ? (
        <span className="text-muted-foreground text-xs tabular-nums">
          {total} {total === 1 ? noun[0] : noun[1]}
        </span>
      ) : null}
    </>
  );
}

export function RefreshErrorBanner({
  label,
  onRetry,
  retrying,
}: {
  label: string;
  onRetry: () => void;
  retrying: boolean;
}) {
  return (
    <div
      className="border-destructive/30 bg-destructive/5 flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm"
      role="alert"
    >
      <span>Couldn&apos;t refresh {label}. Showing the last loaded list.</span>
      <Button variant="outline" size="sm" onClick={onRetry} disabled={retrying}>
        {retrying ? "Retrying…" : "Retry"}
      </Button>
    </div>
  );
}

export function Pagination({
  page,
  totalPage,
  totalData,
  noun,
  disabled,
  onPage,
}: {
  page: number;
  totalPage: number;
  totalData: number;
  noun: string;
  disabled: boolean;
  onPage: (page: number) => void;
}) {
  if (totalPage <= 1) return null;
  return (
    <div className="flex items-center justify-between gap-3 text-sm">
      <span className="text-muted-foreground tabular-nums">
        Page {page} of {totalPage} · {totalData} {noun}
      </span>
      <div className="flex gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={page <= 1 || disabled}
          onClick={() => onPage(page - 1)}
        >
          Previous
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={page >= totalPage || disabled}
          onClick={() => onPage(page + 1)}
        >
          Next
        </Button>
      </div>
    </div>
  );
}

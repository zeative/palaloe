"use client";

import { Icon } from "@/components/icon";
import { TryKnowledge } from "@/components/try-knowledge";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useAiOff } from "@/components/onboarding/ai-off-notice";
import { SearchField } from "@/components/filters";
import { RowMenu } from "@/components/list";
import {
  Status,
  type TStatusShape,
  type TStatusTone,
} from "@/components/status";
import {
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { nameOf, type KnowledgeActions } from "./actions";
import type { KnowledgeEntry, VectorStatus } from "./api";
import { inWords, t } from "@/i18n";

export const STATUS_META = inWords(
  (): Record<
    VectorStatus,
    { label: string; shape: TStatusShape; tone?: TStatusTone }
  > => ({
    INDEXED: { label: t("Ready"), shape: "done" },
    PENDING: { label: t("Reading"), shape: "running" },
    FAILED: { label: t("Failed"), shape: "failed" },
    DISABLED: { label: t("Off"), shape: "off" },
  }),
);

export function EntryStatus({ status }: { status: VectorStatus }) {
  const { label, ...look } = STATUS_META()[status];
  return <Status {...look}>{label}</Status>;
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
      // Only says that a new one was asked for.
      next.delete("new");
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

/** Search and status, for documents and FAQs alike. */
export function ListToolbar({
  search,
  status,
  onSearch,
  onStatus,
  label,
}: {
  search: string;
  status: VectorStatus | null;
  onSearch: (value: string) => void;
  onStatus: (value: VectorStatus | null) => void;
  label: string;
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
    <>
      <SearchField
        value={input}
        onChange={setInput}
        placeholder={label}
        label={label}
      />
      <Select
        value={status ?? "ALL"}
        onValueChange={(value) =>
          onStatus(value === "ALL" ? null : (value as VectorStatus))
        }
      >
        <SelectTrigger
          aria-label={t("Status")}
          className="hover:bg-accent/60 h-8 w-fit shrink-0 gap-1.5 border-transparent bg-transparent px-2.5 shadow-none max-md:-mr-2.5"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent align="end">
          <SelectItem value="ALL">{t("All")}</SelectItem>
          {STATUS_VALUES.map((value) => (
            <SelectItem key={value} value={value}>
              {STATUS_META()[value].label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </>
  );
}

/** What can be done with one entry. */
export function EntryMenu({
  entry,
  actions,
  onEdit,
}: {
  entry: KnowledgeEntry;
  actions: KnowledgeActions;
  onEdit: () => void;
}) {
  const aiOff = useAiOff();
  return (
    <RowMenu label={t("More actions for {name}", { name: nameOf(entry) })}>
      <DropdownMenuItem onSelect={onEdit}>
        <Icon icon="solar:pen-linear" className="size-4" aria-hidden />
        {t("Edit")}
      </DropdownMenuItem>
      {entry.vectorStatus !== "PENDING" && !aiOff ? (
        <DropdownMenuItem
          onSelect={() => actions.reindex(entry)}
          disabled={actions.isReindexing(entry.id)}
        >
          <Icon icon="solar:refresh-linear" className="size-4" aria-hidden />
          {t("Read again")}
        </DropdownMenuItem>
      ) : null}
      <DropdownMenuSeparator />
      <DropdownMenuItem
        className="text-destructive focus:text-destructive"
        onSelect={() => actions.askDelete(entry)}
      >
        <Icon
          icon="solar:trash-bin-minimalistic-linear"
          className="size-4"
          aria-hidden
        />
        {t("Delete")}
      </DropdownMenuItem>
    </RowMenu>
  );
}

/** "Read all again", in the page's own menu: rarely needed, so not a button. */
export function PageMenu({ actions }: { actions: KnowledgeActions }) {
  const [trying, setTrying] = useState(false);
  const aiOff = useAiOff();
  return (
    <>
      <RowMenu label={t("More actions")}>
        <DropdownMenuItem onSelect={() => setTrying(true)}>
          <Icon icon="solar:magnifier-linear" className="size-4" aria-hidden />
          {t("Try a question")}
        </DropdownMenuItem>
        {aiOff ? null : (
          <DropdownMenuItem onSelect={actions.askReindexAll}>
            <Icon icon="solar:refresh-linear" className="size-4" aria-hidden />
            {t("Read all again")}
          </DropdownMenuItem>
        )}
      </RowMenu>
      {trying ? <TryKnowledge onClose={() => setTrying(false)} /> : null}
    </>
  );
}

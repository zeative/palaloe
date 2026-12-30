"use client";

import { AddButton } from "@/components/add-button";
import { Icon } from "@/components/icon";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { EmptyState } from "@/components/empty-state";
import { ErrorState } from "@/components/error-state";
import { Pager } from "@/components/list";
import { AiOffNotice } from "@/components/onboarding/ai-off-notice";
import { Page, RefreshFailed } from "@/components/page";
import { placeOf } from "@/components/service";
import { StatusGlyph } from "@/components/status";
import { Skeleton } from "@/components/ui/skeleton";
import { t } from "@/i18n";
import { cn } from "@/utils/classname";
import {
  nameOf,
  useKnowledgeActions,
  type KnowledgeActions,
} from "../../_components/actions";
import { useKnowledgeList, type KnowledgeEntry } from "../../_components/api";
import {
  EntryMenu,
  ListToolbar,
  STATUS_META,
  PageMenu,
  useListParams,
} from "../../_components/parts";

const ROWS = 24;
const BASE = "/knowledgebase/documents";

/** A document as what it is: a sheet of paper with its own words on it. */
function Sheet({
  entry,
  actions,
}: {
  entry: KnowledgeEntry;
  actions: KnowledgeActions;
}) {
  const router = useRouter();
  const href = `${BASE}/${entry.id}`;
  const { label, shape } = STATUS_META()[entry.vectorStatus];
  return (
    <li className="group/row relative flex min-w-0 flex-col">
      <div
        aria-hidden
        className={cn(
          "bg-background relative aspect-[4/5] overflow-hidden rounded-lg px-4 pt-5 shadow-[0_0_0_1px_var(--border),0_1px_2px_rgb(0_0_0/6%)] transition-[translate,box-shadow] duration-(--duration-base) ease-(--ease-out) group-hover/row:-translate-y-0.5 group-hover/row:shadow-[0_0_0_1px_var(--input),0_10px_24px_-12px_rgb(0_0_0/22%)] motion-reduce:transition-none",
          !entry.isActive && "opacity-55",
        )}
      >
        <p className="font-display text-xs leading-4 font-bold tracking-[-0.01em]">
          {nameOf(entry)}
        </p>
        <p className="text-muted-foreground mt-2 [mask-image:linear-gradient(black_55%,transparent)] text-[0.5625rem] leading-[0.875rem] whitespace-pre-line">
          {entry.content.slice(0, 700)}
        </p>
      </div>
      <div className="mt-2.5 flex h-7 items-center gap-1.5">
        {entry.url ? (
          <span
            title={entry.readProblem ?? placeOf(entry.url)}
            className="text-subtle-foreground shrink-0"
          >
            <Icon
              icon={
                entry.readProblem
                  ? "solar:unlink-minimalistic-linear"
                  : "solar:global-linear"
              }
              className="size-3.5"
              aria-label={t("From the web")}
            />
          </span>
        ) : null}
        <Link
          href={href}
          className="min-w-0 flex-1 truncate text-sm font-medium after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-[color-mix(in_srgb,var(--ring)_50%,transparent)]"
        >
          {nameOf(entry)}
        </Link>
        {entry.vectorStatus === "INDEXED" ? null : (
          <span title={label} className="shrink-0">
            <StatusGlyph shape={shape} className="size-3.5" />
            <span className="sr-only">{label}</span>
          </span>
        )}
        <span className="relative z-10 -mr-1.5 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-focus-within/row:opacity-100 [@media(hover:hover)]:group-hover/row:opacity-100">
          <EntryMenu
            entry={entry}
            actions={actions}
            onEdit={() => router.push(href)}
          />
        </span>
      </div>
    </li>
  );
}

export default function DocumentsView() {
  const params = useListParams();
  const { page, search, status, update } = params;
  const { data, isLoading, isError, isFetching, isPlaceholderData, refetch } =
    useKnowledgeList({
      type: "DOCUMENT",
      page,
      rows: ROWS,
      search,
      status,
    });
  const actions = useKnowledgeActions("document");
  const entries = data?.entries ?? [];
  const filtered = !!search || !!status;

  // Deleting the last entry on a page leaves the URL pointing past the end.
  useEffect(() => {
    if (data && !isPlaceholderData && page > data.totalPage)
      update({ page: data.totalPage, search, status });
  }, [data, isPlaceholderData, page, search, status, update]);

  const isEmpty = !isLoading && !isError && entries.length === 0;

  return (
    <Page
      count={filtered ? undefined : data?.totalData}
      busy={isFetching && !isLoading}
      actions={
        <>
          <PageMenu actions={actions} />
          <AddButton href={`${BASE}/new`}>{t("New document")}</AddButton>
        </>
      }
      toolbar={
        isEmpty && !filtered ? null : (
          <ListToolbar
            search={search}
            status={status}
            onSearch={(v) => update({ search: v, status })}
            onStatus={(s) => update({ search, status: s })}
            label={t("Search documents")}
          />
        )
      }
    >
      <AiOffNotice />
      {isError && data ? (
        <RefreshFailed
          what={t("the documents")}
          onRetry={() => void refetch()}
          retrying={isFetching}
        />
      ) : null}
      {isError && !data ? (
        <ErrorState
          title={t("Couldn't load the documents")}
          onRetry={() => void refetch()}
        />
      ) : isEmpty && filtered ? (
        <EmptyState
          icon={
            <Icon
              icon="solar:minimalistic-magnifier-x-bold-duotone"
              aria-hidden
            />
          }
          title={t("Nothing matches")}
          action={{
            label: t("Clear filters"),
            onClick: () => update({ search: "", status: null }),
          }}
        />
      ) : isEmpty ? (
        <EmptyState
          icon={<Icon icon="solar:book-2-bold-duotone" aria-hidden />}
          title={t("Give the AI something to read")}
          action={{ label: t("New document"), href: `${BASE}/new` }}
        />
      ) : (
        <ul
          className={cn(
            "grid grid-cols-[repeat(auto-fill,minmax(10.5rem,1fr))] gap-x-8 gap-y-9 px-(--gutter) pt-6 pb-12 transition-opacity max-sm:gap-x-5",
            isPlaceholderData && "opacity-60",
          )}
          aria-busy={isFetching}
        >
          {isLoading
            ? Array.from({ length: 6 }, (_, i) => (
                <li key={i} className="flex flex-col gap-3">
                  <Skeleton className="aspect-[4/5] w-full rounded-lg" />
                  <Skeleton className="h-3.5 w-2/3" />
                </li>
              ))
            : entries.map((entry) => (
                <Sheet key={entry.id} entry={entry} actions={actions} />
              ))}
        </ul>
      )}
      {data ? (
        <Pager
          page={page}
          pages={data.totalPage}
          total={data.totalData}
          noun="documents"
          disabled={isPlaceholderData}
          onPage={(p) => update({ page: p, search, status })}
        />
      ) : null}

      {actions.dialogs}
    </Page>
  );
}

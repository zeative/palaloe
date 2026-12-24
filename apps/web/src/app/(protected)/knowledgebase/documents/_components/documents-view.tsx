"use client";

import { Icon } from "@iconify/react";
import { useEffect, useState } from "react";
import { EmptyState } from "@/components/empty-state";
import { ErrorState } from "@/components/error-state";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/utils/classname";
import {
  nameOf,
  useKnowledgeActions,
  type KnowledgeActions,
} from "../../_components/actions";
import {
  formatWib,
  useKnowledgeList,
  type KnowledgeEntry,
} from "../../_components/api";
import { DocumentDialog } from "../../_components/document-dialog";
import {
  InactiveTag,
  ListStatus,
  ListToolbar,
  Pagination,
  RefreshErrorBanner,
  StatusBadge,
  useListParams,
} from "../../_components/parts";

const ROWS = 12;
const GRID = "grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3";

function DocumentCard({
  doc,
  actions,
  onEdit,
}: {
  doc: KnowledgeEntry;
  actions: KnowledgeActions;
  onEdit: () => void;
}) {
  const reindexing = actions.isReindexing(doc.id);
  const pending = doc.vectorStatus === "PENDING";

  return (
    <article
      className={cn(
        "bg-card focus-within:ring-ring hover:border-foreground/20 relative flex h-full flex-col rounded-xl border shadow-sm transition-[border-color,box-shadow] focus-within:ring-2",
        actions.flashId === doc.id && "ring-primary/50 ring-2",
      )}
    >
      <div className="flex flex-1 flex-col gap-3 p-5">
        <div className="flex items-start gap-3">
          <div className="bg-muted text-muted-foreground flex size-9 shrink-0 items-center justify-center rounded-lg">
            <Icon icon="lucide:file-text" className="size-[18px]" aria-hidden />
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            {/* The title button covers the card, so clicking anywhere opens the editor. */}
            <button
              type="button"
              onClick={onEdit}
              className="truncate text-left text-sm font-semibold tracking-tight after:absolute after:inset-0 after:rounded-xl focus-visible:outline-none"
              title={doc.title}
            >
              {doc.title}
            </button>
            <span className="text-muted-foreground text-xs tabular-nums">
              {doc.content.length.toLocaleString("en-US")} characters
              {doc.vectorStatus === "INDEXED"
                ? ` · ${doc.chunkCount} ${doc.chunkCount === 1 ? "chunk" : "chunks"}`
                : ""}
            </span>
          </div>
          {!doc.isActive ? <InactiveTag /> : null}
        </div>

        {doc.content.trim() ? (
          <p className="text-muted-foreground line-clamp-3 text-sm leading-relaxed whitespace-pre-line">
            {doc.content.slice(0, 400)}
          </p>
        ) : (
          <p className="text-muted-foreground/70 text-sm italic">No content</p>
        )}

        {doc.vectorStatus === "FAILED" ? (
          <p className="bg-destructive/5 text-destructive flex gap-1.5 rounded-md px-2.5 py-2 text-xs">
            <Icon
              icon="lucide:circle-alert"
              className="mt-px size-3.5 shrink-0"
              aria-hidden
            />
            <span>
              Indexing failed, so the AI agent can&apos;t use this document.
              Re-index to try again.
            </span>
          </p>
        ) : null}
      </div>

      <div className="flex items-center justify-between gap-2 border-t px-5 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <StatusBadge status={doc.vectorStatus} />
          <span className="text-muted-foreground truncate text-xs tabular-nums">
            {formatWib(doc.updatedAt)}
          </span>
        </div>
        <div className="relative z-10 flex items-center gap-1">
          {!pending ? (
            <Button
              variant="ghost"
              size="xs"
              className="h-7 px-2 text-xs"
              onClick={() => actions.reindex(doc)}
              disabled={reindexing}
            >
              <Icon
                icon={reindexing ? "lucide:loader-2" : "lucide:refresh-cw"}
                className={cn("size-3.5", reindexing && "animate-spin")}
                aria-hidden
              />
              {reindexing ? "Starting…" : "Re-index"}
            </Button>
          ) : null}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="xs"
                className="size-7 p-0"
                aria-label={`More actions for ${nameOf(doc)}`}
              >
                <Icon icon="lucide:ellipsis" className="size-4" aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-40">
              <DropdownMenuItem onSelect={onEdit}>
                <Icon icon="lucide:pencil" className="size-4" aria-hidden />
                Edit
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                className="text-destructive focus:text-destructive"
                onSelect={() => actions.askDelete(doc)}
              >
                <Icon icon="lucide:trash-2" className="size-4" aria-hidden />
                Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </article>
  );
}

function CardSkeleton() {
  return (
    <div className="bg-card flex h-full flex-col rounded-xl border shadow-sm">
      <div className="flex flex-1 flex-col gap-3 p-5">
        <div className="flex items-start gap-3">
          <Skeleton className="size-9 rounded-lg" />
          <div className="flex flex-1 flex-col gap-1.5">
            <Skeleton className="h-4 w-3/5" />
            <Skeleton className="h-3 w-2/5" />
          </div>
        </div>
        <div className="flex flex-col gap-1.5">
          <Skeleton className="h-3.5 w-full" />
          <Skeleton className="h-3.5 w-full" />
          <Skeleton className="h-3.5 w-2/3" />
        </div>
      </div>
      <div className="flex items-center justify-between border-t px-5 py-3">
        <Skeleton className="h-5 w-32" />
        <Skeleton className="h-5 w-20" />
      </div>
    </div>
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
  // Entry is kept after closing so the dialog doesn't flip to "New" mid-exit; `session` remounts it fresh per open.
  const [editor, setEditor] = useState<{
    open: boolean;
    entry: KnowledgeEntry | null;
    session: number;
  }>({
    open: false,
    entry: null,
    session: 0,
  });

  const entries = data?.entries ?? [];
  const filtered = !!search || !!status;
  const pendingCount = entries.filter(
    (e) => e.vectorStatus === "PENDING",
  ).length;

  // Deleting the last entry on a page leaves the URL pointing past the end.
  useEffect(() => {
    if (data && !isPlaceholderData && page > data.totalPage)
      update({ page: data.totalPage, search, status });
  }, [data, isPlaceholderData, page, search, status, update]);

  const openNew = () =>
    setEditor((e) => ({ open: true, entry: null, session: e.session + 1 }));
  const openEdit = (entry: KnowledgeEntry) =>
    setEditor((e) => ({ open: true, entry, session: e.session + 1 }));

  return (
    <section className="flex w-full flex-col gap-6">
      <PageHeader
        title="Documents"
        description="Reference text the AI agent searches when it answers customers."
        actions={
          <>
            <Button variant="outline" onClick={actions.askReindexAll}>
              <Icon icon="lucide:refresh-cw" className="size-4" aria-hidden />
              Re-index all
            </Button>
            <Button onClick={openNew}>
              <Icon icon="lucide:plus" className="size-4" aria-hidden />
              New document
            </Button>
          </>
        }
        className="pb-0"
      />

      <ListToolbar
        search={search}
        status={status}
        onSearch={(v) => update({ search: v, status })}
        onStatus={(s) => update({ search, status: s })}
        searchPlaceholder="Search title or content…"
        searchLabel="Search documents"
      >
        <ListStatus
          isFetching={isFetching}
          isLoading={isLoading}
          pendingCount={pendingCount}
          total={data ? data.totalData : null}
          noun={["document", "documents"]}
        />
      </ListToolbar>

      {isError && data ? (
        <RefreshErrorBanner
          label="documents"
          onRetry={() => refetch()}
          retrying={isFetching}
        />
      ) : null}

      {isLoading ? (
        <div className={GRID} aria-busy="true">
          {Array.from({ length: 6 }).map((_, i) => (
            <CardSkeleton key={i} />
          ))}
        </div>
      ) : isError && !data ? (
        <div className="bg-card rounded-xl border shadow-sm">
          <ErrorState
            title="Couldn't load documents"
            description="The document list didn't load. Check your connection and try again."
            onRetry={() => refetch()}
          />
        </div>
      ) : entries.length === 0 && !filtered ? (
        <div className="bg-card rounded-xl border shadow-sm">
          <EmptyState
            icon={
              <Icon icon="lucide:book-open" className="size-10" aria-hidden />
            }
            title="No documents yet"
            description="Upload a PDF or paste text about your products and policies so the AI agent can answer from it."
            action={{ label: "New document", onClick: openNew }}
          />
        </div>
      ) : entries.length === 0 ? (
        <div className="bg-card rounded-xl border shadow-sm">
          <EmptyState
            icon={
              <Icon icon="lucide:search-x" className="size-10" aria-hidden />
            }
            title="No documents match"
            description="Nothing matches this search and status. Clear the filters to see every document."
            action={{
              label: "Clear filters",
              onClick: () => update({ search: "", status: null }),
            }}
          />
        </div>
      ) : (
        <div
          className={cn(
            GRID,
            "transition-opacity",
            isPlaceholderData && "opacity-70",
          )}
          aria-busy={isPlaceholderData}
        >
          {entries.map((doc) => (
            <DocumentCard
              key={doc.id}
              doc={doc}
              actions={actions}
              onEdit={() => openEdit(doc)}
            />
          ))}
        </div>
      )}

      {data ? (
        <Pagination
          page={page}
          totalPage={data.totalPage}
          totalData={data.totalData}
          noun="documents"
          disabled={isPlaceholderData}
          onPage={(p) => update({ page: p, search, status })}
        />
      ) : null}

      <DocumentDialog
        key={editor.session}
        open={editor.open}
        entry={editor.entry}
        onOpenChange={(open) => setEditor((e) => ({ ...e, open }))}
        onSaved={(id) => {
          if (!editor.entry && page !== 1) update({ page: 1, search, status });
          actions.flash(id);
        }}
      />
      {actions.dialogs}
    </section>
  );
}

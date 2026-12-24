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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/utils/classname";
import { nameOf, useKnowledgeActions } from "../../_components/actions";
import {
  formatWib,
  useKnowledgeList,
  type KnowledgeEntry,
} from "../../_components/api";
import { FaqDialog } from "../../_components/faq-dialog";
import {
  InactiveTag,
  ListStatus,
  ListToolbar,
  Pagination,
  RefreshErrorBanner,
  StatusBadge,
  useListParams,
} from "../../_components/parts";

const ROWS = 20;

export default function FaqsView() {
  const { page, search, status, update } = useListParams();
  const { data, isLoading, isError, isFetching, isPlaceholderData, refetch } =
    useKnowledgeList({
      type: "FAQ",
      page,
      rows: ROWS,
      search,
      status,
    });
  const actions = useKnowledgeActions("faq");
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
  const showTable = isLoading || entries.length > 0;

  return (
    <section className="flex w-full flex-col gap-6">
      <PageHeader
        title="FAQs"
        description="Ready answers to common questions. The AI agent uses them when a customer asks something similar."
        actions={
          <>
            <Button variant="outline" onClick={actions.askReindexAll}>
              <Icon icon="lucide:refresh-cw" className="size-4" aria-hidden />
              Re-index all
            </Button>
            <Button onClick={openNew}>
              <Icon icon="lucide:plus" className="size-4" aria-hidden />
              New FAQ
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
        searchPlaceholder="Search question or answer…"
        searchLabel="Search FAQs"
      >
        <ListStatus
          isFetching={isFetching}
          isLoading={isLoading}
          pendingCount={pendingCount}
          total={data ? data.totalData : null}
          noun={["FAQ", "FAQs"]}
        />
      </ListToolbar>

      {isError && data ? (
        <RefreshErrorBanner
          label="FAQs"
          onRetry={() => refetch()}
          retrying={isFetching}
        />
      ) : null}

      {isError && !data ? (
        <div className="bg-card rounded-xl border shadow-sm">
          <ErrorState
            title="Couldn't load FAQs"
            description="The FAQ list didn't load. Check your connection and try again."
            onRetry={() => refetch()}
          />
        </div>
      ) : !showTable && !filtered ? (
        <div className="bg-card rounded-xl border shadow-sm">
          <EmptyState
            icon={
              <Icon
                icon="lucide:message-circle-question"
                className="size-10"
                aria-hidden
              />
            }
            title="No FAQs yet"
            description="Add the questions customers ask most, with the answer you want the AI agent to give."
            action={{ label: "New FAQ", onClick: openNew }}
          />
        </div>
      ) : !showTable ? (
        <div className="bg-card rounded-xl border shadow-sm">
          <EmptyState
            icon={
              <Icon icon="lucide:search-x" className="size-10" aria-hidden />
            }
            title="No FAQs match"
            description="Nothing matches this search and status. Clear the filters to see every FAQ."
            action={{
              label: "Clear filters",
              onClick: () => update({ search: "", status: null }),
            }}
          />
        </div>
      ) : (
        <div
          className={cn(
            "bg-card overflow-hidden rounded-xl border shadow-sm transition-opacity",
            isPlaceholderData && "opacity-70",
          )}
          aria-busy={isLoading || isPlaceholderData}
        >
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="min-w-[280px]">Question</TableHead>
                <TableHead className="w-32">Status</TableHead>
                <TableHead className="hidden w-36 md:table-cell">
                  Updated (WIB)
                </TableHead>
                <TableHead className="w-28 text-right">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading
                ? Array.from({ length: 6 }).map((_, i) => (
                    <TableRow key={i}>
                      <TableCell>
                        <div className="flex flex-col gap-1.5 py-0.5">
                          <Skeleton className="h-4 w-3/5" />
                          <Skeleton className="h-3.5 w-11/12" />
                        </div>
                      </TableCell>
                      <TableCell>
                        <Skeleton className="h-5 w-20" />
                      </TableCell>
                      <TableCell className="hidden md:table-cell">
                        <Skeleton className="h-4 w-24" />
                      </TableCell>
                      <TableCell>
                        <Skeleton className="ml-auto h-7 w-16" />
                      </TableCell>
                    </TableRow>
                  ))
                : entries.map((faq) => (
                    <FaqRow
                      key={faq.id}
                      faq={faq}
                      actions={actions}
                      onEdit={() => openEdit(faq)}
                    />
                  ))}
            </TableBody>
          </Table>
        </div>
      )}

      {data ? (
        <Pagination
          page={page}
          totalPage={data.totalPage}
          totalData={data.totalData}
          noun="FAQs"
          disabled={isPlaceholderData}
          onPage={(p) => update({ page: p, search, status })}
        />
      ) : null}

      <FaqDialog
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

function FaqRow({
  faq,
  actions,
  onEdit,
}: {
  faq: KnowledgeEntry;
  actions: ReturnType<typeof useKnowledgeActions>;
  onEdit: () => void;
}) {
  const reindexing = actions.isReindexing(faq.id);
  const pending = faq.vectorStatus === "PENDING";

  return (
    <TableRow
      onClick={onEdit}
      onKeyDown={(e) => {
        if (
          e.target === e.currentTarget &&
          (e.key === "Enter" || e.key === " ")
        ) {
          e.preventDefault();
          onEdit();
        }
      }}
      tabIndex={0}
      aria-label={`Edit FAQ: ${nameOf(faq)}`}
      className={cn(
        "focus-visible:bg-muted cursor-pointer align-top focus-visible:outline-none",
        actions.flashId === faq.id && "bg-primary/5",
      )}
    >
      <TableCell className="whitespace-normal">
        <div className="flex max-w-3xl flex-col gap-1">
          <div className="flex items-start gap-2">
            <span className="text-sm font-medium">{faq.question}</span>
            {!faq.isActive ? <InactiveTag /> : null}
          </div>
          <p className="text-muted-foreground line-clamp-2 text-sm whitespace-pre-line">
            {faq.content}
          </p>
          {faq.vectorStatus === "FAILED" ? (
            <p className="text-destructive inline-flex items-center gap-1.5 text-xs">
              <Icon
                icon="lucide:circle-alert"
                className="size-3.5 shrink-0"
                aria-hidden
              />
              Indexing failed, so the AI agent can&apos;t use this FAQ. Re-index
              to try again.
            </p>
          ) : null}
        </div>
      </TableCell>
      <TableCell>
        <StatusBadge status={faq.vectorStatus} />
      </TableCell>
      <TableCell className="text-muted-foreground hidden text-sm tabular-nums md:table-cell">
        {formatWib(faq.updatedAt)}
      </TableCell>
      <TableCell
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-end gap-1">
          {!pending ? (
            <Button
              variant="ghost"
              size="xs"
              className="size-7 p-0"
              onClick={() => actions.reindex(faq)}
              disabled={reindexing}
              aria-label={`Re-index ${nameOf(faq)}`}
              title="Re-index"
            >
              <Icon
                icon={reindexing ? "lucide:loader-2" : "lucide:refresh-cw"}
                className={cn("size-3.5", reindexing && "animate-spin")}
                aria-hidden
              />
            </Button>
          ) : null}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="xs"
                className="size-7 p-0"
                aria-label={`More actions for ${nameOf(faq)}`}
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
                onSelect={() => actions.askDelete(faq)}
              >
                <Icon icon="lucide:trash-2" className="size-4" aria-hidden />
                Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </TableCell>
    </TableRow>
  );
}

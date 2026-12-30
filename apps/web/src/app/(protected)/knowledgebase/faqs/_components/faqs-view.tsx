"use client";

import { AddButton } from "@/components/add-button";
import { Icon } from "@/components/icon";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { EmptyState, Starters } from "@/components/empty-state";
import { ErrorState } from "@/components/error-state";
import { Pager } from "@/components/list";
import { AiOffNotice } from "@/components/onboarding/ai-off-notice";
import { Page, RefreshFailed } from "@/components/page";
import { Skeleton } from "@/components/ui/skeleton";
import { inWords, t } from "@/i18n";
import { cn } from "@/utils/classname";
import {
  useKnowledgeActions,
  type KnowledgeActions,
} from "../../_components/actions";
import { useKnowledgeList, type KnowledgeEntry } from "../../_components/api";
import { FaqDialog } from "../../_components/faq-dialog";
import { FileThumb } from "../../_components/knowledge-files";
import {
  EntryMenu,
  EntryStatus,
  ListToolbar,
  PageMenu,
  useListParams,
} from "../../_components/parts";

const ROWS = 25;

/** A question and its answer, the way it goes in a chat. */
function Exchange({
  entry,
  actions,
  onEdit,
}: {
  entry: KnowledgeEntry;
  actions: KnowledgeActions;
  onEdit: () => void;
}) {
  const settled = entry.vectorStatus === "INDEXED";
  return (
    <li
      id={entry.id}
      className={cn(
        "group/row target:bg-accent/60 hover:bg-accent/35 relative -mx-3 flex scroll-mt-20 flex-col gap-1.5 rounded-2xl px-3 py-3 transition-colors duration-(--duration-fast)",
        actions.flashId === entry.id && "bg-accent duration-700",
      )}
    >
      <div className="flex items-start gap-2">
        <button
          type="button"
          onClick={onEdit}
          aria-label={t("Edit: {question}", { question: entry.question })}
          className={cn(
            "bg-muted max-w-[80%] rounded-2xl rounded-bl-md px-3.5 py-2 text-left text-sm font-medium after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-[color-mix(in_srgb,var(--ring)_50%,transparent)]",
            !entry.isActive && "text-subtle-foreground",
          )}
        >
          {entry.question}
        </button>
        <span className="relative z-10 ml-auto [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-focus-within/row:opacity-100 [@media(hover:hover)]:group-hover/row:opacity-100">
          <EntryMenu entry={entry} actions={actions} onEdit={onEdit} />
        </span>
      </div>
      <p
        className={cn(
          "line-clamp-6 max-w-[80%] self-end rounded-2xl rounded-br-md px-3.5 py-2 text-sm whitespace-pre-line",
          entry.isActive
            ? "bg-brand-soft"
            : "border-input text-subtle-foreground border border-dashed",
        )}
      >
        {entry.content}
      </p>
      {entry.files.length > 0 ? (
        <span className="relative z-10 flex gap-1.5 self-end">
          {entry.files.map((file) => (
            <FileThumb key={file.url} file={file} className="size-11" />
          ))}
        </span>
      ) : null}
      {settled ? null : (
        <span className="self-end pr-1 text-xs [&_*]:text-xs">
          <EntryStatus status={entry.vectorStatus} />
        </span>
      )}
    </li>
  );
}

/** What nearly every shop is asked. The answers are the shop's own. */
const COMMON_QUESTIONS = inWords(
  () =>
    [
      { label: t("How long does delivery take?") },
      { label: t("How can I pay?") },
      { label: t("Can I return or exchange an item?") },
      { label: t("What are your opening hours?") },
    ] as const,
);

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
  // "+" in the side panel asks for a new one.
  const asked = useSearchParams().get("new") !== null;
  const [editor, setEditor] = useState<{
    open: boolean;
    entry: KnowledgeEntry | null;
    /** For a new one, the question it starts with. */
    question?: string;
    session: number;
  }>({
    open: asked,
    entry: null,
    session: 0,
  });

  const entries = data?.entries ?? [];
  const filtered = !!search || !!status;

  // Deleting the last entry on a page leaves the URL pointing past the end.
  useEffect(() => {
    if (data && !isPlaceholderData && page > data.totalPage)
      update({ page: data.totalPage, search, status });
  }, [data, isPlaceholderData, page, search, status, update]);

  // The page may be open already when "+" is pressed.
  const [wasAsked, setWasAsked] = useState(asked);
  if (asked !== wasAsked) {
    setWasAsked(asked);
    if (asked)
      setEditor((e) => ({ open: true, entry: null, session: e.session + 1 }));
  }
  const close = () => {
    setEditor((e) => ({ ...e, open: false }));
    if (asked) update({ page, search, status });
  };

  const openNew = (question?: string) =>
    setEditor((e) => ({
      open: true,
      entry: null,
      question,
      session: e.session + 1,
    }));
  const openEdit = (entry: KnowledgeEntry) =>
    setEditor((e) => ({ open: true, entry, session: e.session + 1 }));

  const isEmpty = !isLoading && !isError && entries.length === 0;

  return (
    <Page
      count={filtered ? undefined : data?.totalData}
      busy={isFetching && !isLoading}
      actions={
        <>
          <PageMenu actions={actions} />
          <AddButton onClick={() => openNew()}>{t("New FAQ")}</AddButton>
        </>
      }
      toolbar={
        isEmpty && !filtered ? null : (
          <ListToolbar
            search={search}
            status={status}
            onSearch={(v) => update({ search: v, status })}
            onStatus={(s) => update({ search, status: s })}
            label={t("Search FAQs")}
          />
        )
      }
    >
      <AiOffNotice />
      {isError && data ? (
        <RefreshFailed
          what={t("the FAQs")}
          onRetry={() => void refetch()}
          retrying={isFetching}
        />
      ) : null}
      {isError && !data ? (
        <ErrorState
          title={t("Couldn't load the FAQs")}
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
          icon={
            <Icon
              icon="solar:chat-round-question-mark-bold-duotone"
              aria-hidden
            />
          }
          title={t("Teach the AI its first answer")}
          action={{ label: t("New FAQ"), onClick: () => openNew() }}
        >
          <Starters
            title={t("Or start from one")}
            items={COMMON_QUESTIONS()}
            onPick={({ label }) => openNew(label)}
          />
        </EmptyState>
      ) : (
        <ol
          className={cn(
            "mx-auto flex w-full max-w-[46rem] flex-col gap-2 px-(--gutter) pt-4 pb-14 transition-opacity",
            isPlaceholderData && "opacity-60",
          )}
          aria-busy={isFetching}
        >
          {isLoading
            ? [0, 1, 2, 3].map((i) => (
                <li key={i} className="flex flex-col gap-2 py-3">
                  <Skeleton className="h-9 w-64 rounded-2xl" />
                  <Skeleton className="h-14 w-3/5 self-end rounded-2xl" />
                </li>
              ))
            : entries.map((entry) => (
                <Exchange
                  key={entry.id}
                  entry={entry}
                  actions={actions}
                  onEdit={() => openEdit(entry)}
                />
              ))}
        </ol>
      )}
      {data ? (
        <Pager
          page={page}
          pages={data.totalPage}
          total={data.totalData}
          noun="FAQs"
          disabled={isPlaceholderData}
          onPage={(p) => update({ page: p, search, status })}
        />
      ) : null}

      <FaqDialog
        key={editor.session}
        open={editor.open}
        entry={editor.entry}
        question={editor.question}
        onOpenChange={(open) => !open && close()}
        onSaved={(id) => {
          if (!editor.entry && page !== 1) update({ page: 1, search, status });
          actions.flash(id);
        }}
      />
      {actions.dialogs}
    </Page>
  );
}

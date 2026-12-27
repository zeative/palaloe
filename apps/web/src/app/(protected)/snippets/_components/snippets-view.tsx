"use client";

import { Icon } from "@/components/icon";
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { EmptyState, Starters } from "@/components/empty-state";
import { ErrorState } from "@/components/error-state";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { FilterTabs, SearchField } from "@/components/filters";
import { Pager } from "@/components/list";
import { Page } from "@/components/page";
import {
  SNIPPET_CHANNEL_META,
  SNIPPET_KEY,
} from "@/components/snippets/channel-meta";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useMetaChoice } from "@/services/channels";
import { deleteSnippet, getAllSnippet } from "@/services/snippet";
import type { TSnippet, TSnippetChannel } from "@/services/snippet/types";
import { cn } from "@/utils/classname";
import { SnippetRow } from "./snippet-row";
import { SnippetDialog, type TSnippetStart } from "./snippet-dialog";

const ROWS = 25;

/** What only the shop knows is left in [square brackets], as in an AI draft. */
const COMMON_REPLIES: (TSnippetStart & { label: string })[] = [
  {
    label: "Greeting",
    title: "Greeting",
    shortcut: "hello",
    content: "Hi! Thanks for writing to us. How can we help?",
  },
  {
    label: "Opening hours",
    title: "Opening hours",
    shortcut: "hours",
    content: "We're open [days], from [time] to [time].",
  },
  {
    label: "How to pay",
    title: "How to pay",
    shortcut: "pay",
    content:
      "You can pay by [methods]. Send us the receipt here, and we'll ship your order.",
  },
  {
    label: "Asking for the order number",
    title: "Order number",
    shortcut: "order",
    content:
      "Could you send us your order number? Then we'll look it up right away.",
  },
];

export default function SnippetsView() {
  const queryClient = useQueryClient();
  const channels = useMetaChoice();
  const [input, setInput] = useState("");
  const [search, setSearch] = useState("");
  const [channel, setChannel] = useState<TSnippetChannel | null>(null);
  const [page, setPage] = useState(1);
  const [editor, setEditor] = useState<{
    open: boolean;
    snippet: TSnippet | null;
    start?: TSnippetStart;
    session: number;
  }>({
    open: false,
    snippet: null,
    session: 0,
  });
  const [deleteTarget, setDeleteTarget] = useState<TSnippet | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(input.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [input]);

  const { data, isLoading, isError, isFetching, isPlaceholderData, refetch } =
    useQuery({
      queryKey: [...SNIPPET_KEY, "list", { search, channel, page }],
      queryFn: async () => {
        const c = (
          await getAllSnippet({
            search,
            channel: channel ?? undefined,
            page,
            rows: ROWS,
          })
        ).content;
        return {
          entries: c?.entries ?? [],
          totalData: c?.totalData ?? 0,
          totalPage: Math.max(1, c?.totalPage ?? 1),
        };
      },
      placeholderData: keepPreviousData,
    });

  const remove = useMutation({
    mutationFn: (s: TSnippet) => deleteSnippet(s.id),
    onSuccess: (_r, s) => {
      toast.success(`/${s.shortcut} was deleted`);
      setDeleteTarget(null);
      // Deleting the last snippet on a page would leave us past the end.
      if (data?.entries.length === 1 && page > 1) setPage(page - 1);
    },
    onError: (e) =>
      toast.error((e as { message?: string })?.message || "Couldn't delete it"),
    onSettled: () => queryClient.invalidateQueries({ queryKey: SNIPPET_KEY }),
  });

  const entries = data?.entries ?? [];
  const filtered = !!search || !!channel;
  const openNew = (start?: TSnippetStart) =>
    setEditor((e) => ({
      open: true,
      snippet: null,
      start,
      session: e.session + 1,
    }));
  const openEdit = (snippet: TSnippet) =>
    setEditor((e) => ({ open: true, snippet, session: e.session + 1 }));

  const isEmpty = !isLoading && !isError && entries.length === 0;

  return (
    <Page
      count={filtered ? undefined : data?.totalData}
      busy={isFetching && !isLoading}
      actions={
        <Button size="sm" onClick={() => openNew()}>
          <Icon icon="solar:add-linear" aria-hidden />
          New snippet
        </Button>
      }
      toolbar={
        isEmpty && !filtered ? null : (
          <>
            <SearchField
              value={input}
              onChange={setInput}
              placeholder="Search snippets"
              label="Search snippets"
            />
            {channels.length > 0 ? (
              <FilterTabs
                label="Channel"
                value={channel ?? "ANY"}
                onChange={(v) => {
                  setChannel(v === "ANY" ? null : v);
                  setPage(1);
                }}
                options={[
                  { value: "ANY" as const, label: "All" },
                  ...channels.map((c) => ({
                    value: c,
                    label: SNIPPET_CHANNEL_META[c].label,
                  })),
                ]}
              />
            ) : null}
          </>
        )
      }
    >
      {isError && !data ? (
        <ErrorState
          title="Couldn't load snippets"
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
          title="No snippets match"
          action={{
            label: "Clear filters",
            onClick: () => {
              setInput("");
              setChannel(null);
            },
          }}
        />
      ) : isEmpty ? (
        <EmptyState
          icon={<Icon icon="solar:bolt-bold-duotone" aria-hidden />}
          title="No snippets yet"
          description="Type / in a chat to put a saved reply in."
          action={{ label: "New snippet", onClick: () => openNew() }}
        >
          <Starters
            title="Or start from one"
            items={COMMON_REPLIES}
            onPick={openNew}
          />
        </EmptyState>
      ) : (
        <ul
          className={cn(
            "mx-auto flex w-full max-w-[50rem] flex-col gap-1 px-(--gutter) pt-4 pb-14 transition-opacity",
            isPlaceholderData && "opacity-60",
          )}
          aria-busy={isFetching}
        >
          {isLoading
            ? [0, 1, 2, 3].map((i) => (
                <li key={i} className="flex gap-8 py-4">
                  <Skeleton className="h-5 w-24" />
                  <Skeleton className="h-14 flex-1 rounded-2xl" />
                </li>
              ))
            : entries.map((s) => (
                <SnippetRow
                  key={s.id}
                  snippet={s}
                  onEdit={() => openEdit(s)}
                  onDelete={() => setDeleteTarget(s)}
                />
              ))}
        </ul>
      )}
      {data ? (
        <Pager
          page={page}
          pages={data.totalPage}
          total={data.totalData}
          noun="snippets"
          disabled={isPlaceholderData}
          onPage={setPage}
        />
      ) : null}

      <SnippetDialog
        key={editor.session}
        open={editor.open}
        snippet={editor.snippet}
        start={editor.start}
        onOpenChange={(open) => setEditor((e) => ({ ...e, open }))}
      />

      <ConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(open) => {
          if (!open && !remove.isPending) setDeleteTarget(null);
        }}
        title={`Delete /${deleteTarget?.shortcut}?`}
        description="This can't be undone."
        confirmLabel="Delete"
        confirmVariant="destructive"
        isConfirming={remove.isPending}
        onConfirm={() => {
          if (deleteTarget) remove.mutate(deleteTarget);
        }}
      />
    </Page>
  );
}

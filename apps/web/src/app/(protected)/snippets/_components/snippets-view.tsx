"use client";

import { Icon } from "@iconify/react";
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { EmptyState } from "@/components/empty-state";
import { ErrorState } from "@/components/error-state";
import { PageHeader } from "@/components/page-header";
import {
  SNIPPET_CHANNEL_META,
  SNIPPET_CHANNELS,
  SNIPPET_KEY,
} from "@/components/snippets/channel-meta";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { deleteSnippet, getAllSnippet } from "@/services/snippet";
import type { TSnippet, TSnippetChannel } from "@/services/snippet/types";
import { cn } from "@/utils/classname";
import { SnippetCard } from "./snippet-card";
import { SnippetDialog } from "./snippet-dialog";

const ROWS = 24;

export default function SnippetsView() {
  const queryClient = useQueryClient();
  const [input, setInput] = useState("");
  const [search, setSearch] = useState("");
  const [channel, setChannel] = useState<TSnippetChannel | null>(null);
  const [page, setPage] = useState(1);
  const [editor, setEditor] = useState<{
    open: boolean;
    snippet: TSnippet | null;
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
      toast.success(`/${s.shortcut} was deleted.`);
      setDeleteTarget(null);
      // Deleting the last snippet on a page would leave us past the end.
      if (data?.entries.length === 1 && page > 1) setPage(page - 1);
    },
    onError: (e) =>
      toast.error(
        (e as { message?: string })?.message || "Couldn't delete the snippet.",
      ),
    onSettled: () => queryClient.invalidateQueries({ queryKey: SNIPPET_KEY }),
  });

  const entries = data?.entries ?? [];
  const filtered = !!search || !!channel;
  const openNew = () =>
    setEditor((e) => ({ open: true, snippet: null, session: e.session + 1 }));
  const openEdit = (snippet: TSnippet) =>
    setEditor((e) => ({ open: true, snippet, session: e.session + 1 }));

  return (
    <section className="flex w-full flex-col gap-6">
      <PageHeader
        title="Snippets"
        description="Saved replies with text, photos and documents. Type / in a WhatsApp or Instagram chat to use one."
        actions={
          <Button onClick={openNew}>
            <Icon icon="lucide:plus" className="size-4" aria-hidden />
            New snippet
          </Button>
        }
        className="pb-0"
      />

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
            placeholder="Search name, shortcut or message…"
            aria-label="Search snippets"
            className="h-9 pl-9"
          />
        </div>
        <Select
          value={channel ?? "ANY"}
          onValueChange={(v) => {
            setChannel(v === "ANY" ? null : (v as TSnippetChannel));
            setPage(1);
          }}
        >
          <SelectTrigger className="h-9 md:w-48" aria-label="Channel">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ANY">Every channel</SelectItem>
            {SNIPPET_CHANNELS.filter((c) => c !== "ALL").map((c) => (
              <SelectItem key={c} value={c}>
                <Icon
                  icon={SNIPPET_CHANNEL_META[c].icon}
                  className="size-4"
                  aria-hidden
                />
                {SNIPPET_CHANNEL_META[c].label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <span className="text-muted-foreground text-sm tabular-nums md:ml-auto">
          {isFetching && !isLoading ? (
            <Icon
              icon="lucide:loader-2"
              className="mr-1.5 inline size-3.5 animate-spin"
              aria-hidden
            />
          ) : null}
          {data
            ? `${data.totalData} ${data.totalData === 1 ? "snippet" : "snippets"}`
            : null}
        </span>
      </div>

      {isError && !data ? (
        <div className="bg-card rounded-xl border shadow-sm">
          <ErrorState
            title="Couldn't load snippets"
            description="The snippet list didn't load. Check your connection and try again."
            onRetry={() => refetch()}
          />
        </div>
      ) : isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-40 rounded-xl" />
          ))}
        </div>
      ) : entries.length === 0 ? (
        <div className="bg-card rounded-xl border shadow-sm">
          {filtered ? (
            <EmptyState
              icon={
                <Icon icon="lucide:search-x" className="size-10" aria-hidden />
              }
              title="No snippets match"
              description="Nothing matches this search and channel. Clear the filters to see every snippet."
              action={{
                label: "Clear filters",
                onClick: () => {
                  setInput("");
                  setChannel(null);
                },
              }}
            />
          ) : (
            <EmptyState
              icon={<Icon icon="lucide:zap" className="size-10" aria-hidden />}
              title="No snippets yet"
              description="Save the replies you send most, with any photos or documents, and drop them into chats with /."
              action={{ label: "New snippet", onClick: openNew }}
            />
          )}
        </div>
      ) : (
        <div
          className={cn(
            "grid gap-4 transition-opacity sm:grid-cols-2 xl:grid-cols-3",
            isPlaceholderData && "opacity-70",
          )}
          aria-busy={isPlaceholderData}
        >
          {entries.map((s) => (
            <SnippetCard
              key={s.id}
              snippet={s}
              onEdit={() => openEdit(s)}
              onDelete={() => setDeleteTarget(s)}
            />
          ))}
        </div>
      )}

      {data && data.totalPage > 1 ? (
        <div className="flex items-center justify-between gap-3 text-sm">
          <span className="text-muted-foreground tabular-nums">
            Page {page} of {data.totalPage}
          </span>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={page <= 1 || isPlaceholderData}
              onClick={() => setPage(page - 1)}
            >
              Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={page >= data.totalPage || isPlaceholderData}
              onClick={() => setPage(page + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      ) : null}

      <SnippetDialog
        key={editor.session}
        open={editor.open}
        snippet={editor.snippet}
        onOpenChange={(open) => setEditor((e) => ({ ...e, open }))}
      />

      <AlertDialog
        open={!!deleteTarget}
        onOpenChange={(open) => {
          if (!open && !remove.isPending) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this snippet?</AlertDialogTitle>
            <AlertDialogDescription>
              <strong className="text-foreground">
                /{deleteTarget?.shortcut}
              </strong>{" "}
              will no longer show up in chats. Messages already sent with it
              stay as they are. This can&apos;t be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={remove.isPending}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={remove.isPending}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={(e) => {
                e.preventDefault();
                if (deleteTarget) remove.mutate(deleteTarget);
              }}
            >
              {remove.isPending ? (
                <Icon
                  icon="lucide:loader-2"
                  className="size-4 animate-spin"
                  aria-hidden
                />
              ) : null}
              {remove.isPending ? "Deleting…" : "Delete snippet"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

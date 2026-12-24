"use client";

import { useMemo, useState } from "react";
import { Icon } from "@iconify/react";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { useGetChannels } from "@/app/(protected)/accounts/_api";
import { EmptyState } from "@/components/empty-state";
import { ErrorState } from "@/components/error-state";
import { PageHeader } from "@/components/page-header";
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
import {
  deleteAiAgentConfig,
  updateAiAgentConfig,
} from "@/services/ai-agent-config";
import type { TPage, TResponse } from "@palaloe/contracts";
import { cn } from "@/utils/classname";
import { AgentCard, AgentCardSkeleton, type ChannelsState } from "./agent-card";
import {
  AGENTS_KEY,
  agentKey,
  errorMessage,
  useAgents,
  type Agent,
  type AgentChannel,
} from "./agent-parts";
import { AgentSheet, type SheetTarget } from "./agent-sheet";

type AgentsResponse = TResponse<TPage<Agent>>;

const GRID = "grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3";
const CHANNEL_PARAMS = { rows: 100 };

function patchAgent(
  old: AgentsResponse | undefined,
  id: string,
  patch: Partial<Agent>,
) {
  if (!old?.content?.entries) return old;
  return {
    ...old,
    content: {
      ...old.content,
      entries: old.content.entries.map((a) =>
        a.id === id ? { ...a, ...patch } : a,
      ),
    },
  };
}

function useToggleActive() {
  const queryClient = useQueryClient();
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());

  const toggle = async (agent: Agent, next: boolean) => {
    setPending((s) => new Set(s).add(agent.id));
    queryClient.setQueryData<AgentsResponse>(AGENTS_KEY, (old) =>
      patchAgent(old, agent.id, { isActive: next }),
    );
    await queryClient.cancelQueries({ queryKey: AGENTS_KEY });
    // Cancelling reverts an in-flight read to its pre-fetch data, so re-apply the flip.
    queryClient.setQueryData<AgentsResponse>(AGENTS_KEY, (old) =>
      patchAgent(old, agent.id, { isActive: next }),
    );
    try {
      await updateAiAgentConfig(agent.id, { isActive: next });
      toast.success(`${agent.name} is now ${next ? "active" : "inactive"}`);
    } catch (err) {
      queryClient.setQueryData<AgentsResponse>(AGENTS_KEY, (old) =>
        patchAgent(old, agent.id, { isActive: !next }),
      );
      toast.error(
        `Couldn't ${next ? "activate" : "deactivate"} ${agent.name}. It's still ${next ? "inactive" : "active"}.`,
        {
          description: errorMessage(err),
        },
      );
    } finally {
      setPending((s) => {
        const copy = new Set(s);
        copy.delete(agent.id);
        return copy;
      });
      queryClient.invalidateQueries({ queryKey: ["ai-agent-configs"] });
      queryClient.invalidateQueries({ queryKey: agentKey(agent.id) });
    }
  };

  return { toggle, isPending: (id: string) => pending.has(id) };
}

export default function Container() {
  const queryClient = useQueryClient();
  const { data, isLoading, isError, isFetching, refetch } = useAgents();
  const channelsQuery = useGetChannels(CHANNEL_PARAMS);
  const toggle = useToggleActive();

  const [sheet, setSheet] = useState<SheetTarget | null>(null);
  const [toDelete, setToDelete] = useState<Agent | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<"ALL" | "ACTIVE" | "INACTIVE">("ALL");

  const agents = useMemo(
    () =>
      [...(data?.content?.entries ?? [])].sort((a, b) =>
        a.name.localeCompare(b.name),
      ),
    [data],
  );
  const total = data?.content?.totalData ?? agents.length;
  const activeCount = agents.filter((a) => a.isActive).length;

  const channelsByAgent = useMemo(() => {
    const map = new Map<string, AgentChannel[]>();
    const list: AgentChannel[] = channelsQuery.data?.content?.entries ?? [];
    for (const c of list) {
      if (!c.agentConfigId) continue;
      map.set(c.agentConfigId, [...(map.get(c.agentConfigId) ?? []), c]);
    }
    return map;
  }, [channelsQuery.data]);

  const channelsFor = (id: string): ChannelsState => ({
    status: channelsQuery.isLoading
      ? "loading"
      : channelsQuery.isError && !channelsQuery.data
        ? "error"
        : "ready",
    list: channelsByAgent.get(id) ?? [],
  });

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return agents.filter(
      (a) =>
        (status === "ALL" || (status === "ACTIVE") === a.isActive) &&
        (!q ||
          [a.name, a.description].some((v) => v?.toLowerCase().includes(q))),
    );
  }, [agents, search, status]);

  const filtered = status !== "ALL" || !!search.trim();
  const clearFilters = () => {
    setSearch("");
    setStatus("ALL");
  };
  const openCreate = () => setSheet({ mode: "create" });

  const confirmDelete = async () => {
    if (!toDelete) return;
    const agent = toDelete;
    setDeleting(true);
    try {
      await deleteAiAgentConfig(agent.id);
      queryClient.setQueryData<AgentsResponse>(AGENTS_KEY, (old) =>
        old?.content
          ? {
              ...old,
              content: {
                ...old.content,
                entries: old.content.entries.filter((a) => a.id !== agent.id),
                totalData: Math.max(0, old.content.totalData - 1),
              },
            }
          : old,
      );
      toast.success(`Deleted ${agent.name}`);
      setToDelete(null);
    } catch (err) {
      toast.error(`Couldn't delete ${agent.name}. It's still here.`, {
        description: errorMessage(err),
      });
    } finally {
      setDeleting(false);
      queryClient.invalidateQueries({ queryKey: ["ai-agent-configs"] });
      queryClient.invalidateQueries({ queryKey: ["channels"] });
    }
  };

  const deleteChannels = toDelete
    ? (channelsByAgent.get(toDelete.id) ?? [])
    : [];

  return (
    <section className="flex w-full flex-col gap-6">
      <PageHeader
        title="AI Agents"
        description="Personas the AI replies as. Pick one per channel in AI Configuration."
        actions={
          <Button onClick={openCreate}>
            <Icon icon="lucide:plus" className="size-4" aria-hidden />
            New agent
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
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name or description…"
            aria-label="Search agents"
            className="h-9 pl-9"
          />
        </div>
        <Select
          value={status}
          onValueChange={(v) => setStatus(v as typeof status)}
        >
          <SelectTrigger className="h-9 md:w-44" aria-label="Status">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All statuses ({agents.length})</SelectItem>
            <SelectItem value="ACTIVE">Active ({activeCount})</SelectItem>
            <SelectItem value="INACTIVE">
              Inactive ({agents.length - activeCount})
            </SelectItem>
          </SelectContent>
        </Select>
        <div className="flex items-center gap-3 md:ml-auto">
          {isFetching && !isLoading ? (
            <span
              className="text-muted-foreground inline-flex items-center gap-1.5 text-xs"
              role="status"
            >
              <Icon
                icon="lucide:loader-2"
                className="size-3.5 animate-spin"
                aria-hidden
              />
              Updating…
            </span>
          ) : null}
          {!isLoading && agents.length > 0 ? (
            <span className="text-muted-foreground text-xs tabular-nums">
              {filtered
                ? `${visible.length} of ${agents.length}`
                : agents.length}{" "}
              {agents.length === 1 ? "agent" : "agents"}
              {total > agents.length
                ? ` · first ${agents.length} of ${total} loaded`
                : ""}
            </span>
          ) : null}
        </div>
      </div>

      {isError && data ? (
        <div
          className="border-destructive/30 bg-destructive/5 flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm"
          role="alert"
        >
          <span className="flex items-center gap-2">
            <Icon
              icon="lucide:alert-circle"
              className="text-destructive size-4"
              aria-hidden
            />
            Couldn&apos;t refresh agents. Showing the last loaded list.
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

      {isLoading ? (
        <div className={GRID} aria-busy="true">
          {Array.from({ length: 6 }).map((_, i) => (
            <AgentCardSkeleton key={i} />
          ))}
        </div>
      ) : isError && !data ? (
        <div className="bg-card rounded-xl border shadow-sm">
          <ErrorState
            title="Couldn't load agents"
            description="The agent list didn't load. Check your connection and try again."
            onRetry={() => refetch()}
          />
        </div>
      ) : agents.length === 0 ? (
        <div className="bg-card rounded-xl border shadow-sm">
          <EmptyState
            icon={<Icon icon="lucide:bot" className="size-10" aria-hidden />}
            title="No agents yet"
            description="Without an agent, every channel replies with the default settings. Create one to give the AI its own instructions and voice."
            action={{ label: "New agent", onClick: openCreate }}
          />
        </div>
      ) : visible.length === 0 ? (
        <div className="bg-card rounded-xl border shadow-sm">
          <EmptyState
            icon={
              <Icon icon="lucide:search-x" className="size-10" aria-hidden />
            }
            title="No agents match"
            description="Nothing matches this search and status. Clear the filters to see every agent."
            action={{ label: "Clear filters", onClick: clearFilters }}
          />
        </div>
      ) : (
        <div
          className={cn(
            GRID,
            "transition-opacity",
            isFetching && !isLoading && "opacity-70",
          )}
          aria-busy={isFetching}
        >
          {visible.map((agent) => (
            <AgentCard
              key={agent.id}
              agent={agent}
              channels={channelsFor(agent.id)}
              toggling={toggle.isPending(agent.id)}
              onEdit={() =>
                setSheet({ mode: "edit", id: agent.id, name: agent.name })
              }
              onDelete={() => setToDelete(agent)}
              onToggle={(next) => toggle.toggle(agent, next)}
            />
          ))}
        </div>
      )}

      <AgentSheet target={sheet} onTargetChange={setSheet} />

      <AlertDialog
        open={!!toDelete}
        onOpenChange={(open) => !open && !deleting && setToDelete(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {toDelete?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleteChannels.length > 0
                ? `${deleteChannels.map((c) => c.name).join(", ")} ${deleteChannels.length === 1 ? "uses" : "use"} this agent and will switch to the default settings. `
                : ""}
              This can&apos;t be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={deleting}
              onClick={(e) => {
                e.preventDefault();
                confirmDelete();
              }}
            >
              {deleting ? (
                <>
                  <Icon
                    icon="lucide:loader-2"
                    className="size-4 animate-spin"
                    aria-hidden
                  />
                  Deleting…
                </>
              ) : (
                "Delete agent"
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type { TPage, TResponse } from "@palaloe/contracts";
import { useGetChannels } from "@/app/(protected)/accounts/_api";
import { AgentFace } from "@/components/agent-face";
import { EmptyState } from "@/components/empty-state";
import { ErrorState } from "@/components/error-state";
import { Icon } from "@/components/icon";
import { AiOffNotice } from "@/components/onboarding/ai-off-notice";
import { Page, RefreshFailed } from "@/components/page";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { logoOf } from "@/constants/platforms";
import { updateAiAgentConfig } from "@/services/ai-agent-config";
import { cn } from "@/utils/classname";
import {
  AGENTS_KEY,
  agentKey,
  errorMessage,
  languageLabel,
  useAgents,
  type Agent,
  type AgentChannel,
} from "./agent-parts";

type AgentsResponse = TResponse<TPage<Agent>>;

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
    } catch (err) {
      queryClient.setQueryData<AgentsResponse>(AGENTS_KEY, (old) =>
        patchAgent(old, agent.id, { isActive: !next }),
      );
      toast.error(`Couldn't turn ${agent.name} ${next ? "on" : "off"}`, {
        description: errorMessage(err),
      });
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

/** One of the cast: its face, how it greets, where it works. */
function AgentCard({
  agent,
  channels,
  toggling,
  onToggle,
}: {
  agent: Agent;
  channels: AgentChannel[];
  toggling: boolean;
  onToggle: (next: boolean) => void;
}) {
  const says = agent.welcomeMessage?.trim();
  return (
    <li className="group/agent relative flex flex-col">
      <div className="flex items-start justify-between">
        <AgentFace seed={agent.id} on={agent.isActive} size={76} />
        <Switch
          checked={agent.isActive}
          disabled={toggling}
          onCheckedChange={onToggle}
          aria-label={`${agent.name} answers customers`}
          className="relative z-10"
        />
      </div>
      <h2 className="font-display mt-4 text-lg leading-6 font-bold tracking-[-0.02em]">
        {/* The whole of it opens the agent; the switch lies above. */}
        <Link
          href={`/ai-agents/${agent.id}`}
          className="group-hover/agent:decoration-input underline decoration-transparent decoration-2 underline-offset-4 transition-colors after:absolute after:-inset-3 after:rounded-2xl focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-[color-mix(in_srgb,var(--ring)_50%,transparent)]"
        >
          {agent.name}
        </Link>
      </h2>
      <p className="text-muted-foreground mt-0.5 line-clamp-2 text-sm">
        {agent.description?.trim() || agent.systemPrompt}
      </p>
      {says ? (
        <p
          className={cn(
            "mt-3.5 line-clamp-3 w-fit max-w-full rounded-2xl rounded-tl-md px-3.5 py-2 text-sm",
            agent.isActive ? "bg-brand-soft" : "bg-muted",
          )}
        >
          {says}
        </p>
      ) : null}
      <p className="text-subtle-foreground mt-3.5 flex h-5 items-center gap-2 text-xs">
        {channels.length > 0
          ? channels.map((channel) => (
              <Icon
                key={channel.id}
                icon={logoOf(channel)}
                className="size-4"
                aria-label={channel.name}
              />
            ))
          : "On no channel"}
        <span className="ml-auto">
          {languageLabel(agent.language)},{" "}
          {agent.isFormal ? "formal" : "casual"}
        </span>
      </p>
    </li>
  );
}

const GRID =
  "grid gap-x-16 gap-y-14 px-(--gutter) pt-8 pb-14 sm:grid-cols-2 2xl:grid-cols-4 xl:grid-cols-3";

/** Everyone who answers for the shop. */
export default function Container() {
  const { data, isLoading, isError, isFetching, refetch } = useAgents();
  const channelsQuery = useGetChannels(CHANNEL_PARAMS);
  const { toggle, isPending } = useToggleActive();
  const agents = useMemo(
    () =>
      [...(data?.content?.entries ?? [])].sort(
        (a, b) =>
          Number(b.isActive) - Number(a.isActive) ||
          a.name.localeCompare(b.name),
      ),
    [data],
  );
  const channels = (channelsQuery.data?.content?.entries ??
    []) as AgentChannel[];

  return (
    <Page
      busy={isFetching && !isLoading}
      actions={
        agents.length > 0 ? (
          <Button asChild size="sm">
            <Link href="/ai-agents/new">
              <Icon icon="solar:add-linear" aria-hidden />
              New agent
            </Link>
          </Button>
        ) : null
      }
    >
      <AiOffNotice />
      {isError && data ? (
        <RefreshFailed
          what="the agents"
          onRetry={() => void refetch()}
          retrying={isFetching}
        />
      ) : null}
      {isError && !data ? (
        <ErrorState
          title="Couldn't load agents"
          onRetry={() => void refetch()}
        />
      ) : isLoading ? (
        <ul className={GRID} aria-busy="true">
          {[0, 1, 2].map((i) => (
            <li key={i} className="flex flex-col gap-3">
              <Skeleton className="size-19 rounded-full rounded-bl-xl" />
              <Skeleton className="mt-2 h-5 w-40" />
              <Skeleton className="h-3.5 w-52" />
              <Skeleton className="mt-1 h-9 w-56 rounded-2xl" />
            </li>
          ))}
        </ul>
      ) : agents.length === 0 ? (
        <EmptyState
          icon={<AgentFace seed="first" size={48} className="size-12!" />}
          title="No agents yet"
          description="Give the AI a voice and its own instructions."
          action={{ label: "New agent", href: "/ai-agents/new" }}
        />
      ) : (
        <ul className={GRID}>
          {agents.map((agent) => (
            <AgentCard
              key={agent.id}
              agent={agent}
              channels={channels.filter(
                ({ agentConfigId }) => agentConfigId === agent.id,
              )}
              toggling={isPending(agent.id)}
              onToggle={(next) => void toggle(agent, next)}
            />
          ))}
        </ul>
      )}
    </Page>
  );
}

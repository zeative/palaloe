"use client";

import { Icon } from "@iconify/react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/utils/classname";
import {
  PLATFORM,
  StatusLabel,
  languageLabel,
  modelLabel,
  type Agent,
  type AgentChannel,
} from "./agent-parts";

export type ChannelsState = {
  status: "loading" | "error" | "ready";
  list: AgentChannel[];
};

function UsedOn({ channels }: { channels: ChannelsState }) {
  if (channels.status === "loading") return <Skeleton className="h-4 w-32" />;
  if (channels.status === "error")
    return (
      <span className="text-muted-foreground text-xs">
        Channels unavailable
      </span>
    );
  if (channels.list.length === 0)
    return (
      <span className="text-muted-foreground text-xs">
        Not used on any channel
      </span>
    );
  return (
    <ul
      className="flex min-w-0 flex-wrap gap-1.5"
      aria-label="Channels using this agent"
    >
      {channels.list.map((c) => {
        const platform = PLATFORM[c.type];
        return (
          <li
            key={c.id}
            className="inline-flex max-w-full min-w-0 items-center gap-1 rounded-md border px-1.5 py-0.5 text-xs"
          >
            {platform ? (
              <Icon
                icon={platform.logo}
                className="size-3 shrink-0"
                aria-label={platform.label}
              />
            ) : (
              <Icon
                icon="lucide:message-circle"
                className="text-muted-foreground size-3 shrink-0"
                aria-hidden
              />
            )}
            <span className="truncate">{c.name}</span>
          </li>
        );
      })}
    </ul>
  );
}

export function AgentCard({
  agent,
  channels,
  toggling,
  onEdit,
  onDelete,
  onToggle,
}: {
  agent: Agent;
  channels: ChannelsState;
  toggling: boolean;
  onEdit: () => void;
  onDelete: () => void;
  onToggle: (next: boolean) => void;
}) {
  const model = modelLabel(agent.modelOverride);
  const summary = agent.description?.trim() || agent.systemPrompt?.trim();

  return (
    <article className="bg-card focus-within:ring-ring hover:border-foreground/20 relative flex h-full flex-col rounded-xl border shadow-sm transition-colors focus-within:ring-2">
      <div className="flex flex-1 flex-col gap-3 p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-0.5">
            {/* Stretched over the card, so clicking anywhere opens the editor. */}
            <button
              type="button"
              onClick={onEdit}
              className="truncate text-left text-sm font-semibold tracking-tight after:absolute after:inset-0 after:rounded-xl focus-visible:outline-none"
            >
              {agent.name}
            </button>
          </div>
          <StatusLabel active={agent.isActive} />
        </div>

        {summary ? (
          <p
            className={cn(
              "text-muted-foreground line-clamp-2 text-sm leading-relaxed",
              !agent.description?.trim() && "font-mono text-xs",
            )}
          >
            {summary}
          </p>
        ) : (
          <p className="text-muted-foreground/70 text-sm italic">
            No description
          </p>
        )}

        <div className="mt-auto flex flex-col gap-2 pt-1">
          <div className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
            <span className="inline-flex items-center gap-1">
              <Icon icon="logos:openai-icon" className="size-3" aria-hidden />
              {model ?? "Default model"}
            </span>
            <span>{languageLabel(agent.language)}</span>
            <span>{agent.isFormal ? "Formal" : "Casual"}</span>
          </div>
          <UsedOn channels={channels} />
        </div>
      </div>

      <div className="relative z-10 flex items-center justify-between gap-2 border-t px-5 py-2.5">
        <div className="text-muted-foreground flex items-center gap-2 text-xs">
          <Switch
            checked={agent.isActive}
            disabled={toggling}
            onCheckedChange={onToggle}
            aria-label={
              agent.isActive
                ? `Deactivate ${agent.name}`
                : `Activate ${agent.name}`
            }
          />
          <Icon
            icon="lucide:loader-2"
            className={cn("size-3.5 animate-spin", !toggling && "invisible")}
            aria-hidden
          />
        </div>
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="xs"
              className="size-7 p-0"
              aria-label={`More actions for ${agent.name}`}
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
              onSelect={onDelete}
            >
              <Icon icon="lucide:trash-2" className="size-4" aria-hidden />
              Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </article>
  );
}

export function AgentCardSkeleton() {
  return (
    <div className="bg-card flex h-full flex-col rounded-xl border shadow-sm">
      <div className="flex flex-1 flex-col gap-3 p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-1 flex-col gap-1.5">
            <Skeleton className="h-4 w-3/5" />
            <Skeleton className="h-3 w-1/4" />
          </div>
          <Skeleton className="h-4 w-14" />
        </div>
        <div className="flex flex-col gap-1.5">
          <Skeleton className="h-3.5 w-full" />
          <Skeleton className="h-3.5 w-2/3" />
        </div>
        <div className="mt-auto flex flex-col gap-2 pt-1">
          <Skeleton className="h-3 w-1/2" />
          <Skeleton className="h-5 w-2/5" />
        </div>
      </div>
      <div className="flex items-center justify-between border-t px-5 py-3">
        <Skeleton className="h-5 w-24" />
        <Skeleton className="size-6" />
      </div>
    </div>
  );
}

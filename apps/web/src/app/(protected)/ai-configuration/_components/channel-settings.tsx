"use client";

import { useState } from "react";
import { Icon } from "@iconify/react";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { SectionCard } from "@/components/analytics/section-card";
import { EmptyState } from "@/components/empty-state";
import { ErrorState } from "@/components/error-state";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
import {
  PLATFORM_META,
  isMarketplacePlatform,
  type TPlatform,
} from "@/constants/platforms";
import { getError } from "@/utils/api";
import { cn } from "@/utils/classname";
import {
  useGetAiAgentConfigs,
  useGetChannels,
  useUpdateChannelAgentConfig,
  useUpdateChannelAutomationToggles,
  type ReplyGuardMode,
} from "../../accounts/_api";
import {
  ReplyGuardLogsDialog,
  type GuardLogChannel,
} from "./reply-guard-logs-dialog";
import {
  SettingList,
  SettingRow,
  SettingsGroupHeading,
  UpdatingMarker,
} from "./setting-row";

type Channel = {
  id: string;
  name: string;
  type: TPlatform;
  phone?: string | null;
  instagramUsername?: string | null;
  agentConfigId: string | null;
  agentConfig?: { id: string; name: string } | null;
  chatbotEnabled: boolean;
  commentAutomationEnabled: boolean;
  replyGuardMode: ReplyGuardMode;
};

type ChannelsResponse = { content?: { entries?: Channel[] } };
type Agent = { id: string; name: string };

type ChannelField = "agentConfigId" | "chatbotEnabled" | "replyGuardMode";
type ChannelPatch = Partial<Pick<Channel, ChannelField>>;

// Read and optimistic writes must share this exact key, or the flip silently misses the cache.
const CHANNEL_PARAMS = { rows: 100 };
const CHANNELS_KEY = ["channels", CHANNEL_PARAMS] as const;

const GUARD_MODES: { value: ReplyGuardMode; label: string; hint: string }[] = [
  {
    value: "OFF",
    label: "Off",
    hint: "The AI answers every message, on topic or not.",
  },
  {
    value: "SHADOW",
    label: "Shadow",
    hint: "The AI answers as usual and logs what it would skip. Review the log before going Active.",
  },
  {
    value: "ACTIVE",
    label: "Active",
    hint: "The AI stays silent on off-topic questions and ones the knowledge base can't answer.",
  },
];

const guardLabel = (mode: ReplyGuardMode) =>
  GUARD_MODES.find((m) => m.value === mode)?.label ?? mode;

function patchChannel(
  old: ChannelsResponse | undefined,
  id: string,
  patch: ChannelPatch,
) {
  if (!old?.content?.entries) return old;
  return {
    ...old,
    content: {
      ...old.content,
      entries: old.content.entries.map((c) =>
        c.id === id ? { ...c, ...patch } : c,
      ),
    },
  };
}

// The one write path for every per-channel setting: flip in the cache, send, roll back the single field on failure.
function useChannelSettingMutation() {
  const queryClient = useQueryClient();
  const { mutateAsync: updateAgent } = useUpdateChannelAgentConfig();
  const { mutateAsync: updateToggles } = useUpdateChannelAutomationToggles();
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());

  const save = async <F extends ChannelField>(
    channel: Channel,
    field: F,
    value: Channel[F],
    copy: { success: string; reverted: string },
  ) => {
    const pendingKey = `${channel.id}:${field}`;
    const previous = channel[field];
    setPending((s) => new Set(s).add(pendingKey));
    queryClient.setQueryData<ChannelsResponse>(CHANNELS_KEY, (old) =>
      patchChannel(old, channel.id, { [field]: value }),
    );
    await queryClient.cancelQueries({ queryKey: CHANNELS_KEY });
    // Cancelling reverts an in-flight read to its pre-fetch data, so re-apply the flip.
    queryClient.setQueryData<ChannelsResponse>(CHANNELS_KEY, (old) =>
      patchChannel(old, channel.id, { [field]: value }),
    );

    try {
      if (field === "agentConfigId") {
        await updateAgent({
          id: channel.id,
          agentConfigId: value as string | null,
        });
      } else {
        await updateToggles({ id: channel.id, [field]: value });
      }
      toast.success(copy.success);
    } catch (err) {
      queryClient.setQueryData<ChannelsResponse>(CHANNELS_KEY, (old) =>
        patchChannel(old, channel.id, { [field]: previous }),
      );
      toast.error(copy.reverted, { description: getError(err).message });
    } finally {
      setPending((s) => {
        const next = new Set(s);
        next.delete(pendingKey);
        return next;
      });
      queryClient.invalidateQueries({ queryKey: ["channels"] });
    }
  };

  return {
    save,
    isPending: (channelId: string, field: ChannelField) =>
      pending.has(`${channelId}:${field}`),
  };
}

function PendingIcon({ show }: { show: boolean }) {
  return (
    <Icon
      icon="lucide:loader-2"
      className={cn(
        "text-muted-foreground size-3.5 animate-spin",
        !show && "invisible",
      )}
      aria-hidden
    />
  );
}

function OnOff({ on }: { on: boolean }) {
  return (
    <span className="text-muted-foreground w-12 text-xs">
      {on ? "On" : "Off"}
    </span>
  );
}

function ChannelCard({
  channel,
  agents,
  agentsLoading,
  mutation,
  onRequestActive,
  onOpenLog,
}: {
  channel: Channel;
  agents: Agent[];
  agentsLoading: boolean;
  mutation: ReturnType<typeof useChannelSettingMutation>;
  onRequestActive: (channel: Channel) => void;
  onOpenLog: (channel: GuardLogChannel) => void;
}) {
  const { save, isPending } = mutation;
  const platform = PLATFORM_META[channel.type] ?? PLATFORM_META.WHATSAPP;
  const handle = isMarketplacePlatform(channel.type)
    ? null
    : channel.type === "WHATSAPP"
      ? channel.phone
      : channel.instagramUsername && `@${channel.instagramUsername}`;
  const agentName = (id: string | null) =>
    id
      ? (agents.find((a) => a.id === id)?.name ??
        channel.agentConfig?.name ??
        "the assigned agent")
      : "the default settings";
  // Keeps the trigger labelled while agents load or when the assigned agent isn't in the first page.
  const assignedMissing =
    !!channel.agentConfigId &&
    !agents.some((a) => a.id === channel.agentConfigId);
  const guardHint = GUARD_MODES.find(
    (m) => m.value === channel.replyGuardMode,
  )?.hint;
  // Shopee's Open Platform rules forbid chatbot replies; the API refuses it too.
  const aiForbidden = channel.type === "SHOPEE";

  return (
    <SectionCard
      title={channel.name}
      description={handle || platform.label}
      action={
        <span className="inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs font-medium">
          <Icon icon={platform.logo} className="size-3.5" aria-hidden />
          {platform.label}
        </span>
      }
    >
      <SettingList>
        <SettingRow
          label="AI agent"
          description="The persona that answers on this channel."
        >
          <PendingIcon show={isPending(channel.id, "agentConfigId")} />
          <Select
            value={channel.agentConfigId ?? "none"}
            disabled={isPending(channel.id, "agentConfigId")}
            onValueChange={(val) => {
              const next = val === "none" ? null : val;
              save(channel, "agentConfigId", next, {
                success: `${channel.name} now uses ${agentName(next)}`,
                reverted: `Couldn't change the agent for ${channel.name}. It still uses ${agentName(channel.agentConfigId)}.`,
              });
            }}
          >
            <SelectTrigger
              className="h-9 w-full sm:w-56"
              aria-label={`AI agent for ${channel.name}`}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Default (global settings)</SelectItem>
              {assignedMissing && channel.agentConfigId ? (
                <SelectItem value={channel.agentConfigId}>
                  {channel.agentConfig?.name ??
                    (agentsLoading ? "Loading…" : "Assigned agent")}
                </SelectItem>
              ) : null}
              {agents.map((agent) => (
                <SelectItem key={agent.id} value={agent.id}>
                  {agent.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </SettingRow>

        <SettingRow
          label="AI auto-reply"
          description={
            aiForbidden
              ? "Shopee doesn't allow chatbot replies in buyer chats, so your team answers every Shopee chat."
              : "The AI answers incoming messages. Off leaves every chat to your team."
          }
          htmlFor={`chatbot-${channel.id}`}
        >
          <PendingIcon show={isPending(channel.id, "chatbotEnabled")} />
          <Switch
            id={`chatbot-${channel.id}`}
            checked={channel.chatbotEnabled && !aiForbidden}
            disabled={aiForbidden || isPending(channel.id, "chatbotEnabled")}
            onCheckedChange={(on) =>
              save(channel, "chatbotEnabled", on, {
                success: `AI auto-reply turned ${on ? "on" : "off"} for ${channel.name}`,
                reverted: `Couldn't turn ${on ? "on" : "off"} AI auto-reply for ${channel.name}. It's back ${on ? "off" : "on"}.`,
              })
            }
          />
          <OnOff on={channel.chatbotEnabled && !aiForbidden} />
        </SettingRow>

        <SettingRow label="Knowledge guard" description={guardHint}>
          <PendingIcon show={isPending(channel.id, "replyGuardMode")} />
          <Select
            value={channel.replyGuardMode}
            disabled={isPending(channel.id, "replyGuardMode")}
            onValueChange={(val) => {
              const mode = val as ReplyGuardMode;
              if (mode === "ACTIVE") return onRequestActive(channel);
              save(channel, "replyGuardMode", mode, {
                success: `Knowledge guard set to ${guardLabel(mode)} on ${channel.name}`,
                reverted: `Couldn't change the knowledge guard on ${channel.name}. It's still ${guardLabel(channel.replyGuardMode)}.`,
              });
            }}
          >
            <SelectTrigger
              className="h-9 w-28"
              aria-label={`Knowledge guard for ${channel.name}`}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {GUARD_MODES.map((m) => (
                <SelectItem key={m.value} value={m.value}>
                  {m.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              onOpenLog({
                id: channel.id,
                name: channel.name,
                type: channel.type,
              })
            }
          >
            <Icon icon="lucide:list" className="size-4" aria-hidden />
            Log
          </Button>
        </SettingRow>
      </SettingList>
    </SectionCard>
  );
}

function ChannelsSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-2" aria-busy="true">
      {[0, 1].map((card) => (
        <div key={card} className="bg-card rounded-xl border shadow-sm">
          <div className="flex items-start justify-between gap-3 border-b px-5 py-4">
            <div className="flex flex-col gap-1.5">
              <Skeleton className="h-4 w-36" />
              <Skeleton className="h-3 w-28" />
            </div>
            <Skeleton className="h-6 w-24" />
          </div>
          <div className="flex flex-col divide-y p-5">
            {[0, 1, 2, 3].map((row) => (
              <div
                key={row}
                className="flex items-center justify-between gap-6 py-4 first:pt-0 last:pb-0"
              >
                <div className="flex flex-col gap-1.5">
                  <Skeleton className="h-4 w-32" />
                  <Skeleton className="h-3 w-56" />
                </div>
                <Skeleton className="h-9 w-28" />
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export function ChannelSettings() {
  const { data, isLoading, isError, isFetching, refetch } =
    useGetChannels(CHANNEL_PARAMS);
  const { data: agentsData, isLoading: agentsLoading } = useGetAiAgentConfigs({
    rows: 100,
  });
  const mutation = useChannelSettingMutation();
  const [confirmActive, setConfirmActive] = useState<Channel | null>(null);
  const [logChannel, setLogChannel] = useState<GuardLogChannel | null>(null);

  const channels: Channel[] =
    (data as ChannelsResponse | undefined)?.content?.entries ?? [];
  const agents: Agent[] = agentsData?.content?.entries ?? [];

  const switchToActive = () => {
    if (!confirmActive) return;
    const channel = confirmActive;
    setConfirmActive(null);
    mutation.save(channel, "replyGuardMode", "ACTIVE", {
      success: `Knowledge guard is Active on ${channel.name}`,
      reverted: `Couldn't switch ${channel.name} to Active. It's still ${guardLabel(channel.replyGuardMode)}.`,
    });
  };

  return (
    <div className="flex flex-col gap-4">
      <SettingsGroupHeading
        title="Channels"
        description="How the AI replies on each connected account. Changes save as you make them."
        aside={isFetching && !isLoading ? <UpdatingMarker /> : null}
      />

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
            Couldn&apos;t refresh channels. Showing the last loaded settings.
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
        <ChannelsSkeleton />
      ) : isError && !data ? (
        <div className="bg-card rounded-xl border shadow-sm">
          <ErrorState
            title="Couldn't load channels"
            description="Channel AI settings didn't load. Nothing was changed."
            onRetry={() => refetch()}
          />
        </div>
      ) : channels.length === 0 ? (
        <div className="bg-card rounded-xl border shadow-sm">
          <EmptyState
            icon={<Icon icon="lucide:plug" className="size-10" aria-hidden />}
            title="No channels connected"
            description="Connect a WhatsApp or Instagram account to choose how the AI replies there."
            action={{ label: "Go to Accounts", href: "/accounts" }}
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
          {channels.map((channel) => (
            <ChannelCard
              key={channel.id}
              channel={channel}
              agents={agents}
              agentsLoading={agentsLoading}
              mutation={mutation}
              onRequestActive={setConfirmActive}
              onOpenLog={setLogChannel}
            />
          ))}
        </div>
      )}

      <AlertDialog
        open={!!confirmActive}
        onOpenChange={(open) => !open && setConfirmActive(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Switch {confirmActive?.name} to Active?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Customers will get no AI reply to off-topic questions or ones the
              knowledge base can&apos;t answer. Check the log first to see which
              messages that affects.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <Button
              variant="outline"
              onClick={() => {
                if (confirmActive)
                  setLogChannel({
                    id: confirmActive.id,
                    name: confirmActive.name,
                    type: confirmActive.type,
                  });
                setConfirmActive(null);
              }}
            >
              Review log
            </Button>
            <AlertDialogAction onClick={switchToActive}>
              Switch to Active
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <ReplyGuardLogsDialog
        channel={logChannel}
        onOpenChange={(open) => !open && setLogChannel(null)}
      />
    </div>
  );
}

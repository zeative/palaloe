"use client";

import { type TCrmAiAudience, canHaveGroups } from "@palaloe/contracts";
import { inWords, t } from "@/i18n";
import { isOffered } from "@/services/channels";
import { useState } from "react";
import { AccountTag } from "@/components/account-tag";
import { Icon } from "@/components/icon";
import { toast } from "sonner";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Section } from "@/components/page";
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
import { PLATFORM_META, logoOf, type TPlatform } from "@/constants/platforms";
import { getAiGlobalConfig } from "@/services/ai-global-config";
import { getError } from "@/utils/api";
import { cn } from "@/utils/classname";
import {
  useGetAiAgentConfigs,
  useGetChannels,
  useUpdateChannelAgentConfig,
  useUpdateChannelAutomationToggles,
  type ReplyGuardMode,
} from "../../accounts/_api";
import { ReachDialog, reachOf } from "./reach-dialog";
import {
  ReplyGuardLogsDialog,
  type GuardLogChannel,
} from "./reply-guard-logs-dialog";
type Channel = {
  id: string;
  name: string;
  type: TPlatform;
  phone?: string | null;
  instagramUsername?: string | null;
  agentConfigId: string | null;
  agentConfig?: { id: string; name: string } | null;
  sample: boolean;
  canSend: boolean;
  chatbotEnabled: boolean;
  replyGuardMode: ReplyGuardMode;
  externalChannelId: string;
  /** Its groups come in at all. */
  groups: boolean;
  answersGroups: boolean;
  answersNewGroups: boolean;
  callWords: string[];
  answersTo: TCrmAiAudience;
};

type ChannelsResponse = { content?: { entries?: Channel[] } };
type Agent = { id: string; name: string };

type ChannelField =
  | "agentConfigId"
  | "chatbotEnabled"
  | "replyGuardMode"
  | "answersGroups"
  | "answersNewGroups"
  | "callWords"
  | "answersTo";
type ChannelPatch = Partial<Pick<Channel, ChannelField>>;

// Read and optimistic writes must share this exact key, or the flip silently misses the cache.
const CHANNEL_PARAMS = { rows: 100 };
const CHANNELS_KEY = ["channels", CHANNEL_PARAMS] as const;

/** What the AI does with a question its knowledge does not cover. */
const GUARD_MODES = inWords(
  (): Record<ReplyGuardMode, { label: string; hint: string }> => ({
    OFF: { label: t("Answers anyway"), hint: t("Off topic too") },
    SHADOW: {
      label: t("Trial run"),
      hint: t("Answers, and logs what it would skip"),
    },
    ACTIVE: { label: t("Stays silent"), hint: t("Leaves it to your team") },
  }),
);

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
    failed: string,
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
    } catch (err) {
      queryClient.setQueryData<ChannelsResponse>(CHANNELS_KEY, (old) =>
        patchChannel(old, channel.id, { [field]: previous }),
      );
      toast.error(failed, { description: getError(err).message });
    } finally {
      setPending((s) => {
        const next = new Set(s);
        next.delete(pendingKey);
        return next;
      });
      queryClient.invalidateQueries({ queryKey: ["channels"] });
      // In which of them it is on goes along.
      queryClient.invalidateQueries({ queryKey: ["channel-groups"] });
    }
  };

  return {
    save,
    isPending: (channelId: string, field: ChannelField) =>
      pending.has(`${channelId}:${field}`),
  };
}

function ChannelRow({
  channel,
  agents,
  agentsLoading,
  mutation,
  onRequestActive,
  onOpenLog,
  onOpenReach,
}: {
  channel: Channel;
  agents: Agent[];
  agentsLoading: boolean;
  mutation: ReturnType<typeof useChannelSettingMutation>;
  onRequestActive: (channel: Channel) => void;
  onOpenLog: (channel: GuardLogChannel) => void;
  onOpenReach: (channel: Channel) => void;
}) {
  const { save, isPending } = mutation;
  const platform = PLATFORM_META[channel.type] ?? PLATFORM_META.WHATSAPP;
  // Keeps the trigger labelled while agents load or when the assigned agent isn't in the first page.
  const assignedMissing =
    !!channel.agentConfigId &&
    !agents.some((a) => a.id === channel.agentConfigId);
  // Shopee's Open Platform rules forbid chatbot replies; the API refuses it too.
  const aiForbidden = channel.type === "SHOPEE";
  const failed = t("Couldn't change {name}", { name: channel.name });

  return (
    <li className="flex min-h-12 flex-wrap items-center gap-x-3 gap-y-2 border-b py-2 first:pt-0 last:border-b-0 last:pb-0">
      <span className="flex min-w-0 flex-1 basis-32 items-center gap-2.5">
        <Icon
          icon={logoOf(channel)}
          className="size-[1.125rem] shrink-0"
          aria-label={platform.label}
        />
        <AccountTag accountId={channel.id} />
        <span
          title={channel.canSend ? undefined : t("Not connected")}
          className={cn("truncate text-sm", !channel.canSend && "opacity-45")}
        >
          {channel.name}
        </span>
      </span>
      {aiForbidden ? (
        <span className="text-subtle-foreground text-xs">
          {t("Shopee allows no AI replies")}
        </span>
      ) : (
        <>
          {/* What it does there matters once it answers there. */}
          {channel.chatbotEnabled ? (
            <span className="flex flex-wrap items-center gap-1.5 @max-2xl:order-last @max-2xl:basis-full">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => onOpenReach(channel)}
                aria-label={t("Whom it answers on {name}", {
                  name: channel.name,
                })}
                className="text-muted-foreground gap-1.5 px-2 font-normal @max-2xl:-ml-2 @max-2xl:basis-full @max-2xl:justify-start"
              >
                <Icon
                  icon="solar:users-group-rounded-linear"
                  className="size-4"
                  aria-hidden
                />
                {reachOf(channel)}
              </Button>
              <Select
                value={channel.agentConfigId ?? "none"}
                disabled={isPending(channel.id, "agentConfigId")}
                onValueChange={(val) =>
                  save(
                    channel,
                    "agentConfigId",
                    val === "none" ? null : val,
                    failed,
                  )
                }
              >
                <SelectTrigger
                  className="h-8 w-40 @max-2xl:flex-1"
                  aria-label={t("Agent on {name}", { name: channel.name })}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">{t("Default")}</SelectItem>
                  {assignedMissing && channel.agentConfigId ? (
                    <SelectItem value={channel.agentConfigId}>
                      {channel.agentConfig?.name ??
                        (agentsLoading ? t("Loading…") : t("Assigned agent"))}
                    </SelectItem>
                  ) : null}
                  {agents.map((agent) => (
                    <SelectItem key={agent.id} value={agent.id}>
                      {agent.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select
                value={channel.replyGuardMode}
                disabled={isPending(channel.id, "replyGuardMode")}
                onValueChange={(val) => {
                  const mode = val as ReplyGuardMode;
                  if (mode === "ACTIVE") return onRequestActive(channel);
                  save(channel, "replyGuardMode", mode, failed);
                }}
              >
                <SelectTrigger
                  className="h-8 w-40 @max-2xl:flex-1"
                  aria-label={t("When it doesn't know, on {name}", {
                    name: channel.name,
                  })}
                >
                  <SelectValue>
                    {GUARD_MODES()[channel.replyGuardMode].label}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(GUARD_MODES()) as ReplyGuardMode[]).map(
                    (mode) => (
                      <SelectItem key={mode} value={mode}>
                        <span className="flex flex-col">
                          {GUARD_MODES()[mode].label}
                          <span className="text-subtle-foreground text-xs">
                            {GUARD_MODES()[mode].hint}
                          </span>
                        </span>
                      </SelectItem>
                    ),
                  )}
                </SelectContent>
              </Select>
              {channel.replyGuardMode === "OFF" ? null : (
                <Button
                  variant="ghost"
                  size="xs"
                  onClick={() =>
                    onOpenLog({
                      id: channel.id,
                      name: channel.name,
                      type: channel.type,
                    })
                  }
                >
                  {t("Log")}
                </Button>
              )}
            </span>
          ) : null}
          <Switch
            checked={channel.chatbotEnabled}
            disabled={isPending(channel.id, "chatbotEnabled")}
            onCheckedChange={(on) =>
              save(channel, "chatbotEnabled", on, failed)
            }
            aria-label={t("The AI answers on {name}", { name: channel.name })}
          />
        </>
      )}
    </li>
  );
}

export function AnswersOn() {
  const { data, isLoading, isError, isFetching, refetch } =
    useGetChannels(CHANNEL_PARAMS);
  const { data: agentsData, isLoading: agentsLoading } = useGetAiAgentConfigs({
    rows: 100,
  });
  const { data: config } = useQuery({
    queryKey: ["ai-global-config"],
    queryFn: async () => (await getAiGlobalConfig()).content,
  });
  const mutation = useChannelSettingMutation();
  const [confirmActive, setConfirmActive] = useState<Channel | null>(null);
  const [logChannel, setLogChannel] = useState<GuardLogChannel | null>(null);
  const [reachId, setReachId] = useState<string | null>(null);

  const channels = (
    (data as ChannelsResponse | undefined)?.content?.entries ?? []
  ).filter((channel) => isOffered(channel, channel.chatbotEnabled));
  const agents: Agent[] = agentsData?.content?.entries ?? [];
  const reached = channels.find(({ id }) => id === reachId);

  // Without a channel there is nowhere to answer, and other pages say so.
  if (!isLoading && channels.length === 0 && !isError) return null;

  return (
    <>
      <Section id="answers-on" title={t("Answers on")} className="border-b!">
        {isError && !data ? (
          <Button
            variant="outline"
            size="sm"
            className="w-fit"
            onClick={() => void refetch()}
            isLoading={isFetching}
          >
            {t("Couldn't load your channels. Retry")}
          </Button>
        ) : isLoading ? (
          <div className="flex flex-col gap-5 py-1" aria-busy="true">
            {["w-1/3", "w-1/4"].map((width) => (
              <Skeleton key={width} className={cn("h-4", width)} />
            ))}
          </div>
        ) : (
          <ul>
            {channels.map((channel) => (
              <ChannelRow
                key={channel.id}
                channel={channel}
                agents={agents}
                agentsLoading={agentsLoading}
                mutation={mutation}
                onRequestActive={setConfirmActive}
                onOpenLog={setLogChannel}
                onOpenReach={({ id }) => setReachId(id)}
              />
            ))}
          </ul>
        )}
      </Section>

      <ConfirmDialog
        open={!!confirmActive}
        onOpenChange={(open) => !open && setConfirmActive(null)}
        title={t("Stay silent on {name}?", { name: confirmActive?.name })}
        description={t("Your team answers what the AI doesn't know.")}
        confirmLabel={t("Stay silent")}
        onConfirm={() => {
          if (!confirmActive) return;
          const channel = confirmActive;
          setConfirmActive(null);
          void mutation.save(
            channel,
            "replyGuardMode",
            "ACTIVE",
            t("Couldn't change {name}", { name: channel.name }),
          );
        }}
      />

      {reached ? (
        <ReachDialog
          channel={reached}
          hasGroups={canHaveGroups(reached) && reached.groups}
          isServer={reached.type === "DISCORD"}
          hasTeam={(config?.team.length ?? 0) > 0}
          onChange={(patch) => {
            for (const [field, value] of Object.entries(patch)) {
              void mutation.save(
                reached,
                field as ChannelField,
                value as Channel[ChannelField],
                t("Couldn't change {name}", { name: reached.name }),
              );
            }
          }}
          onClose={() => setReachId(null)}
        />
      ) : null}

      <ReplyGuardLogsDialog
        channel={logChannel}
        onOpenChange={(open) => !open && setLogChannel(null)}
      />
    </>
  );
}

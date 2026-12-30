"use client";

import { t } from "@/i18n";
import { isOffered } from "@/services/channels";
import { cn } from "@/utils/classname";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import {
  useGetChannels,
  useUpdateChannelAgentConfig,
  useUpdateChannelAutomationToggles,
} from "@/app/(protected)/accounts/_api";
import { Icon } from "@/components/icon";
import { AddChannelButton } from "@/components/onboarding/add-channel";
import { useAiOff } from "@/components/onboarding/ai-off-notice";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { PLATFORM_META, logoOf } from "@/constants/platforms";
import { errorMessage, type AgentChannel } from "./agent-parts";

type Channel = AgentChannel & {
  sample: boolean;
  canSend: boolean;
  chatbotEnabled: boolean;
  agentConfig?: { name: string } | null;
};

const isMine = ({ agentConfigId, chatbotEnabled }: Channel, agentId: string) =>
  chatbotEnabled && agentConfigId === agentId;

/** The channels this agent answers: turning one on gives it to this agent. */
export function AnswersOn({ agentId }: { agentId: string }) {
  const queryClient = useQueryClient();
  const { data, isLoading } = useGetChannels({ rows: 100 });
  const { mutateAsync: assign } = useUpdateChannelAgentConfig();
  const { mutateAsync: setReplies } = useUpdateChannelAutomationToggles();
  const [busy, setBusy] = useState<string | null>(null);
  const off = useAiOff();
  const channels = ((data?.content?.entries ?? []) as Channel[]).filter(
    // Shopee's rules forbid chatbots, and the sample shop is nobody's.
    (channel) =>
      channel.type !== "SHOPEE" && isOffered(channel, isMine(channel, agentId)),
  );

  const change = async (channel: Channel, on: boolean) => {
    setBusy(channel.id);
    try {
      await assign({ id: channel.id, agentConfigId: on ? agentId : null });
      // Its own switch: without it nobody would answer there.
      if (on !== channel.chatbotEnabled)
        await setReplies({ id: channel.id, chatbotEnabled: on });
    } catch (err) {
      toast.error(t("Couldn't change {name}", { name: channel.name }), {
        description: errorMessage(err),
      });
    } finally {
      await queryClient.invalidateQueries({ queryKey: ["channels"] });
      setBusy(null);
    }
  };

  return (
    <section>
      <h2 className="text-subtle-foreground mb-1 text-xs font-medium">
        {t("Answers on")}
      </h2>
      {isLoading ? (
        <div className="flex flex-col gap-4 py-3">
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-4/5" />
        </div>
      ) : channels.length === 0 ? (
        <div className="py-2">
          <AddChannelButton />
        </div>
      ) : (
        <ul>
          {channels.map((channel) => {
            const mine = isMine(channel, agentId);
            const other =
              channel.chatbotEnabled && !mine
                ? (channel.agentConfig?.name ?? t("The default"))
                : null;
            return (
              <li
                key={channel.id}
                title={channel.canSend ? undefined : t("Not connected")}
                className={cn(
                  "flex h-11 items-center gap-2.5",
                  !channel.canSend && "opacity-45",
                )}
              >
                <Icon
                  icon={logoOf(channel)}
                  className="size-[1.125rem] shrink-0"
                  aria-label={PLATFORM_META[channel.type].label}
                />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm">{channel.name}</span>
                  {other ? (
                    <span className="text-subtle-foreground text-2xs truncate">
                      {t("{other} answers now", { other })}
                    </span>
                  ) : null}
                </span>
                <Switch
                  checked={mine}
                  disabled={busy === channel.id || (off && !mine)}
                  onCheckedChange={(on) => void change(channel, on)}
                  aria-label={t("Answers on {name}", { name: channel.name })}
                />
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

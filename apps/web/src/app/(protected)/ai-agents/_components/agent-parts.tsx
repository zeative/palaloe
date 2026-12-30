"use client";

import {
  CRM_AI_LANGUAGE_AUTO,
  type TPage,
  type TResponse,
} from "@palaloe/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { inWords, t } from "@/i18n";
import {
  deleteAiAgentConfig,
  getAiAgentConfig,
  getAllAiAgentConfig,
} from "@/services/ai-agent-config";
import type {
  AgentType,
  TAiAgentConfigResponse,
} from "@/services/ai-agent-config/types";
import type { TPlatform } from "@/constants/platforms";
import { useMay } from "@/stores/auth";

export type Agent = TAiAgentConfigResponse;

// Same key and params as AI Configuration's agent picker, so both screens share one cache entry.
export const AGENT_PARAMS = { rows: 100 };
export const AGENTS_KEY = ["ai-agent-configs", AGENT_PARAMS] as const;
export const agentKey = (id: string) => ["ai-agent-config", id] as const;

export function useAgents() {
  const enabled = useMay()("ai");
  return useQuery({
    queryKey: AGENTS_KEY,
    queryFn: () => getAllAiAgentConfig(AGENT_PARAMS),
    enabled,
  });
}

export const useAgent = (id: string | null) =>
  useQuery({
    queryKey: agentKey(id ?? ""),
    queryFn: () => getAiAgentConfig(id as string),
    enabled: !!id,
    retry: 1,
  });

const AGENT_TYPES: AgentType[] = ["CUSTOM", "SUPPORT", "KNOWLEDGE", "CRM"];

/** One this build does not know is saved again as a custom one. */
export const agentTypeOf = (type: string) =>
  AGENT_TYPES.find((known) => known === type) ?? "CUSTOM";

export const LANGUAGES = inWords(() => [
  // The customer's own.
  { value: CRM_AI_LANGUAGE_AUTO, label: t("Auto") },
  { value: "id", label: t("Indonesian") },
  { value: "en", label: t("English") },
]);

export const languageLabel = (code: string) =>
  LANGUAGES().find((l) => l.value === code)?.label ?? code.toUpperCase();

export type AgentChannel = {
  id: string;
  name: string;
  type: TPlatform;
  agentConfigId: string | null;
};

export const errorMessage = (err: unknown) =>
  (err as { message?: string } | null)?.message || t("Something went wrong");

/** Asks, deletes, and says what answers on its channels from then on. */
export function useDeleteAgent({ onDeleted }: { onDeleted?: () => void } = {}) {
  const queryClient = useQueryClient();
  const [target, setTarget] = useState<Agent | null>(null);
  const remove = useMutation({
    mutationFn: (agent: Agent) => deleteAiAgentConfig(agent.id),
    onSuccess: (_res, agent) => {
      queryClient.setQueryData<TResponse<TPage<Agent>>>(AGENTS_KEY, (old) =>
        old?.content
          ? {
              ...old,
              content: {
                ...old.content,
                entries: old.content.entries.filter(
                  ({ id }) => id !== agent.id,
                ),
                totalData: Math.max(0, old.content.totalData - 1),
              },
            }
          : old,
      );
      void queryClient.invalidateQueries({ queryKey: ["channels"] });
      toast.success(t("Deleted {name}", { name: agent.name }));
      setTarget(null);
      onDeleted?.();
    },
    onError: (err, agent) =>
      toast.error(t("Couldn't delete {name}", { name: agent.name }), {
        description: errorMessage(err),
      }),
  });
  const dialog = (
    <ConfirmDialog
      open={!!target}
      onOpenChange={(open) => !open && !remove.isPending && setTarget(null)}
      title={t("Delete {name}?", { name: target?.name })}
      description={t("Its channels go back to the default instructions.")}
      confirmLabel={t("Delete")}
      confirmVariant="destructive"
      isConfirming={remove.isPending}
      onConfirm={() => {
        if (target) remove.mutate(target);
      }}
    />
  );
  return { ask: setTarget, dialog };
}

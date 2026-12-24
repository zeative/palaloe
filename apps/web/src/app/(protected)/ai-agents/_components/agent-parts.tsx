"use client";

import { Icon } from "@iconify/react";
import { useQuery } from "@tanstack/react-query";
import { AVAILABLE_MODELS } from "@/app/(protected)/ai-configuration/_components/config-view";
import {
  getAiAgentConfig,
  getAllAiAgentConfig,
} from "@/services/ai-agent-config";
import type {
  AgentType,
  TAiAgentConfigResponse,
} from "@/services/ai-agent-config/types";
import { cn } from "@/utils/classname";

export type Agent = TAiAgentConfigResponse;

// Same key and params as AI Configuration's agent picker, so both screens share one cache entry.
export const AGENT_PARAMS = { rows: 100 };
export const AGENTS_KEY = ["ai-agent-configs", AGENT_PARAMS] as const;
export const agentKey = (id: string) => ["ai-agent-config", id] as const;

export const useAgents = () =>
  useQuery({
    queryKey: AGENTS_KEY,
    queryFn: () => getAllAiAgentConfig(AGENT_PARAMS),
  });

export const useAgent = (id: string | null) =>
  useQuery({
    queryKey: agentKey(id ?? ""),
    queryFn: () => getAiAgentConfig(id as string),
    enabled: !!id,
    retry: 1,
  });

export const AGENT_TYPES: {
  value: AgentType;
  label: string;
  hint: string;
  icon: string;
}[] = [
  {
    value: "CUSTOM",
    label: "Custom",
    hint: "A general persona with your own instructions.",
    icon: "lucide:sparkles",
  },
  {
    value: "SUPPORT",
    label: "Support",
    hint: "Handles questions, complaints and hand-offs.",
    icon: "lucide:headphones",
  },
  {
    value: "KNOWLEDGE",
    label: "Knowledge",
    hint: "Answers from the knowledge base.",
    icon: "lucide:book-open",
  },
  {
    value: "CRM",
    label: "CRM",
    hint: "Works with contacts and leads.",
    icon: "lucide:users",
  },
];

export const agentTypeOf = (type: string) =>
  AGENT_TYPES.find((t) => t.value === type) ?? AGENT_TYPES[0];

export const LANGUAGES = [
  { value: "id", label: "Indonesian" },
  { value: "en", label: "English" },
];

export const languageLabel = (code: string) =>
  LANGUAGES.find((l) => l.value === code)?.label ?? code.toUpperCase();

export const modelLabel = (value?: string | null) =>
  value
    ? (AVAILABLE_MODELS.find((m) => m.value === value)?.label ?? value)
    : null;

export { AVAILABLE_MODELS };

export type Platform = "WHATSAPP" | "INSTAGRAM";
export type AgentChannel = {
  id: string;
  name: string;
  type: Platform;
  agentConfigId: string | null;
};

export const PLATFORM: Record<Platform, { label: string; logo: string }> = {
  WHATSAPP: { label: "WhatsApp", logo: "logos:whatsapp-icon" },
  INSTAGRAM: { label: "Instagram", logo: "brand:instagram" },
};

export const errorMessage = (err: unknown) =>
  (err as { message?: string } | null)?.message || "Something went wrong";

export function StatusLabel({
  active,
  className,
}: {
  active: boolean;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 text-xs font-medium",
        active ? "text-success" : "text-muted-foreground",
        className,
      )}
    >
      <Icon
        icon={active ? "lucide:circle-check" : "lucide:circle-pause"}
        className="size-3.5"
        aria-hidden
      />
      {active ? "Active" : "Inactive"}
    </span>
  );
}

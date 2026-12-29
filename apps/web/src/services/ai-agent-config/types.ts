export type AgentType = "KNOWLEDGE" | "CRM" | "SUPPORT" | "CUSTOM";

export type TAiAgentConfigResponse = {
  id: string;
  name: string;
  description?: string | null;
  agentType: AgentType;
  systemPrompt: string;
  language: string;
  isFormal: boolean;
  splitsReplies: boolean;
  staysOnTopic: boolean;
  welcomeMessage?: string | null;
  fallbackMessage?: string | null;
  escalationMessage?: string | null;
  knowledgeContext?: string | null;
  forbiddenTopics?: string | null;
  maxResponseLength?: number | null;
  temperature?: number | null;
  isActive: boolean;
  modelOverride?: string | null;
  temperatureOverride?: number | null;
  maxTokensOverride?: number | null;
  ragEnabledOverride?: boolean | null;
  createdAt: string;
  updatedAt: string;
};

export type TGetAllAiAgentConfigRequest = {
  page?: number;
  rows?: number;
  searchFilters?: Record<string, string>;
  filters?: Record<string, string>;
  orderKey?: string;
  orderRule?: "asc" | "desc";
};

export type TCreateAiAgentConfigRequest = {
  name: string;
  description?: string;
  agentType?: AgentType;
  systemPrompt: string;
  language?: string;
  isFormal?: boolean;
  splitsReplies?: boolean;
  staysOnTopic?: boolean;
  welcomeMessage?: string;
  fallbackMessage?: string;
  escalationMessage?: string;
  knowledgeContext?: string;
  forbiddenTopics?: string;
  maxResponseLength?: number;
  temperature?: number;
  isActive?: boolean;
  modelOverride?: string;
  temperatureOverride?: number;
  maxTokensOverride?: number;
  ragEnabledOverride?: boolean;
};

export type TUpdateAiAgentConfigRequest = Partial<TCreateAiAgentConfigRequest>;

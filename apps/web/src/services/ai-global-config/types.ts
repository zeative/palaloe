export type ToolConfigItem = {
  name: string;
  enabled: boolean;
  accessLevel: "INTERNAL" | "EXTERNAL";
  description?: string;
  /** False while what it needs is not connected. */
  available?: boolean;
};

export type TAiGlobalConfigResponse = {
  id: string;
  defaultModel: string;
  defaultTemperature: number;
  defaultMaxTokens: number;
  ragEnabled: boolean;
  ragTopK: number;
  ragMinScore: number;
  maxHistoryMessages: number;
  maxRepliesPerChat: number;
  maxRepliesPerHour: number;
  maxRepliesPerDay: number;
  autoTitleEnabled: boolean;
  /** The shop's own people, by number, username or address. */
  team: string[];
  resetWord: string | null;
  remembers: boolean;
  toolConfigs: ToolConfigItem[];
  createdAt: string;
  updatedAt: string;
};

export type TUpdateAiGlobalConfigRequest = {
  defaultModel?: string;
  defaultTemperature?: number;
  defaultMaxTokens?: number;
  ragEnabled?: boolean;
  ragTopK?: number;
  ragMinScore?: number;
  maxHistoryMessages?: number;
  maxRepliesPerChat?: number;
  maxRepliesPerHour?: number;
  maxRepliesPerDay?: number;
  autoTitleEnabled?: boolean;
  team?: string[];
  resetWord?: string | null;
  remembers?: boolean;
  toolConfigs?: ToolConfigItem[];
};

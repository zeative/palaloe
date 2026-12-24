export type ToolConfigItem = {
  name: string;
  enabled: boolean;
  accessLevel: "INTERNAL" | "EXTERNAL";
  description?: string;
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
  autoTitleEnabled: boolean;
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
  autoTitleEnabled?: boolean;
  toolConfigs?: ToolConfigItem[];
};

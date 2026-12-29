import type { TCrmAiAudience } from "@palaloe/contracts";
import { useQuery, useMutation } from "@tanstack/react-query";
import type { TMarketplacePlatform } from "@/constants/platforms";
import { api, getParams, type TListParams } from "@/utils/api";
import { useMay } from "@/stores/auth";

export const useGetChannels = (params: TListParams) => {
  return useQuery({
    queryKey: ["channels", params],
    queryFn: async () => {
      const { data } = await api.get(`/crm/channels?${getParams(params)}`);
      return data;
    },
  });
};

/**
 * Assign or clear a channel's AI agent persona (`null` = use the global config).
 */
export const useUpdateChannelAgentConfig = () => {
  return useMutation({
    mutationFn: async ({
      id,
      agentConfigId,
    }: {
      id: string;
      agentConfigId: string | null;
    }) => {
      const { data } = await api.patch(`/crm/channels/${id}/agent-config`, {
        agentConfigId,
      });
      return data;
    },
  });
};

export type ReplyGuardMode = "OFF" | "SHADOW" | "ACTIVE";

/** Turns AI replies on or off for a channel, and sets how strict they are. */
export const useUpdateChannelAutomationToggles = () => {
  return useMutation({
    mutationFn: async ({
      id,
      ...toggles
    }: {
      id: string;
      chatbotEnabled?: boolean;
      replyGuardMode?: ReplyGuardMode;
      answersGroups?: boolean;
      answersNewGroups?: boolean;
      callWords?: string[];
      answersTo?: TCrmAiAudience;
    }) => {
      const { data } = await api.patch(
        `/crm/channels/${id}/automation-toggles`,
        toggles,
      );
      return data;
    },
  });
};

export type ReplyGuardVerdict =
  "answer" | "off_topic" | "no_knowledge" | "no_answer" | "unavailable";

export type ReplyGuardLogEntry = {
  id: string;
  conversationId: string;
  platform: "INSTAGRAM" | "WHATSAPP";
  mode: ReplyGuardMode;
  verdict: ReplyGuardVerdict;
  silenced: boolean;
  intent: string | null;
  confidence: number | null;
  topScore: number | null;
  message: string;
  createdAt: string;
};

export type ReplyGuardLogs = {
  windowDays: number;
  summary: Record<ReplyGuardVerdict, number> & {
    total: number;
    silenced: number;
  };
  entries: ReplyGuardLogEntry[];
};

export const useGetReplyGuardLogs = (channelId: string | null) => {
  return useQuery({
    queryKey: ["reply-guard-logs", channelId],
    enabled: !!channelId,
    queryFn: async () => {
      const { data } = await api.get(
        `/crm/channels/${channelId}/reply-guard-logs`,
      );
      return data.content as ReplyGuardLogs;
    },
  });
};

export const useGetAiAgentConfigs = (params: TListParams = {}) => {
  return useQuery({
    queryKey: ["ai-agent-configs", params],
    queryFn: async () => {
      const { data } = await api.get(`/crm/ai/agents?${getParams(params)}`);
      return data;
    },
  });
};

// --- Marketplaces (Shopee, TikTok Shop) -------------------------------

export type MarketplacePlatform = TMarketplacePlatform;

export type MarketplaceStatus = Record<
  MarketplacePlatform,
  {
    configured: boolean;
    sandbox: boolean;
    missing: string[];
    webhookUrl: string | null;
    redirectUrl: string | null;
    /** Whether Palaloe can answer this marketplace's chats. */
    replies: boolean;
    /** Whether the AI may answer them (Shopee forbids chatbot replies). */
    aiReplies: boolean;
  }
>;

export const marketplaceStatusKey = ["marketplace-status"] as const;

/** Which marketplaces the API has app credentials for, and what is still missing. */
export const useGetMarketplaceStatus = () => {
  const enabled = useMay()("connections");
  return useQuery({
    enabled,
    queryKey: marketplaceStatusKey,
    queryFn: async () => {
      const { data } = await api.get("/crm/marketplace/status");
      return data.content as MarketplaceStatus;
    },
    staleTime: 60_000,
  });
};

/**
 * Asks the API for the marketplace's consent URL. The API binds a single-use
 * state to the calling admin; the browser then navigates to the URL itself.
 */
export const useStartMarketplaceAuthorize = () => {
  return useMutation({
    mutationFn: async (platform: MarketplacePlatform) => {
      const { data } = await api.post<{
        content: { authorizationUrl: string };
      }>("/crm/marketplace/authorize-url", { platform });
      return data.content;
    },
  });
};

/** Hands the marketplace's redirect parameters to the API, which trades the code for tokens. */
export const useConnectMarketplace = () => {
  return useMutation({
    mutationFn: async (payload: {
      platform: MarketplacePlatform;
      state: string;
      code: string;
      shopId?: string;
    }) => {
      const { data } = await api.post("/crm/marketplace/connect", payload);
      return data.content as { channelId: string; name: string };
    },
  });
};

/** Pulls recent buyer chats from the marketplace now, instead of waiting for the next poll. */
export const useSyncMarketplaceShop = () => {
  return useMutation({
    mutationFn: async (channelId: string) => {
      const { data } = await api.post(
        `/crm/marketplace/shops/${channelId}/sync`,
      );
      return data.content as { conversations: number; messages: number };
    },
  });
};

/** Forgets the shop's tokens; its chats stay readable. */
export const useDisconnectMarketplaceShop = () => {
  return useMutation({
    mutationFn: async (channelId: string) => {
      const { data } = await api.delete(`/crm/marketplace/shops/${channelId}`);
      return data;
    },
  });
};

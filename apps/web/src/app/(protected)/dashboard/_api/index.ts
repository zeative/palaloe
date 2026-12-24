import { useQuery } from "@tanstack/react-query";
import { api } from "@/utils/api";
import {
  readCached,
  useHydrated,
  writeCached,
} from "@/components/analytics/cached-query";

export type DashboardRange = "today" | "7" | "30" | "90" | "month";

export type DashboardOverview = {
  range: DashboardRange;
  since: string;
  generatedAt: string;
  kpis: {
    incomingMessages: number;
    activeConversations: number;
    aiReplies: number;
    agentReplies: number;
    aiReplyShare: number;
    agentReplyShare: number;
    openEscalations: number;
  };
  trend: { date: string; incoming: number; ai: number; agent: number }[];
  platforms: { platform: string; count: number; share: number }[];
  escalations: {
    conversationId: string;
    platform: string;
    customerName: string;
    reason: string | null;
    at: string | null;
  }[];
  recent: {
    conversationId: string;
    platform: string;
    status: string;
    customerName: string;
    lastMessage: string;
    lastSender: "USER" | "AI" | "AGENT" | null;
    at: string | null;
  }[];
};

// One request for the whole page. Live chat events refresh it (see IncomingCallProvider); polling is only the fallback.
export function useDashboardOverview(range: DashboardRange) {
  const hydrated = useHydrated();
  const cacheKey = `dashboard-overview:${range}`;
  return useQuery({
    queryKey: ["dashboard", "overview", range],
    queryFn: async () => {
      const { data } = await api.get("/crm/analytics/overview", {
        params: { range },
      });
      writeCached(cacheKey, data.content);
      return data.content as DashboardOverview;
    },
    // After a reload, show the last numbers at once and refresh behind them.
    placeholderData: (previous) =>
      previous ??
      (hydrated ? readCached<DashboardOverview>(cacheKey)?.data : undefined),
    staleTime: 15_000,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });
}

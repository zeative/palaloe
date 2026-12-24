import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/utils/api";
import {
  readCached,
  useHydrated,
  writeCached,
} from "@/components/analytics/cached-query";

export type InsightReport = {
  id: string;
  date: string;
  adminInsights: {
    issues: string[];
    recommendations: string[];
    alerts: string[];
  };
  marketingInsights: {
    topTopics: string[];
    sentimentSummary: string;
    opportunities: string[];
  };
  devInsights: {
    bugReports: string[];
    featureRequests: string[];
    improvements: string[];
  };
  topFaqs: { question: string; count: number; suggestedAnswer: string }[];
  topIssues: {
    issue: string;
    count: number;
    severity: "low" | "medium" | "high";
  }[];
  sentimentBreakdown: { positive: number; neutral: number; negative: number };
  topTopics: { topic: string; count: number }[];
  totalAnalyzed: number;
  generatedAt: string;
};

export const insightReportsKey = ["insights", "reports"] as const;
const CACHE_KEY = "insight-reports";

// The last 7 daily reports in one call; the page picks a date from this list instead of fetching again.
export function useInsightReports() {
  const hydrated = useHydrated();
  return useQuery({
    queryKey: insightReportsKey,
    queryFn: async () => {
      const { data } = await api.get("/crm/insights/summary");
      const reports = ((data.content ?? []) as InsightReport[]).sort((a, b) =>
        b.date.localeCompare(a.date),
      );
      writeCached(CACHE_KEY, reports);
      return reports;
    },
    placeholderData: (previous) =>
      previous ??
      (hydrated ? readCached<InsightReport[]>(CACHE_KEY)?.data : undefined),
    // Reports are produced once a day; there is nothing new to poll for.
    staleTime: 10 * 60_000,
  });
}

export function useGenerateInsight() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (date?: string) => {
      const { data } = await api.post(
        "/crm/insights/trigger",
        date ? { date } : {},
      );
      return (data?.content ?? null) as InsightReport | null;
    },
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: insightReportsKey }),
  });
}

/** Calendar date of a report in WIB, e.g. "2026-09-18". */
export function reportDay(iso: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(
    new Date(iso),
  );
}

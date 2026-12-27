import type { TCrmAnalyticsRange, TCrmOverview } from "@palaloe/contracts";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/utils/api";
import {
  readCached,
  useHydrated,
  writeCached,
} from "@/components/analytics/cached-query";

// One request for the whole page. Live chat events refresh it (see IncomingCallProvider); polling is only the fallback.
export function useDashboardOverview(range: TCrmAnalyticsRange) {
  const hydrated = useHydrated();
  const cacheKey = `dashboard-overview.3:${range}`;
  return useQuery({
    queryKey: ["dashboard", "overview", range],
    queryFn: async () => {
      const { data } = await api.get(`/crm/analytics/overview?range=${range}`);
      writeCached(cacheKey, data.content);
      return data.content as TCrmOverview;
    },
    // After a reload, show the last numbers at once and refresh behind them.
    placeholderData: (previous) =>
      previous ??
      (hydrated ? readCached<TCrmOverview>(cacheKey)?.data : undefined),
    staleTime: 15_000,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });
}

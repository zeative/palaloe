import {
  type TChangeUpdatesRequest,
  type TUpdates,
  apiUrl,
} from "@palaloe/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useAuth } from "@/stores/auth";
import { type TApiError, request } from "@/utils/api";

const { updates } = apiUrl;
const KEY = ["updates"] as const;
const HOUR_MS = 60 * 60_000;

const isBusy = (data: TUpdates | undefined) =>
  data?.work?.state === "asked" || data?.work?.state === "running";

/**
 * Which version this is, and what is out. The owner's to know. Their page looks
 * more often: the updater may have started since.
 */
export function useUpdates({ everyMs = HOUR_MS }: { everyMs?: number } = {}) {
  const { user } = useAuth();
  return useQuery({
    queryKey: KEY,
    queryFn: () => request<TUpdates>("get", updates.root),
    enabled: user.role === "OWNER",
    staleTime: HOUR_MS,
    refetchInterval: ({ state }) => (isBusy(state.data) ? 4_000 : everyMs),
  });
}

export function useUpdateActions() {
  const client = useQueryClient();
  const settled = {
    onSuccess: (data: TUpdates) => client.setQueryData(KEY, data),
    onError: (error: unknown) => toast.error((error as TApiError).message),
  };
  const check = useMutation({
    mutationFn: () => request<TUpdates>("post", updates.check),
    ...settled,
  });
  const install = useMutation({
    mutationFn: () => request<TUpdates>("post", updates.install),
    ...settled,
  });
  const change = useMutation({
    mutationFn: (data: TChangeUpdatesRequest) =>
      request<TUpdates>("put", updates.root, data),
    ...settled,
  });
  return { check, install, change };
}

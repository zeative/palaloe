import { type TOnboarding, apiUrl } from "@palaloe/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { type TApiError, request } from "@/utils/api";

const KEY = ["onboarding"] as const;

/**
 * How far this install is. `live` keeps asking, for a page that waits for
 * something to happen: the server restarted, a first message arrived.
 */
export const useOnboarding = ({ live = false } = {}) =>
  useQuery({
    queryKey: KEY,
    queryFn: () => request<TOnboarding>("get", apiUrl.onboarding.status),
    staleTime: 5_000,
    refetchInterval: live ? 5_000 : false,
    refetchOnWindowFocus: live,
  });

export const GUIDE_STEPS = ["channel", "message", "ai", "team"] as const;
export type TGuideStep = (typeof GUIDE_STEPS)[number];

export const stepsDone = ({ steps }: TOnboarding) =>
  GUIDE_STEPS.filter((step) => steps[step]).length;

/** Someone who is done with the guide takes it off the rail, in this browser. */
export const useGuide = create<{
  hidden: boolean;
  setHidden: (hidden: boolean) => void;
}>()(
  persist(
    (set) => ({ hidden: false, setHidden: (hidden) => set({ hidden }) }),
    { name: "palaloe.guide-hidden" },
  ),
);

/** Opens the made-up shop in an empty inbox, and closes it again. */
export function useSampleShop() {
  const client = useQueryClient();
  const settled = {
    // It touches every list there is.
    onSuccess: () => client.invalidateQueries(),
    onError: (error: unknown) => {
      toast.error((error as TApiError).message);
      void client.invalidateQueries({ queryKey: KEY });
    },
  };
  const load = useMutation({
    mutationFn: () => request<null>("post", apiUrl.onboarding.sample),
    ...settled,
  });
  const remove = useMutation({
    mutationFn: () => request<null>("delete", apiUrl.onboarding.sample),
    ...settled,
  });
  return { load, remove };
}

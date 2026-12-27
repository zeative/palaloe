import {
  type TAutomation,
  type TAutomationRequest,
  type TPost,
  apiUrl,
} from "@palaloe/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { type TApiError, request } from "@/utils/api";

const { crm } = apiUrl;
const KEY = ["automations"];

/** What happens by itself, the newest first. */
export const useAutomations = () =>
  useQuery({
    queryKey: KEY,
    queryFn: () => request<TAutomation[]>("get", crm.automations),
  });

/** An account's latest posts, to pick from. */
export const usePosts = (channelId: string | undefined) =>
  useQuery({
    queryKey: ["posts", channelId],
    queryFn: () => request<TPost[]>("get", crm.channelPosts(channelId ?? "")),
    enabled: !!channelId,
    staleTime: 5 * 60_000,
    retry: false,
  });

export function useAutomationActions() {
  const client = useQueryClient();
  const settle = () => {
    void client.invalidateQueries({ queryKey: KEY });
    // A tag it gives exists from now on.
    void client.invalidateQueries({ queryKey: ["labels"] });
  };
  const onError = (error: unknown) => toast.error((error as TApiError).message);
  return {
    save: useMutation<
      TAutomation,
      TApiError,
      { id?: string; automation: TAutomationRequest }
    >({
      mutationFn: ({ id, automation }) =>
        id
          ? request("put", crm.automationById(id), automation)
          : request("post", crm.automations, automation),
      onSuccess: settle,
    }),
    turn: useMutation({
      mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
        request<null>("patch", crm.automationById(id), { isActive }),
      onMutate: ({ id, isActive }) => {
        client.setQueryData<TAutomation[]>(KEY, (all) =>
          all?.map((one) => (one.id === id ? { ...one, isActive } : one)),
        );
      },
      onError,
      onSettled: settle,
    }),
    remove: useMutation({
      mutationFn: (id: string) =>
        request<null>("delete", crm.automationById(id)),
      onSuccess: settle,
      onError,
    }),
  };
}

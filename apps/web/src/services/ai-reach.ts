import {
  type TCrmGroup,
  type TCrmGroupsRequest,
  type TCrmMemory,
  apiUrl,
} from "@palaloe/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { type TApiError, request } from "@/utils/api";

const { crm } = apiUrl;
const onError = (error: unknown) => toast.error((error as TApiError).message);

// --- The groups of an account -----------------------------------------------------

const groupsKey = (channelId: string) => ["channel-groups", channelId] as const;

export const useGroups = (channelId: string, enabled: boolean) =>
  useQuery({
    enabled,
    queryKey: groupsKey(channelId),
    queryFn: () => request<TCrmGroup[]>("get", crm.channelGroups(channelId)),
  });

export function useSetGroups(channelId: string) {
  const client = useQueryClient();
  const key = groupsKey(channelId);
  return useMutation({
    mutationFn: (data: TCrmGroupsRequest) =>
      request<TCrmGroup[]>("patch", crm.channelGroups(channelId), data),
    onMutate: ({ ids, isOn }) =>
      client.setQueryData<TCrmGroup[]>(key, (all) =>
        all?.map((one) =>
          !ids || ids.includes(one.id) ? { ...one, isOn } : one,
        ),
      ),
    onError,
    onSettled: () => void client.invalidateQueries({ queryKey: key }),
  });
}
export const useRefreshGroups = (channelId: string) => {
  const client = useQueryClient();
  return () =>
    void client.invalidateQueries({ queryKey: groupsKey(channelId) });
};

// --- What it remembers of someone ---------------------------------------------------

const memoriesKey = (contactId: string) => ["memories", contactId] as const;

export const useMemories = (contactId: string, enabled: boolean) =>
  useQuery({
    enabled,
    queryKey: memoriesKey(contactId),
    queryFn: () => request<TCrmMemory[]>("get", crm.contactMemories(contactId)),
  });

export function useForget(contactId: string) {
  const client = useQueryClient();
  const key = memoriesKey(contactId);
  return useMutation({
    mutationFn: (id: string) =>
      request<null>("delete", crm.contactMemory(contactId, id)),
    onMutate: (id) =>
      client.setQueryData<TCrmMemory[]>(key, (all) =>
        all?.filter((one) => one.id !== id),
      ),
    onError,
    onSettled: () => void client.invalidateQueries({ queryKey: key }),
  });
}

/** Those in a group are on no page of their own. */
export function useForgetEveryone() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => request<null>("delete", crm.aiMemories),
    onError,
    onSettled: () => {
      void client.invalidateQueries({ queryKey: ["ai-global-config"] });
      void client.invalidateQueries({ queryKey: ["memories"] });
    },
  });
}

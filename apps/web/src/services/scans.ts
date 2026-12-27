import {
  type TChangeChecks,
  type TChecks,
  type TScan,
  apiUrl,
} from "@palaloe/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type { TChatMessage } from "@/services/inbox";
import { inboxKeys, patchMessage } from "@/services/inbox/cache";
import { type TApiError, request } from "@/utils/api";

const { crm } = apiUrl;
const KEY = ["checks"] as const;

/** Has a customer's file looked at, where that did not happen as it came in. */
export function useLookAt({ conversationId, id }: TChatMessage) {
  const client = useQueryClient();
  return useMutation<TScan, TApiError>({
    mutationFn: () => request<TScan>("post", crm.messageScan(id)),
    onSuccess: (scan) => patchMessage(client, conversationId, id, { scan }),
    onError: (error) => toast.error(error.message),
  });
}

/** What is looked at before it opens: files, links. */
export const useChecks = () =>
  useQuery({
    queryKey: KEY,
    queryFn: () => request<TChecks>("get", crm.checks),
    staleTime: Infinity,
  });

export function useChangeChecks() {
  const client = useQueryClient();
  return useMutation<TChecks, TApiError, TChangeChecks>({
    mutationFn: (data) => request<TChecks>("put", crm.checks, data),
    onSuccess: (data) => {
      client.setQueryData(KEY, data);
      // What was held back is not any more, or the other way round.
      void client.invalidateQueries({ queryKey: inboxKeys.all });
    },
    onError: (error) => toast.error(error.message),
  });
}

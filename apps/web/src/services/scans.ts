import { type TMalwareCheck, type TScan, apiUrl } from "@palaloe/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type { TChatMessage } from "@/services/inbox";
import { inboxKeys, patchMessage } from "@/services/inbox/cache";
import { type TApiError, request } from "@/utils/api";

const { crm } = apiUrl;
const KEY = ["malware"] as const;

/** Has a customer's file looked at, where that did not happen as it came in. */
export function useLookAt({ conversationId, id }: TChatMessage) {
  const client = useQueryClient();
  return useMutation<TScan, TApiError>({
    mutationFn: () => request<TScan>("post", crm.messageScan(id)),
    onSuccess: (scan) => patchMessage(client, conversationId, id, { scan }),
    onError: (error) => toast.error(error.message),
  });
}

export const useMalwareCheck = () =>
  useQuery({
    queryKey: KEY,
    queryFn: () => request<TMalwareCheck>("get", crm.malware),
  });

export function useChangeMalwareCheck() {
  const client = useQueryClient();
  return useMutation<TMalwareCheck, TApiError, TMalwareCheck>({
    mutationFn: (data) => request<TMalwareCheck>("put", crm.malware, data),
    onSuccess: (data) => {
      client.setQueryData(KEY, data);
      // What was held back is not any more, or the other way round.
      void client.invalidateQueries({ queryKey: inboxKeys.all });
    },
    onError: (error) => toast.error(error.message),
  });
}

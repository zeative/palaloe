import {
  type TOwnTool,
  type TOwnToolRequest,
  type TReplyCheck,
  type TReplyCheckRequest,
  type TServiceTry,
  type TTryReplyCheckRequest,
  type TTryToolRequest,
  apiUrl,
} from "@palaloe/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { type TApiError, request } from "@/utils/api";

const { crm } = apiUrl;
const TOOLS = ["own-tools"] as const;
const CHECK = ["reply-check"] as const;
const onError = (error: unknown) => toast.error((error as TApiError).message);

/** What the AI can ask of the company's own service. */
export const useOwnTools = () =>
  useQuery({
    queryKey: TOOLS,
    queryFn: () => request<TOwnTool[]>("get", crm.ownTools),
  });

export function useOwnToolActions() {
  const client = useQueryClient();
  const settle = () => void client.invalidateQueries({ queryKey: TOOLS });
  return {
    save: useMutation<
      TOwnTool,
      TApiError,
      { id?: string; tool: TOwnToolRequest }
    >({
      mutationFn: ({ id, tool }) =>
        id
          ? request("put", crm.ownToolById(id), tool)
          : request("post", crm.ownTools, tool),
      onSuccess: settle,
    }),
    turn: useMutation({
      mutationFn: ({ id, isOn }: { id: string; isOn: boolean }) =>
        request<null>("patch", crm.ownToolById(id), { isOn }),
      onMutate: ({ id, isOn }) =>
        client.setQueryData<TOwnTool[]>(TOOLS, (all) =>
          all?.map((one) => (one.id === id ? { ...one, isOn } : one)),
        ),
      onError,
      onSettled: settle,
    }),
    remove: useMutation({
      mutationFn: (id: string) => request<null>("delete", crm.ownToolById(id)),
      onSuccess: settle,
      onError,
    }),
  };
}

export const useTryTool = () =>
  useMutation<TServiceTry, TApiError, TTryToolRequest>({
    mutationFn: (data) => request("post", crm.ownToolTry, data),
  });

// --- The say on a reply -----------------------------------------------------------

export const useReplyCheck = () =>
  useQuery({
    queryKey: CHECK,
    queryFn: () => request<TReplyCheck | null>("get", crm.replyCheck),
  });

export function useReplyCheckActions() {
  const client = useQueryClient();
  const settle = () => void client.invalidateQueries({ queryKey: CHECK });
  return {
    save: useMutation<TReplyCheck, TApiError, TReplyCheckRequest>({
      mutationFn: (data) => request("put", crm.replyCheck, data),
      onSuccess: (data) => client.setQueryData(CHECK, data),
    }),
    turn: useMutation({
      mutationFn: (isOn: boolean) =>
        request<null>("patch", crm.replyCheck, { isOn }),
      onError,
      onSettled: settle,
    }),
    remove: useMutation({
      mutationFn: () => request<null>("delete", crm.replyCheck),
      onSuccess: () => client.setQueryData(CHECK, null),
      onError,
    }),
  };
}

export const useTryReplyCheck = () =>
  useMutation<TServiceTry, TApiError, TTryReplyCheckRequest>({
    mutationFn: (data) => request("post", crm.replyCheckTry, data),
  });

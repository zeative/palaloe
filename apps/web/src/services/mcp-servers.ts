import {
  type TLookMcpRequest,
  type TMcpOffer,
  type TMcpServer,
  type TMcpServerRequest,
  apiUrl,
} from "@palaloe/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { type TApiError, request } from "@/utils/api";

/** MCP servers whose tools the AI may use. */

const { crm } = apiUrl;
const SERVERS = ["mcp-servers"] as const;
const onError = (error: unknown) => toast.error((error as TApiError).message);

export const useMcpServers = () =>
  useQuery({
    queryKey: SERVERS,
    queryFn: () => request<TMcpServer[]>("get", crm.mcpServers),
  });

/** What is at an address, before it is saved. */
export const useLookMcp = () =>
  useMutation<TMcpOffer, TApiError, TLookMcpRequest>({
    mutationFn: (data) => request("post", crm.mcpLook, data),
  });

export function useMcpServerActions() {
  const client = useQueryClient();
  const settle = () => void client.invalidateQueries({ queryKey: SERVERS });
  return {
    save: useMutation<
      TMcpServer,
      TApiError,
      { id?: string; server: TMcpServerRequest }
    >({
      mutationFn: ({ id, server }) =>
        id
          ? request("put", crm.mcpServerById(id), server)
          : request("post", crm.mcpServers, server),
      onSuccess: settle,
    }),
    turn: useMutation({
      mutationFn: ({ id, isOn }: { id: string; isOn: boolean }) =>
        request<null>("patch", crm.mcpServerById(id), { isOn }),
      onMutate: ({ id, isOn }) =>
        client.setQueryData<TMcpServer[]>(SERVERS, (all) =>
          all?.map((one) => (one.id === id ? { ...one, isOn } : one)),
        ),
      onError,
      onSettled: settle,
    }),
    remove: useMutation({
      mutationFn: (id: string) =>
        request<null>("delete", crm.mcpServerById(id)),
      onSuccess: settle,
      onError,
    }),
  };
}

import {
  type TConnectRequest,
  type TConnectResult,
  type TConnection,
  type TConnectionView,
  type TConnections,
  type TLink,
  type TMailTrust,
  apiUrl,
} from "@palaloe/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { playSound } from "@/components/notifications/audio";
import { useMay } from "@/stores/auth";
import { type TApiError, request } from "@/utils/api";

const KEY = ["connections"] as const;

/**
 * The outside services this install talks to, for whoever may change them.
 * `live` keeps asking, for a page that waits for Meta to come by.
 */
export function useConnections({ live = false } = {}) {
  const may = useMay();
  return useQuery({
    queryKey: KEY,
    queryFn: () => request<TConnections>("get", apiUrl.connections.root),
    enabled: may("connections", "edit"),
    refetchInterval: live ? 5_000 : false,
  });
}

/** What the domain of a mailbox says about who may write in its name. */
export const useMailTrust = (address: string) =>
  useQuery({
    queryKey: [...KEY, "trust", address],
    queryFn: () =>
      request<TMailTrust>("get", apiUrl.connections.mailTrust(address)),
    staleTime: 60_000,
  });

/** By its id, which for a service there is one of is its name. */
export const connectionOf = (
  data: TConnections | undefined,
  id: string | undefined,
): TConnectionView | undefined =>
  data?.entries.find((entry) => entry.id === id);

/** Not connected yet, for a form to fill in. */
export const blank = (service: TConnection): TConnectionView => ({
  id: service,
  service,
  on: false,
  source: null,
  name: null,
  values: {},
  hints: {},
  expiresAt: null,
  problem: null,
  heard: false,
  inviteUrl: null,
});

/** After a change: what is on, which channels there are, what the AI can do. */
function useSettled() {
  const client = useQueryClient();
  return (data: TConnections) => {
    client.setQueryData(KEY, data);
    for (const key of [
      "onboarding",
      "channels",
      "marketplace-status",
      "ai-tools",
      "customer",
    ])
      void client.invalidateQueries({ queryKey: [key] });
  };
}

export function useConnectionActions() {
  const settle = useSettled();
  const connect = useMutation({
    mutationFn: ({
      service,
      ...data
    }: { service: TConnection } & TConnectRequest) =>
      request<TConnectResult>("put", apiUrl.connections.byId(service), data),
    onSuccess: ({ connections, ask }) => {
      if (ask) return;
      settle(connections);
      playSound("connected");
    },
  });
  const disconnect = useMutation({
    mutationFn: (id: string) =>
      request<TConnections>("delete", apiUrl.connections.byId(id)),
    onSuccess: settle,
  });
  return { connect, disconnect };
}

/**
 * Links a number by its QR code: starts one, keeps it fresh, and says when the
 * phone has said yes. With a phone number, a code to type instead.
 */
export function useLink(phone: string | null) {
  const client = useQueryClient();
  const settle = useSettled();
  const start = useQuery({
    queryKey: ["whatsapp-link", phone],
    queryFn: () =>
      request<TLink>("post", apiUrl.connections.links, phone ? { phone } : {}),
    // A new one each time it is asked for, and never behind the page's back.
    gcTime: 0,
    staleTime: Infinity,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const id = start.data?.id;
  const link = useQuery({
    queryKey: ["whatsapp-link", "state", id],
    queryFn: async () => {
      const now = await request<TLink>(
        "get",
        apiUrl.connections.linkById(id as string),
      );
      // Its page is next, and it needs the list that has it.
      if (now.connection) {
        settle(
          await client.fetchQuery({
            queryKey: KEY,
            queryFn: () =>
              request<TConnections>("get", apiUrl.connections.root),
            staleTime: 0,
          }),
        );
      }
      return now;
    },
    enabled: !!id,
    initialData: start.data,
    gcTime: 0,
    retry: 2,
    refetchInterval: ({ state }) => (state.data?.connection ? false : 2_000),
  });
  return {
    link: link.data,
    error: (start.error ?? link.error) as TApiError | null,
    isStarting: start.isFetching,
    again: () => void start.refetch(),
  };
}

/** Closes one nobody finished, so its code opens nothing any more. */
export const dropLink = (id: string) =>
  request<null>("delete", apiUrl.connections.linkById(id)).catch(() => null);

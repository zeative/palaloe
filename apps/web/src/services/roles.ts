import {
  type TAddRoleRequest,
  type TPage,
  type TTeamRoleInUse,
  type TUpdateRoleRequest,
  apiUrl,
} from "@palaloe/contracts";
import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { TEAM_KEY } from "@/services/account";
import type { TChat } from "@/services/inbox/types";
import { type TApiError, request } from "@/utils/api";

const KEY = ["roles"] as const;
const { crm, team } = apiUrl;

/** The roles there are, the owner's first. */
export const useRoles = () =>
  useQuery({
    queryKey: KEY,
    queryFn: () => request<TTeamRoleInUse[]>("get", team.roles),
  });

const chatsPage = (query: Record<string, string>) =>
  request<TPage<TChat>>(
    "get",
    `${crm.conversations}?${new URLSearchParams(query)}`,
  );

/** The chats of an account that are closed to a role one by one, as it is saved. */
export const useClosedChats = (channelId: string, role: string | undefined) =>
  useQuery({
    enabled: !!role,
    queryKey: [...KEY, "closed", role, channelId],
    queryFn: async () => {
      const chats: TChat[] = [];
      for (let page = 1; ; page++) {
        const { entries, totalPage } = await chatsPage({
          channelId,
          closedTo: role!,
          page: String(page),
          rows: "100",
        });
        chats.push(...entries);
        if (page >= totalPage) return chats;
      }
    },
  });

/**
 * Every chat of an account, to choose from. Not the inbox's own list: that one moves
 * with each message, and so would the switch someone is about to press.
 */
export const useChatsToClose = (
  channelId: string,
  kind: "groups" | "people",
  search: string,
  { enabled }: { enabled: boolean },
) =>
  useInfiniteQuery({
    enabled,
    queryKey: [...KEY, "chats", channelId, kind, search],
    queryFn: ({ pageParam }) =>
      chatsPage({
        channelId,
        kind,
        page: String(pageParam),
        rows: "50",
        ...(search ? { search } : {}),
      }),
    initialPageParam: 1,
    getNextPageParam: (last, _pages, page) =>
      page < last.totalPage ? page + 1 : undefined,
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: false,
  });

export function useRoleActions() {
  const client = useQueryClient();
  const onSuccess = () => {
    void client.invalidateQueries({ queryKey: TEAM_KEY });
    return client.invalidateQueries({ queryKey: KEY });
  };
  return {
    add: useMutation<TTeamRoleInUse, TApiError, TAddRoleRequest>({
      mutationFn: (data) => request("post", team.roles, data),
      onSuccess,
    }),
    update: useMutation<
      TTeamRoleInUse,
      TApiError,
      TUpdateRoleRequest & { id: string }
    >({
      mutationFn: ({ id, ...data }) =>
        request("patch", team.roleById(id), data),
      onSuccess,
    }),
    remove: useMutation<null, TApiError, string>({
      mutationFn: (id) => request("delete", team.roleById(id)),
      onSuccess,
    }),
  };
}

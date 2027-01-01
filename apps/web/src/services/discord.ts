import {
  type TDiscordChannel,
  type TDiscordPosts,
  type TDiscordRoom,
  type TDiscordServer,
  type TDiscordTaggable,
  type TDiscordThreadRequest,
  type TDiscordTree,
  apiUrl,
} from "@palaloe/contracts";
import {
  type QueryClient,
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { toast } from "sonner";
import { type TApiError, request } from "@/utils/api";
import { inboxKeys, refreshLists } from "./inbox/cache";
import type { TChat } from "./inbox/types";

/** A bot's servers, and what goes on in them. */

const { crm } = apiUrl;
const keys = {
  all: ["discord"] as const,
  trees: ["discord", "tree"] as const,
  tree: (channelId: string) => ["discord", "tree", channelId] as const,
  posts: (channelId: string, room: string) =>
    ["discord", "posts", channelId, room] as const,
  people: ["discord", "people"] as const,
};
const onError = (error: unknown) => toast.error((error as TApiError).message);

/** Undefined for an account that is no Discord bot. */
export const useDiscordTree = (channelId: string | undefined) =>
  useQuery({
    enabled: !!channelId,
    queryKey: keys.tree(channelId ?? ""),
    queryFn: () => request<TDiscordTree>("get", crm.discordTree(channelId!)),
    // Right after a start Discord is still telling what there is.
    refetchInterval: ({ state }) =>
      state.data?.isReady === false ? 1_500 : 60_000,
  });

/** Every channel and thread there is, one after the other. */
export const roomsOfTree = (tree: TDiscordTree | undefined): TDiscordRoom[] =>
  (tree?.servers ?? []).flatMap(({ categories }) =>
    categories.flatMap(({ channels }) =>
      channels.flatMap((channel) => [channel, ...channel.threads]),
    ),
  );

const AGAIN_MS = 1_000;
let asked: ReturnType<typeof setTimeout> | null = null;
/** What is unread there, or what there is, has changed. A busy server is asked once. */
export function refreshTrees(client: QueryClient) {
  asked ??= setTimeout(() => {
    asked = null;
    void client.invalidateQueries({ queryKey: keys.trees });
  }, AGAIN_MS);
}
/** It is open in front of someone, so nothing in it is unread. */
export const readInTrees = (client: QueryClient, chatId: string) => {
  const read = <T extends TDiscordRoom>(room: T): T =>
    room.chatId === chatId ? { ...room, unread: 0 } : room;
  client.setQueriesData<TDiscordTree>({ queryKey: keys.trees }, (tree) =>
    tree
      ? {
          ...tree,
          servers: tree.servers.map((server) => ({
            ...server,
            categories: server.categories.map((category) => ({
              ...category,
              channels: category.channels.map((channel) => ({
                ...read(channel),
                threads: channel.threads.map(read),
              })),
            })),
          })),
        }
      : tree,
  );
};

/** Opens a channel, a thread or a post, and resolves to its chat. */
export function useOpenRoom(channelId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (room: string) =>
      request<{ id: string }>("post", crm.discordRoom(channelId, room)),
    onSuccess: ({ id }) => {
      void client.invalidateQueries({ queryKey: inboxKeys.chat(id) });
      refreshTrees(client);
      refreshLists(client);
    },
    onError,
  });
}

export const usePosts = (channelId: string, room: string) =>
  useInfiniteQuery({
    queryKey: keys.posts(channelId, room),
    queryFn: ({ pageParam }) =>
      request<TDiscordPosts>(
        "get",
        `${crm.discordThreads(channelId, room)}${pageParam ? `?${new URLSearchParams({ before: pageParam })}` : ""}`,
      ),
    initialPageParam: "",
    getNextPageParam: ({ before }) => before ?? undefined,
  });

/** A new post in a forum, or a thread on a message. Resolves to its chat. */
export function useStartThread(channelId: string, room: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (data: TDiscordThreadRequest) =>
      request<{ id: string }>(
        "post",
        crm.discordThreads(channelId, room),
        data,
      ),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: keys.posts(channelId, room) });
      refreshTrees(client);
      refreshLists(client);
    },
    onError,
  });
}

export const useTaggable = (
  channelId: string,
  room: string | undefined,
  query: string | null,
) =>
  useQuery({
    enabled: !!room && query !== null,
    queryKey: [...keys.people, channelId, room, query],
    queryFn: () =>
      request<TDiscordTaggable[]>(
        "get",
        `${crm.discordPeople(channelId, room!)}?${new URLSearchParams({ query: query! })}`,
      ),
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });

export type TDiscordSpot = {
  server: TDiscordServer;
  /** What the chat is with, and for a thread the channel it is in. */
  room: TDiscordRoom;
  channel: TDiscordChannel;
};

const spotIn = (
  tree: TDiscordTree | undefined,
  roomId: string,
): TDiscordSpot | null => {
  for (const server of tree?.servers ?? [])
    for (const { channels } of server.categories)
      for (const channel of channels) {
        const room = [channel, ...channel.threads].find(
          ({ id }) => id === roomId,
        );
        if (room) return { server, room, channel };
      }
  return null;
};

/** Where on Discord a chat is; null for a private one, or while that is not known. */
export function useSpot({
  platform,
  channelId,
  externalId,
  contact,
}: Pick<
  TChat,
  "platform" | "channelId" | "externalId" | "contact"
>): TDiscordSpot | null {
  const isRoom = platform === "DISCORD" && !!contact?.isGroup;
  const { data } = useDiscordTree(isRoom ? channelId : undefined);
  return spotIn(data, externalId);
}

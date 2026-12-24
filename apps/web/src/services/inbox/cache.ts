import type { TPage } from "@palaloe/contracts";
import type { InfiniteData, QueryClient } from "@tanstack/react-query";
import type { TChat, TChatMessage } from "./types";

/**
 * The inbox in React Query's cache: every list, and every chat that was
 * opened. The socket and the agent's own actions both write here, so a chat
 * looks the same wherever it is on screen.
 */
export const inboxKeys = {
  all: ["inbox"] as const,
  lists: ["inbox", "list"] as const,
  chat: (id: string) => ["inbox", "chat", id] as const,
  counts: ["inbox", "counts"] as const,
};

type TList = InfiniteData<TPage<TChat>>;

function patchLists(client: QueryClient, patch: (list: TList) => TList) {
  client.setQueriesData<TList>({ queryKey: inboxKeys.lists }, (list) =>
    list ? patch(list) : list,
  );
}

const mapEntries = (
  list: TList,
  change: (chats: TChat[], page: number) => TChat[],
): TList => ({
  ...list,
  pages: list.pages.map((page, i) => ({
    ...page,
    entries: change(page.entries, i),
  })),
});

/** Changes a chat in every list and in its open thread. */
export function patchChat(
  client: QueryClient,
  id: string,
  changes: Partial<TChat>,
) {
  patchLists(client, (list) =>
    mapEntries(list, (chats) =>
      chats.map((chat) => (chat.id === id ? { ...chat, ...changes } : chat)),
    ),
  );
  client.setQueryData<TChat>(inboxKeys.chat(id), (chat) =>
    chat ? { ...chat, ...changes } : chat,
  );
}

/** Changes one message of an open thread. */
export function patchMessage(
  client: QueryClient,
  chatId: string,
  messageId: string,
  changes: Partial<TChatMessage>,
) {
  client.setQueryData<TChat>(inboxKeys.chat(chatId), (chat) =>
    chat
      ? {
          ...chat,
          messages: chat.messages.map((message) =>
            message.id === messageId ? { ...message, ...changes } : message,
          ),
        }
      : chat,
  );
}

/**
 * Puts a message at the end of its thread and its chat on top of the lists,
 * which are ordered by activity. `replaces` is the optimistic copy it settles;
 * the same message arriving twice (the reply, then the socket) is kept once.
 */
export function addMessage(
  client: QueryClient,
  chatId: string,
  message: TChatMessage,
  {
    replaces,
    changes = {},
  }: { replaces?: string; changes?: Partial<TChat> } = {},
) {
  client.setQueryData<TChat>(inboxKeys.chat(chatId), (chat) => {
    if (!chat) return chat;
    const rest = chat.messages.filter((m) => m.id !== replaces);
    const known = rest.some((m) => m.id === message.id);
    return {
      ...chat,
      ...changes,
      lastMessageAt: message.createdAt,
      messages: known
        ? rest.map((m) => (m.id === message.id ? message : m))
        : [...rest, message],
    };
  });
  patchLists(client, (list) => {
    const chat = list.pages
      .flatMap((page) => page.entries)
      .find((c) => c.id === chatId);
    if (!chat) return list;
    const moved = {
      ...chat,
      ...changes,
      lastMessageAt: message.createdAt,
      messages: [message],
    };
    return mapEntries(list, (chats, page) => {
      const others = chats.filter((c) => c.id !== chatId);
      return page === 0 ? [moved, ...others] : others;
    });
  });
}

export function removeMessage(
  client: QueryClient,
  chatId: string,
  messageId: string,
) {
  client.setQueryData<TChat>(inboxKeys.chat(chatId), (chat) =>
    chat
      ? { ...chat, messages: chat.messages.filter((m) => m.id !== messageId) }
      : chat,
  );
}

let pending: ReturnType<typeof setTimeout> | null = null;

/**
 * Asks the API again which chats are in which list, and how many. A burst of
 * events asks once.
 */
export function refreshLists(client: QueryClient) {
  pending ??= setTimeout(() => {
    pending = null;
    void client.invalidateQueries({ queryKey: inboxKeys.lists });
    void client.invalidateQueries({ queryKey: inboxKeys.counts });
  }, 400);
}

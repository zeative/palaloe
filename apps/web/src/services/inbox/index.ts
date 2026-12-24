import {
  CRM_TEAM_REACTION_SENDER,
  type TCrmConversationCounts,
  type TCrmConversationQueue,
  type TCrmConversationStatus,
  type TCrmCorrectionRequest,
  type TCrmDraft,
  type TCrmOutboundMediaType,
  type TPage,
  apiUrl,
} from "@palaloe/contracts";
import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { toast } from "sonner";
import { playSound } from "@/components/notifications/sound-effects";
import type { TPlatform } from "@/constants/platforms";
import { type TApiError, request } from "@/utils/api";
import { useAuth } from "@/stores/auth";
import { mediaSrc } from "@/utils/media-url";
import {
  addMessage,
  inboxKeys,
  patchChat,
  patchMessage,
  refreshLists,
  removeMessage,
} from "./cache";
import type { TChat, TChatMessage } from "./types";

export type { TChat, TChatMessage } from "./types";

const { crm } = apiUrl;

/** Attachments received on WhatsApp are API paths: load them with the session. */
export const withMedia = <T extends { mediaUrl: string | null }>(
  message: T,
): T => ({
  ...message,
  mediaUrl: mediaSrc(message.mediaUrl) ?? null,
});

export type TChatFilters = {
  platform?: TPlatform;
  channelId?: string;
  queue?: TCrmConversationQueue;
  unread?: boolean;
  search?: string;
};

const PAGE_SIZE = 50;

/** Chats, latest activity first, a page at a time. */
export const useChats = (filters: TChatFilters) =>
  useInfiniteQuery({
    queryKey: [...inboxKeys.lists, filters],
    queryFn: ({ pageParam }) => {
      const query = new URLSearchParams({
        page: String(pageParam),
        rows: String(PAGE_SIZE),
      });
      for (const [key, value] of Object.entries(filters)) {
        if (value) query.set(key, String(value));
      }
      return request<TPage<TChat>>("get", `${crm.conversations}?${query}`);
    },
    initialPageParam: 1,
    getNextPageParam: (last, _pages, page) =>
      page < last.totalPage ? page + 1 : undefined,
    // Switching tabs keeps the old list in place until the new one is there.
    placeholderData: keepPreviousData,
    // The socket keeps lists current; this covers the time it is down.
    refetchInterval: 60_000,
  });

export const useChatCounts = (platform?: TPlatform) =>
  useQuery({
    queryKey: [...inboxKeys.counts, platform ?? "all"],
    queryFn: () =>
      request<TCrmConversationCounts>(
        "get",
        `${crm.conversationCounts}${platform ? `?platform=${platform}` : ""}`,
      ),
    refetchInterval: 60_000,
  });

/** One chat with its recent messages, oldest first. */
export const useChat = (id: string | null) =>
  useQuery({
    queryKey: inboxKeys.chat(id ?? ""),
    enabled: !!id,
    queryFn: async () => {
      const chat = await request<TChat>("get", crm.conversationById(id!));
      return { ...chat, messages: chat.messages.map(withMedia) };
    },
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
  });

export type TOutgoingMedia = {
  mediaUrl: string;
  mediaType: TCrmOutboundMediaType;
  mediaFilename: string;
  mediaMimeType: string;
};

type TOutgoing = {
  text: string;
  media?: TOutgoingMedia;
  quoted?: TChatMessage;
};

/** Shows the reply at once, then settles it with what the API stored. */
export function useSendMessage(chatId: string) {
  const client = useQueryClient();
  const { user } = useAuth();
  return useMutation({
    // One at a time, so several files arrive in the order they were picked.
    scope: { id: `send-${chatId}` },
    mutationFn: async ({ text, media, quoted }: TOutgoing) =>
      withMedia(
        await request<TChatMessage>("post", crm.conversationMessages(chatId), {
          content: text,
          ...media,
          ...(quoted ? { quotedMessageId: quoted.id } : {}),
        }),
      ),
    onMutate: ({ text, media, quoted }) => {
      const draft: TChatMessage = {
        id: `sending-${crypto.randomUUID()}`,
        conversationId: chatId,
        sender: "AGENT",
        senderUserId: user.id,
        content: text,
        mediaUrl: null,
        mediaType: null,
        mediaFilename: null,
        mediaMimeType: null,
        ...media,
        externalMessageId: null,
        reactions: null,
        quotedMessageId: quoted?.id ?? null,
        quotedContent: quoted?.content ?? null,
        quotedSender: quoted?.sender ?? null,
        isDeleted: false,
        editedAt: null,
        deliveryStatus: "PENDING",
        deliveryError: null,
        aiSources: null,
        correctedFaqId: null,
        createdAt: new Date().toISOString(),
        isOptimistic: true,
      };
      addMessage(client, chatId, draft, { changes: { unreadCount: 0 } });
      return { draftId: draft.id };
    },
    onSuccess: (message, _sent, { draftId }) => {
      addMessage(client, chatId, message, { replaces: draftId });
      playSound("messageSent");
    },
    onError: (error, _sent, context) => {
      if (context) removeMessage(client, chatId, context.draftId);
      toast.error((error as unknown as TApiError).message);
    },
    onSettled: () => {
      // Answering takes the chat, and a refusal is stored as a failed message.
      void client.invalidateQueries({ queryKey: inboxKeys.chat(chatId) });
      refreshLists(client);
    },
  });
}

export function useReact(chatId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({
      message,
      emoji,
    }: {
      message: TChatMessage;
      emoji: string;
    }) => request("post", crm.messageReactions(chatId, message.id), { emoji }),
    onMutate: ({ message, emoji }) =>
      patchMessage(client, chatId, message.id, {
        reactions: [
          ...(message.reactions ?? []).filter(
            (r) => r.senderId !== CRM_TEAM_REACTION_SENDER,
          ),
          ...(emoji ? [{ emoji, senderId: CRM_TEAM_REACTION_SENDER }] : []),
        ],
      }),
    onError: (error, { message }) => {
      patchMessage(client, chatId, message.id, {
        reactions: message.reactions,
      });
      toast.error((error as unknown as TApiError).message);
    },
  });
}

type THandling = { status: TCrmConversationStatus; assignedTo?: string | null };

/** Who has the chat: the AI, a person, or nobody because it has ended. */
export function useSetHandling(chat: TChat) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (handling: THandling) =>
      request("patch", crm.conversationStatus(chat.id), handling),
    onMutate: (handling) => patchChat(client, chat.id, handling),
    onError: (error) => {
      patchChat(client, chat.id, {
        status: chat.status,
        assignedTo: chat.assignedTo,
      });
      toast.error((error as unknown as TApiError).message);
    },
    onSettled: () => {
      void client.invalidateQueries({ queryKey: inboxKeys.chat(chat.id) });
      refreshLists(client);
    },
  });
}

export function useMarkRead() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => request("post", crm.conversationRead(id)),
    onMutate: (id) => patchChat(client, id, { unreadCount: 0 }),
    onSettled: () =>
      void client.invalidateQueries({ queryKey: inboxKeys.counts }),
  });
}

/** Deletes the messages here; the customer keeps theirs. */
export function useClearMessages() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => request("post", crm.conversationReset(id)),
    onSuccess: (_answer, id) => {
      void client.invalidateQueries({ queryKey: inboxKeys.chat(id) });
      refreshLists(client);
    },
  });
}

/** A reply written by the AI, for the agent to edit. Nothing is sent. */
export const draftReply = (chatId: string, draft: string) =>
  request<TCrmDraft>(
    "post",
    crm.conversationDraft(chatId),
    draft ? { draft } : {},
  );

/** Saves the right answer to the knowledge base, next to the wrong one. */
export function useCorrectAnswer(chatId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({
      messageId,
      ...data
    }: TCrmCorrectionRequest & { messageId: string }) =>
      request<TChatMessage>(
        "post",
        crm.messageCorrection(chatId, messageId),
        data,
      ),
    onSuccess: (message) => {
      patchMessage(client, chatId, message.id, {
        correctedFaqId: message.correctedFaqId,
      });
      void client.invalidateQueries({ queryKey: ["knowledge"] });
    },
  });
}

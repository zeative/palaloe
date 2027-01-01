import {
  CRM_TEAM_REACTION_SENDER,
  type TCrmConversationCounts,
  type TCrmConversationQueue,
  type TCrmConversationStatus,
  type TCrmCorrectionRequest,
  type TCrmDraft,
  type TCrmOutboundMediaType,
  type TDiscordMention,
  type TNative,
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
import { useCallback, useRef } from "react";
import { toast } from "sonner";
import { playSound } from "@/components/notifications/audio";
import type { TPlatform } from "@/constants/platforms";
import { type TApiError, request } from "@/utils/api";
import { useAuth, useMay } from "@/stores/auth";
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
import { readInTrees } from "../discord";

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
  /** With one person each, or with many. */
  kind?: "people" | "groups";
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

/** How many people wrote to an account in private and were not read yet. */
export function useUnreadPrivate(channelId: string | undefined) {
  const { data } = useQuery({
    enabled: !!channelId,
    // Under the counts: whatever changes those asks for this one again.
    queryKey: [...inboxKeys.counts, "private", channelId],
    queryFn: () =>
      request<TPage<TChat>>(
        "get",
        `${crm.conversations}?${new URLSearchParams({ channelId: channelId!, kind: "people", unread: "true", rows: "1" })}`,
      ),
    refetchInterval: 60_000,
  });
  return data?.totalData ?? 0;
}

export function useChatCounts({
  platform,
  channelId,
}: { platform?: TPlatform; channelId?: string } = {}) {
  const enabled = useMay()("inbox");
  const query = new URLSearchParams({
    ...(platform ? { platform } : {}),
    ...(channelId ? { channelId } : {}),
  }).toString();
  return useQuery({
    enabled,
    queryKey: [...inboxKeys.counts, query],
    queryFn: () =>
      request<TCrmConversationCounts>(
        "get",
        `${crm.conversationCounts}?${query}`,
      ),
    refetchInterval: 60_000,
  });
}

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
  /** Recorded just now, to play as a voice message. */
  isVoice?: boolean;
};

export type TOutgoing = {
  text: string;
  media?: TOutgoingMedia;
  native?: TNative;
  quoted?: TChatMessage;
  /** An email whose subject or copies someone changed. */
  email?: { subject?: string; cc?: string[] };
  /** On Discord: who and what is tagged in it. */
  mentions?: TDiscordMention[];
};

/** Changes or takes back one of ours, on the customer's phone too. */
export function useChangeMessage(chatId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, content }: { id: string; content: string | null }) =>
      content === null
        ? request<TChatMessage>("delete", crm.conversationMessage(chatId, id))
        : request<TChatMessage>("patch", crm.conversationMessage(chatId, id), {
            content,
          }),
    onSuccess: ({ id, content, editedAt, isDeleted }) =>
      patchMessage(client, chatId, id, { content, editedAt, isDeleted }),
    onError: (error) => toast.error((error as unknown as TApiError).message),
  });
}

/** An email the way it was laid out, as HTML. */
export const useOriginal = (messageId: string) =>
  useQuery({
    queryKey: ["original", messageId],
    queryFn: () => request<string>("get", crm.messageOriginal(messageId)),
    staleTime: Infinity,
  });

/** Tells the customer someone is writing, every few seconds at most. */
export function useTyping(chatId: string) {
  const last = useRef(0);
  return useCallback(() => {
    if (Date.now() - last.current < 8_000) return;
    last.current = Date.now();
    void request("post", crm.conversationTyping(chatId)).catch(() => undefined);
  }, [chatId]);
}

/** Shows the reply at once, then settles it with what the API stored. */
export function useSendMessage(chatId: string) {
  const client = useQueryClient();
  const { user } = useAuth();
  return useMutation({
    // One at a time, so several files arrive in the order they were picked.
    scope: { id: `send-${chatId}` },
    mutationFn: async ({
      text,
      media,
      native,
      quoted,
      email,
      mentions,
    }: TOutgoing) =>
      withMedia(
        await request<TChatMessage>("post", crm.conversationMessages(chatId), {
          content: text,
          ...media,
          ...(native ? { native } : {}),
          ...(quoted ? { quotedMessageId: quoted.id } : {}),
          ...email,
          ...(mentions?.length ? { mentions } : {}),
        }),
      ),
    onMutate: ({ text, media, native, quoted, mentions }) => {
      const draft: TChatMessage = {
        id: `sending-${crypto.randomUUID()}`,
        conversationId: chatId,
        sender: "AGENT",
        senderUserId: user.id,
        isAutomatic: false,
        content: text,
        mediaUrl: null,
        mediaType: null,
        mediaFilename: null,
        mediaMimeType: null,
        native: native ?? null,
        email: null,
        discord: mentions?.length ? { mentions } : null,
        link: null,
        ...media,
        externalMessageId: null,
        reactions: null,
        quotedMessageId: quoted?.id ?? null,
        quotedContent: quoted?.content ?? null,
        quotedSender: quoted?.sender ?? null,
        quotedAuthor: quoted?.authorName ?? null,
        authorId: null,
        authorName: null,
        isDeleted: false,
        editedAt: null,
        deliveryStatus: "PENDING",
        deliveryError: null,
        aiSources: null,
        correctedFaqId: null,
        transcript: null,
        scan: null,
        createdAt: new Date().toISOString(),
        isOptimistic: true,
      };
      addMessage(client, chatId, withMedia(draft), {
        changes: { unreadCount: 0 },
      });
      return { draftId: draft.id };
    },
    onSuccess: (message, _sent, { draftId }) => {
      addMessage(client, chatId, message, { replaces: draftId });
      playSound("sent");
    },
    onError: (error, _sent, context) => {
      if (context) removeMessage(client, chatId, context.draftId);
      playSound("trouble");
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

export type THandling = {
  status: TCrmConversationStatus;
  assignedTo?: string | null;
};
export const putHandling = (id: string, handling: THandling) =>
  request("patch", crm.conversationStatus(id), handling);
export const putRead = (id: string) =>
  request("post", crm.conversationRead(id));

/** Who has the chat: the AI, a person, or nobody because it has ended. */
export function useSetHandling(chat: TChat) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (handling: THandling) => putHandling(chat.id, handling),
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
    mutationFn: putRead,
    onMutate: (id) => {
      patchChat(client, id, { unreadCount: 0 });
      readInTrees(client, id);
    },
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

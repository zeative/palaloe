"use client";

import { useAuth, useMay } from "@/stores/auth";
import type { TPage } from "@palaloe/contracts";
import {
  type InfiniteData,
  type QueryClient,
  useQueryClient,
} from "@tanstack/react-query";
import { useEffect } from "react";
import { create } from "zustand";
import {
  alertAbout,
  remindOf,
} from "@/components/notifications/message-notifications";
import { playSound, prepareSounds } from "@/components/notifications/audio";
import type { TPlatform } from "@/constants/platforms";
import {
  WS_AUTH_RECONNECT_MS,
  WS_CLOSE_UNAUTHENTICATED,
  WS_DENIED_RETRY_MS,
  resolveWsTarget,
  wsReconnectDelay,
} from "@/utils/ws";
import { applyCall } from "@/services/calls";
import { readInTrees, refreshTrees } from "@/services/discord";
import { withMedia } from ".";
import {
  addMessage,
  inboxKeys,
  patchAuthor,
  patchChat,
  patchContact,
  patchMessage,
  refreshLists,
} from "./cache";
import { recordKeys, refresh } from "@/services/records";
import type { TChat, TLiveEvent, TRecordEvent } from "./types";

/** Chats the AI is writing in right now. */
const useTyping = create<{ chats: Record<string, boolean> }>()(() => ({
  chats: {},
}));

export const useAiTyping = (chatId: string) =>
  useTyping((s) => !!s.chats[chatId]);

const setTyping = (chatId: string, typing: boolean) =>
  useTyping.setState((s) => ({ chats: { ...s.chats, [chatId]: typing } }));

function apply(client: QueryClient, event: TLiveEvent) {
  switch (event.kind) {
    case "message_received": {
      const { conversation, message } = event.data;
      const { id, status, assignedTo, unreadCount, lastInboundAt } =
        conversation;
      addMessage(client, id, withMedia(message), {
        changes: { status, assignedTo, unreadCount, lastInboundAt },
      });
      // It may be new, reopened, or in a list that was not showing it.
      const isListed = client
        .getQueriesData<InfiniteData<TPage<TChat>>>({
          queryKey: inboxKeys.lists,
        })
        .every(([, list]) =>
          list?.pages.some((page) => page.entries.some((c) => c.id === id)),
        );
      refreshLists(client, isListed);
      if (event.platform === "DISCORD") refreshTrees(client);
      break;
    }
    case "message_sent": {
      const { conversationId, message } = event.data;
      // The agent who sent it has it already, from the reply to their request.
      const own = client
        .getQueryData<TChat>(inboxKeys.chat(conversationId))
        ?.messages.find((m) => m.isOptimistic && m.content === message.content);
      addMessage(client, conversationId, withMedia(message), {
        replaces: own?.id,
        // The API counts an answered chat as read.
        changes: message.deliveryStatus === "FAILED" ? {} : { unreadCount: 0 },
      });
      break;
    }
    case "message_updated": {
      const { conversationId, messageId, updates } = event.data;
      patchMessage(client, conversationId, messageId, updates);
      break;
    }
    case "message_status_update": {
      const {
        conversationId,
        messageId,
        deliveryStatus,
        deliveryError = null,
      } = event.data;
      const before = client
        .getQueryData<TChat>(inboxKeys.chat(conversationId))
        ?.messages.find((m) => m.id === messageId)?.deliveryStatus;
      if (deliveryStatus === "DELIVERED" && before === "SENT")
        playSound("delivered");
      if (deliveryStatus === "FAILED" && before && before !== "FAILED")
        playSound("trouble");
      patchMessage(client, conversationId, messageId, {
        deliveryStatus,
        deliveryError,
      });
      break;
    }
    case "message_reaction": {
      const { conversationId, messageId, reactions } = event.data;
      patchMessage(client, conversationId, messageId, { reactions });
      break;
    }
    case "conversation_updated": {
      const { conversationId, ...changes } = event.data;
      patchChat(client, conversationId, changes);
      refreshLists(client);
      break;
    }
    case "contact_updated":
      patchContact(client, event.data.contactId, event.data.changes);
      void client.invalidateQueries({ queryKey: ["contacts"] });
      void client.invalidateQueries({
        queryKey: recordKeys.timeline("contact", event.data.contactId),
      });
      break;
    case "author_picture":
      patchAuthor(client, event.data.authorId, event.data.url);
      break;
    case "call_changed":
      applyCall(client, event.data.call);
      break;
    case "servers_changed":
      refreshTrees(client);
      break;
    case "channels_changed":
      void client.invalidateQueries({ queryKey: ["channels"] });
      break;
    case "conversation_read":
      patchChat(client, event.data.conversationId, { unreadCount: 0 });
      readInTrees(client, event.data.conversationId);
      void client.invalidateQueries({ queryKey: inboxKeys.counts });
      break;
    case "ai_typing_start":
    case "ai_typing_stop":
      setTyping(event.data.conversationId, event.kind === "ai_typing_start");
      break;
  }
}

function applyRecord(client: QueryClient, event: TRecordEvent) {
  if (event.kind === "records_changed") refresh(client, event.data);
  else {
    void client.invalidateQueries({ queryKey: recordKeys.tasks });
    remindOf(event.data.task);
  }
}

function parse(raw: string): TLiveEvent | TRecordEvent | null {
  const { event, data } = JSON.parse(raw) as { event: string; data: unknown };
  const [platform, kind] = event.split(":");
  // "connected" and "pong" keep the socket alive and say nothing.
  if (!kind) return null;
  return {
    platform: platform.toUpperCase() as TPlatform | "CRM",
    kind,
    data,
  } as TLiveEvent | TRecordEvent;
}

const PING_EVERY_MS = 25_000;

/** One socket for the whole app, reopened with a new ticket whenever it drops. */
function openLive(
  onEvent: (event: TLiveEvent | TRecordEvent) => void,
  onReopen: () => void,
) {
  let socket: WebSocket | null = null;
  let retry: ReturnType<typeof setTimeout> | null = null;
  let ping: ReturnType<typeof setInterval> | null = null;
  let attempts = 0;
  let wasOpen = false;
  let opening = false;
  let closed = false;

  const later = (ms: number) => {
    if (closed) return;
    if (retry) clearTimeout(retry);
    retry = setTimeout(open, ms);
  };

  async function open() {
    if (closed || opening || (socket && socket.readyState <= WebSocket.OPEN))
      return;
    opening = true;
    const target = await resolveWsTarget();
    opening = false;
    if (closed) return;
    if (target.status !== "ok") {
      attempts += 1;
      later(
        target.status === "denied"
          ? WS_DENIED_RETRY_MS
          : wsReconnectDelay(attempts),
      );
      return;
    }

    const current = new WebSocket(target.url);
    socket = current;
    current.onopen = () => {
      attempts = 0;
      // Whatever happened while it was down was missed.
      if (wasOpen) onReopen();
      wasOpen = true;
      ping = setInterval(() => current.send('{"event":"ping"}'), PING_EVERY_MS);
    };
    current.onmessage = ({ data }) => {
      const event = parse(data as string);
      if (event) onEvent(event);
    };
    current.onclose = ({ code }) => {
      if (ping) clearInterval(ping);
      if (code === WS_CLOSE_UNAUTHENTICATED) return later(WS_AUTH_RECONNECT_MS);
      attempts += 1;
      later(wsReconnectDelay(attempts));
    };
  }

  // A browser slows timers in a hidden tab: catch up as soon as it is seen.
  const onVisible = () => {
    if (!document.hidden) void open();
  };
  document.addEventListener("visibilitychange", onVisible);
  void open();

  return () => {
    closed = true;
    document.removeEventListener("visibilitychange", onVisible);
    if (retry) clearTimeout(retry);
    if (ping) clearInterval(ping);
    socket?.close();
  };
}

/** Keeps every list, chat and count current. Mounted once, around the app. */
export function useLiveInbox() {
  const client = useQueryClient();
  const mayListen = useMay()("inbox");
  const { user } = useAuth();
  useEffect(prepareSounds, []);
  useEffect(
    () =>
      mayListen
        ? openLive(
            (event) => {
              if (event.platform === "CRM") return applyRecord(client, event);
              apply(client, event);
              alertAbout(event, user.id);
            },
            () => {
              void client.invalidateQueries({ queryKey: inboxKeys.all });
              refresh(client, {});
            },
          )
        : undefined,
    [client, mayListen, user.id],
  );
}

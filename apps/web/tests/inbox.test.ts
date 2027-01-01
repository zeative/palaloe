import { beforeEach, describe, expect, test } from "bun:test";
import { type InfiniteData, QueryClient } from "@tanstack/react-query";
import {
  FULL_ACCESS,
  type TCrmChannel,
  type TDiscordServer,
  type TPage,
} from "@palaloe/contracts";
import { replyLock } from "@/components/inbox/channels";
import {
  type TServerPick,
  serverShown,
} from "@/components/inbox/discord/server-switch";
import { handlerOf } from "@/components/inbox/handler";
import {
  addMessage,
  inboxKeys,
  patchChat,
  patchMessage,
  removeMessage,
} from "@/services/inbox/cache";
import type { TChat, TChatMessage } from "@/services/inbox/types";

const message = (
  id: string,
  extra: Partial<TChatMessage> = {},
): TChatMessage => ({
  id,
  conversationId: "a",
  sender: "USER",
  senderUserId: null,
  isAutomatic: false,
  content: id,
  mediaUrl: null,
  mediaType: null,
  mediaFilename: null,
  mediaMimeType: null,
  native: null,
  email: null,
  discord: null,
  link: null,
  externalMessageId: null,
  reactions: null,
  quotedMessageId: null,
  quotedContent: null,
  quotedSender: null,
  authorId: null,
  authorName: null,
  quotedAuthor: null,
  isDeleted: false,
  editedAt: null,
  deliveryStatus: null,
  deliveryError: null,
  aiSources: null,
  correctedFaqId: null,
  transcript: null,
  scan: null,
  createdAt: "2026-12-24T03:00:00.000Z",
  ...extra,
});

const chat = (id: string, extra: Partial<TChat> = {}): TChat => ({
  id,
  platform: "WHATSAPP",
  externalId: id,
  contactId: id,
  channelId: "c",
  status: "AGENT_HANDLED",
  assignedTo: null,
  escalationReason: null,
  escalationResolved: false,
  escalationMessageId: null,
  escalatedAt: null,
  lastMessageAt: "2026-12-24T03:00:00.000Z",
  lastInboundAt: "2026-12-24T03:00:00.000Z",
  unreadCount: 0,
  createdAt: "2026-12-24T03:00:00.000Z",
  updatedAt: "2026-12-24T03:00:00.000Z",
  contact: null,
  channel: null,
  messages: [message(`${id}-last`)],
  ...extra,
});

describe("the inbox cache", () => {
  let client: QueryClient;
  const listKey = [...inboxKeys.lists, {}];
  const ids = () =>
    client
      .getQueryData<InfiniteData<TPage<TChat>>>(listKey)!
      .pages.map((page) => page.entries.map((entry) => entry.id));
  const thread = () =>
    client
      .getQueryData<TChat>(inboxKeys.chat("a"))!
      .messages.map((entry) => entry.id);

  beforeEach(() => {
    client = new QueryClient();
    const page = (entries: TChat[]) => ({
      entries,
      totalData: 3,
      totalPage: 2,
    });
    client.setQueryData(listKey, {
      pages: [page([chat("b"), chat("c")]), page([chat("a")])],
      pageParams: [1, 2],
    });
    client.setQueryData(inboxKeys.chat("a"), chat("a"));
  });

  test("a new message moves its chat to the top, from any page", () => {
    addMessage(client, "a", message("new"), { changes: { unreadCount: 1 } });
    expect(ids()).toEqual([["a", "b", "c"], []]);
    expect(thread()).toEqual(["a-last", "new"]);
  });

  test("a sent message replaces its draft, and arrives once", () => {
    addMessage(client, "a", message("draft", { isOptimistic: true }));
    // The socket can be faster than the reply to our own request.
    addMessage(client, "a", message("real"), { replaces: "draft" });
    addMessage(client, "a", message("real"), { replaces: "draft" });
    expect(thread()).toEqual(["a-last", "real"]);
  });

  test("a refused message goes away", () => {
    addMessage(client, "a", message("draft", { isOptimistic: true }));
    removeMessage(client, "a", "draft");
    expect(thread()).toEqual(["a-last"]);
  });

  test("a change shows in the list and in the open chat", () => {
    patchChat(client, "a", { status: "RESOLVED" });
    expect(client.getQueryData<TChat>(inboxKeys.chat("a"))?.status).toBe(
      "RESOLVED",
    );
    const list = client.getQueryData<InfiniteData<TPage<TChat>>>(listKey)!;
    expect(list.pages[1]!.entries[0]!.status).toBe("RESOLVED");
  });

  test("how far a message got shows in both as well", () => {
    patchMessage(client, "a", "a-last", { deliveryStatus: "READ" });
    const [last] = client.getQueryData<TChat>(inboxKeys.chat("a"))!.messages;
    expect(last!.deliveryStatus).toBe("READ");
    const list = client.getQueryData<InfiniteData<TPage<TChat>>>(listKey)!;
    const [shown] = list.pages[1]!.entries[0]!.messages;
    expect(shown!.deliveryStatus).toBe("READ");
    expect(list.pages[0]!.entries[0]!.messages[0]!.deliveryStatus).not.toBe(
      "READ",
    );
  });
});

describe("when replies are closed", () => {
  const at = Date.parse("2026-12-24T03:00:00.000Z");
  const hour = 60 * 60_000;

  test("WhatsApp and Instagram close a day after the customer wrote", () => {
    expect(replyLock(chat("a"), undefined, at + 23 * hour)).toBeNull();
    expect(replyLock(chat("a"), undefined, at + 25 * hour)).not.toBeNull();
    const instagram = chat("a", { platform: "INSTAGRAM", lastInboundAt: null });
    expect(replyLock(instagram, undefined, at)).toContain(
      "hasn't written to you yet",
    );
  });

  test("an account that is off closes its chats, whatever the hour", () => {
    const account = { canSend: true } as TCrmChannel;
    expect(replyLock(chat("a"), account, at)).toBeNull();
    expect(
      replyLock(chat("a"), { ...account, canSend: false }, at),
    ).toBeTruthy();
  });

  test("TikTok Shop has no such window, Shopee has no replies", () => {
    const shop = chat("a", { platform: "TIKTOK_SHOP" });
    expect(replyLock(shop, undefined, at + 99 * hour)).toBeNull();
    expect(
      replyLock(chat("a", { platform: "SHOPEE" }), undefined, at),
    ).not.toBeNull();
  });
});

describe("who has a chat", () => {
  const team = [
    {
      id: "2",
      fullName: "Budi",
      email: "b@x.test",
      role: "ADMIN",
      roleName: "Admin",
      access: FULL_ACCESS,
      channels: null,
      ownChannels: null,
      language: null,
      createdAt: "",
    },
  ];
  const label = (extra: Partial<TChat>) =>
    handlerOf(chat("a", extra), "1", team).label;

  test("names you, a colleague, or nobody", () => {
    expect(label({ assignedTo: "1" })).toBe("You're replying");
    expect(label({ assignedTo: "2" })).toBe("Budi");
    expect(label({ assignedTo: "gone" })).toBe("A teammate");
    expect(label({})).toBe("Unassigned");
    expect(label({ status: "ESCALATED", assignedTo: "2" })).toBe("Escalated");
  });
});

describe("the server on screen", () => {
  const server = (id: string, rooms: string[]) =>
    ({
      id,
      name: id,
      categories: [
        {
          id: `${id}-c`,
          name: null,
          channels: rooms.map((room) => ({
            id: room,
            threads: [{ id: `${room}-t` }],
          })),
        },
      ],
    }) as unknown as TDiscordServer;
  const servers = [server("a", ["a1"]), server("b", ["b1"])];
  const shown = (openId: string | null, picked?: TServerPick) =>
    serverShown(servers, openId, picked)?.id;

  test("is the first one, or the one picked", () => {
    expect(shown(null)).toBe("a");
    expect(shown(null, { id: "b", at: null })).toBe("b");
    expect(serverShown([], null, undefined)).toBeUndefined();
  });
  test("stays on the one picked while a chat of another is open", () => {
    expect(shown("a1", { id: "b", at: "a1" })).toBe("b");
  });
  test("goes along with what is opened", () => {
    expect(shown("b1", { id: "a", at: null })).toBe("b");
    expect(shown("b1-t", { id: "a", at: "a1" })).toBe("b");
  });
  test("stays when what is opened is in no list, or the bot left the one picked", () => {
    expect(shown("old", { id: "b", at: "b1" })).toBe("b");
    expect(shown(null, { id: "gone", at: null })).toBe("a");
  });
});

import type { CrmMarketplaceShop } from "$generated/prisma/client/client";
import { storable } from "$lib/storable";
import { log } from "$pkg/logger";
import { prisma } from "$pkg/prisma";
import * as Tiktok from "$pkg/tiktok";
import * as Comments from "./comments.service";
import * as ConversationRepository from "./conversation.repository";
import * as MarketplaceRepository from "./marketplace.repository";
import * as Marketplace from "./marketplace.service";
import { asString, isObject } from "./read";
import { applyReaction, applyStatus } from "./webhook.service";

/** TikTok itself: the messages to an account, and the comments under its videos. */

type TJson = Record<string, unknown>;

/** Called after TikTok was answered: never throws. */
export async function handle(raw: string): Promise<void> {
  try {
    const event = storable(JSON.parse(raw)) as unknown;
    if (!isObject(event)) return;
    const shop = await MarketplaceRepository.findByShop(
      "TIKTOK",
      asString(event.user_openid) ?? ""
    );
    if (!shop || shop.status === "DISCONNECTED") return;
    const content = Tiktok.contentOf(event);
    switch (event.event) {
      case "im_receive_msg":
      case "im_send_msg":
        await onMessage(shop, content);
        break;
      // From Europe TikTok only says that there is one.
      case "im_receive_msg_eu":
        await syncAccount(shop);
        break;
      case "im_mark_read_msg":
        await onRead(content);
        break;
      case "comment.update":
        await onComment(shop, content);
        break;
      case "im_receive_high_intent_comment":
        await onEager(shop, content);
        break;
    }
  } catch (error) {
    log.error("A TikTok event was not processed", { error });
  }
}

type TShop = CrmMarketplaceShop;
/** TikTok sends some of its IDs as numbers. */
const idIn = (value: unknown) =>
  typeof value === "number" ? String(value) : asString(value);
const user = (value: unknown) =>
  isObject(value)
    ? { id: asString(value.id), role: asString(value.role)?.toLowerCase() }
    : { id: null, role: undefined };

async function onMessage(shop: TShop, content: TJson): Promise<void> {
  const messageId = asString(content.message_id);
  const conversationId = asString(content.conversation_id);
  if (!messageId || !conversationId) return;
  const from = user(content.from_user);
  const to = user(content.to_user);
  const isOurs = from.id === shop.shopId || from.role === "business_account";
  const them = isOurs ? to : from;
  const id = them.id ?? asString(content.unique_identifier);
  if (!id) return;
  const username = asString(isOurs ? content.to : content.from);
  const type = asString(content.type) ?? "";

  if (type === "reaction") {
    for (const one of Array.isArray(content.reaction) ? content.reaction : []) {
      if (!isObject(one) || isOurs) continue;
      await applyReaction(
        "TIKTOK",
        Marketplace.externalMessageId(
          "TIKTOK",
          asString(one.original_msg_id) ?? ""
        ),
        id,
        one.operation === "REMOVE" ? "" : (asString(one.emoji) ?? ""),
        username
      );
    }
    return;
  }
  const isStored = await Marketplace.ingest({
    platform: "TIKTOK",
    channelId: shop.channelId,
    conversationExternalId: conversationId,
    messageId,
    sender: isOurs ? "AGENT" : "USER",
    buyer: { id, name: username, username },
    at: new Date(Number(content.timestamp) || Date.now()),
    ...shown(type, content),
  });
  // Our answer to a comment, which only now has a chat it is in.
  if (!isStored && isOurs) await nameChat(messageId, conversationId);
}

async function nameChat(messageId: string, externalId: string) {
  const message = await ConversationRepository.findMessageByExternalId(
    Marketplace.externalMessageId("TIKTOK", messageId)
  );
  if (!message) return;
  await prisma.crmConversation.updateMany({
    where: {
      id: message.conversationId,
      externalId: { startsWith: Marketplace.COMMENT_CHAT },
    },
    data: { externalId },
  });
}

function shown(
  type: string,
  content: TJson
): Pick<Marketplace.TIncoming, "content" | "media"> {
  const part = isObject(content[type]) ? (content[type] as TJson) : {};
  const url = asString(part.url);
  const ref = asString(part.media_id);
  switch (type) {
    case "text":
      return { content: asString(part.body) ?? "" };
    case "image":
    case "video":
      return ref
        ? { content: "", media: { type, ref } }
        : { content: `[${type}]` };
    case "sticker":
    case "emoji":
      return url
        ? { content: "", media: { type: "sticker", url } }
        : { content: `[${type}]` };
    case "share_post":
      return { content: asString(part.embed_url) ?? "[A TikTok video]" };
    case "template":
      return { content: asString(part.title) ?? "[A question card]" };
    default:
      return { content: "[A message TikTok only shows in its app]" };
  }
}

/** They read everything up to a moment. */
async function onRead(content: TJson): Promise<void> {
  const externalId = asString(content.conversation_id);
  const read = isObject(content.read) ? content.read : {};
  const until = Number(read.last_read_timestamp);
  if (!externalId || !until) return;
  const unread = await prisma.crmMessage.findMany({
    where: {
      conversation: { platform: "TIKTOK", externalId },
      sender: { not: "USER" },
      deliveryStatus: { in: ["SENT", "DELIVERED"] },
      // Our clock and theirs differ a little.
      createdAt: { lte: new Date(until + 2_000) },
    },
    select: { externalMessageId: true },
  });
  for (const { externalMessageId } of unread) {
    if (externalMessageId) {
      await applyStatus(externalMessageId, "READ", null, "TIKTOK");
    }
  }
}

async function onComment(shop: TShop, content: TJson): Promise<void> {
  const id = idIn(content.comment_id);
  const postId = idIn(content.video_id);
  // Answers to a comment are a conversation between others. One that answers
  // nothing says so with a zero.
  const isReply =
    content.comment_type === "reply" ||
    (content.comment_type === undefined &&
      Number(content.parent_comment_id ?? 0) !== 0);
  if (content.comment_action !== "insert" || isReply) return;
  const channel = await channelOf(shop);
  if (!id || !postId || !channel) return;
  await Comments.fromTiktok(channel, {
    id,
    postId,
    text: asString(content.text) ?? "",
    authorId: asString(content.unique_identifier),
  });
}

/** TikTok finds them eager to buy: this one may be written to. */
async function onEager(shop: TShop, content: TJson): Promise<void> {
  const id = idIn(content.comment_id);
  const authorId =
    asString(content.unique_identifier) ?? user(content.from_user).id;
  const channel = await channelOf(shop);
  if (!id || !authorId || !channel) return;
  await Comments.mayMessage(channel, {
    id,
    text: asString(content.comment_text) ?? "",
    authorId,
    username: asString(content.from),
  });
}

const channelOf = (shop: TShop) =>
  prisma.crmChannel.findUnique({ where: { id: shop.channelId } });

/** How far back a first look goes. */
const FIRST_MS = 7 * 24 * 60 * 60_000;
const OVERLAP_MS = 5 * 60_000;

/** Chats with something new in them, for what no event told us of. */
export async function syncAccount(shop: TShop) {
  const { channelId } = shop;
  const began = Date.now();
  const since = shop.lastSyncedAt?.getTime() ?? Date.now() - FIRST_MS;
  const before = await prisma.crmMessage.count({
    where: { conversation: { channelId } },
  });
  const changed = (
    await Marketplace.withTiktok(channelId, Tiktok.conversations)
  ).filter(({ updatedAt }) => updatedAt > since);
  for (const { id } of changed) {
    const messages = await Marketplace.withTiktok(channelId, (account) =>
      Tiktok.messages(account, id)
    );
    for (const message of messages) {
      if (Number(message.timestamp) > since) await onMessage(shop, message);
    }
  }
  await MarketplaceRepository.update(shop.id, {
    // A little before we began: what came in meanwhile is not passed over.
    lastSyncedAt: new Date(Math.max(since, began - OVERLAP_MS)),
    lastError: null,
  });
  const after = await prisma.crmMessage.count({
    where: { conversation: { channelId } },
  });
  return { conversations: changed.length, messages: after - before };
}

/** A picture or a video they sent, through our own address of it. */
export async function download(
  channelId: string,
  message: {
    externalMessageId: string | null;
    mediaId: string | null;
    mediaType: string | null;
  },
  conversationId: string
): Promise<Response> {
  return Marketplace.withTiktok(channelId, (account) =>
    Tiktok.download(account, {
      conversationId,
      messageId: (message.externalMessageId ?? "").replace(/^tiktok:/, ""),
      mediaId: message.mediaId ?? "",
      isVideo: message.mediaType === "video",
    })
  );
}

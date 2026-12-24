import {
  CRM_PLATFORM_LABELS,
  CRM_REPLY_WINDOW_MS,
  CRM_TEAM_REACTION_SENDER,
  type crmSendMessageSchema,
  isCrmMarketplacePlatform,
  type TCrmConversationCounts,
  type TCrmPlatform,
  type TCrmUpdateConversationStatusRequest,
} from "@palaloe/contracts";
import type { z } from "zod";
import { fail, ok, type Result } from "$lib/result";
import { isAiConfigured } from "$pkg/config";
import { log } from "$pkg/logger";
import * as Meta from "$pkg/meta";
import * as AiReply from "./ai-reply";
import * as ChannelRepository from "./channel.repository";
import * as ConversationRepository from "./conversation.repository";
import type { TConversationListQuery } from "./crm.validation";
import * as MarketplaceService from "./marketplace.service";
import { withReaction } from "./reaction";
import * as Realtime from "./realtime";

/**
 * Where a new or reopened conversation lands: with the AI when the channel
 * has AI replies on (and the API has an OpenAI key), else with the team.
 */
export async function openStatusFor(
  channelId: string
): Promise<"AI_HANDLED" | "AGENT_HANDLED"> {
  const channel = await ChannelRepository.findById(channelId);
  // Never Shopee: its chat API terms prohibit chatbot replies.
  return channel?.chatbotEnabled &&
    channel.type !== "SHOPEE" &&
    isAiConfigured()
    ? "AI_HANDLED"
    : "AGENT_HANDLED";
}

const NOT_FOUND = () => fail("Conversation not found", 404);

export async function list(
  query: TConversationListQuery,
  callerId: string
): Promise<Result<unknown>> {
  return ok(await ConversationRepository.list(query, callerId));
}

export async function counts(
  callerId: string,
  platform?: TCrmPlatform
): Promise<Result<TCrmConversationCounts>> {
  return ok(await ConversationRepository.counts(callerId, platform));
}

/** Someone on the team opened the thread: nothing in it is unread any more. */
export async function markRead(id: string): Promise<Result<null>> {
  const conversation = await ConversationRepository.findForEvent(id);
  if (!conversation) return NOT_FOUND();
  if (await ConversationRepository.clearUnread(id)) {
    Realtime.publish(conversation.platform, "conversation_read", {
      conversationId: id,
    });
  }
  return ok(null);
}

export async function getById(id: string): Promise<Result<unknown>> {
  const conversation = await ConversationRepository.findDetail(id);
  if (!conversation) return NOT_FOUND();
  return ok(conversation);
}

export type TConversationForSending = NonNullable<
  Awaited<ReturnType<typeof ConversationRepository.findForSending>>
>;

/** Why a reply cannot go out right now, or null when it can. */
export function replyBlocker(
  conversation: TConversationForSending
): string | null {
  const { platform, contact } = conversation;
  // Marketplaces have no 24-hour window: the platform enforces its own rules.
  if (isCrmMarketplacePlatform(platform)) {
    return MarketplaceService.replyBlocker(
      platform,
      conversation.channel.marketplaceShop
    );
  }
  if (platform === "WHATSAPP") {
    if (!Meta.isWhatsappConfigured()) return "WhatsApp is not connected";
    if (!contact.noWhatsapp && !contact.waUserId) {
      return "This contact has no WhatsApp number";
    }
  } else if (platform === "INSTAGRAM") {
    if (!Meta.isInstagramConfigured()) return "Instagram is not connected";
    if (!contact.instagramId) {
      return "This contact has not messaged the Instagram account yet";
    }
  } else {
    return "Replies on this channel are not supported";
  }
  const last = conversation.lastInboundAt?.getTime() ?? 0;
  if (Date.now() - last > CRM_REPLY_WINDOW_MS) {
    return "The 24-hour reply window has closed. The customer has to message first; WhatsApp templates come with broadcasts.";
  }
  return null;
}

const INSTAGRAM_ATTACHMENT: Record<string, Meta.TInstagramAttachmentType> = {
  image: "image",
  video: "video",
  audio: "audio",
  document: "file",
};

/** Sends the message to Meta; resolves to the platform's message ID. */
async function deliver(
  conversation: TConversationForSending,
  data: z.output<typeof crmSendMessageSchema>,
  quotedExternalId: string | null
): Promise<string | null> {
  const { contact } = conversation;
  const text = data.content.trim();

  if (isCrmMarketplacePlatform(conversation.platform)) {
    if (data.mediaUrl && data.mediaType && data.mediaType !== "image") {
      throw new MarketplaceService.SendError(
        "Marketplace chats take text and images only"
      );
    }
    return MarketplaceService.send({
      platform: conversation.platform,
      channelId: conversation.channelId,
      conversationExternalId: conversation.externalId,
      text,
      image: data.mediaUrl
        ? { url: data.mediaUrl, filename: data.mediaFilename }
        : null,
      byAi: data.senderType === "AI",
    });
  }

  if (conversation.platform === "WHATSAPP") {
    const recipient = { phone: contact.noWhatsapp, userId: contact.waUserId };
    if (data.mediaUrl && data.mediaType) {
      return Meta.whatsappSendMedia(recipient, data.mediaType, data.mediaUrl, {
        caption: text || null,
        filename: data.mediaFilename,
        replyToMessageId: quotedExternalId,
      });
    }
    return Meta.whatsappSendText(recipient, text, quotedExternalId);
  }

  const igsid = contact.instagramId as string;
  if (data.mediaUrl && data.mediaType) {
    const mid = await Meta.instagramSendAttachment(
      igsid,
      INSTAGRAM_ATTACHMENT[data.mediaType] ?? "file",
      data.mediaUrl
    );
    // Instagram attachments carry no caption: the text follows on its own.
    if (text) await Meta.instagramSendText(igsid, text);
    return mid;
  }
  return Meta.instagramSendText(igsid, text, quotedExternalId);
}

export async function sendMessage(
  conversationId: string,
  data: z.output<typeof crmSendMessageSchema>,
  agentId: string
): Promise<Result<unknown>> {
  const conversation =
    await ConversationRepository.findForSending(conversationId);
  if (!conversation) return NOT_FOUND();

  const blocker = replyBlocker(conversation);
  if (blocker) {
    return fail(blocker, 422);
  }

  const quoted = data.quotedMessageId
    ? await ConversationRepository.findMessage(data.quotedMessageId)
    : null;
  const quote =
    quoted && quoted.conversationId === conversationId ? quoted : null;

  const now = new Date();
  const message = await ConversationRepository.createMessage({
    conversationId,
    sender: data.senderType,
    senderUserId: agentId,
    content: data.content.trim(),
    ...(data.mediaUrl
      ? {
          mediaUrl: data.mediaUrl,
          mediaType: data.mediaType,
          mediaFilename: data.mediaFilename,
          mediaMimeType: data.mediaMimeType,
        }
      : {}),
    ...(quote
      ? {
          quotedMessageId: quote.id,
          quotedContent: quote.content,
          quotedSender: quote.sender,
        }
      : {}),
    deliveryStatus: "PENDING",
    createdAt: now,
  });

  let externalId: string | null;
  try {
    externalId = await deliver(
      conversation,
      data,
      quote?.externalMessageId ?? null
    );
  } catch (error) {
    const isMarketplace = isCrmMarketplacePlatform(conversation.platform);
    const reason = isMarketplace
      ? MarketplaceService.sendFailure(error)
      : error instanceof Meta.MetaApiError
        ? error.message
        : "Could not reach Meta";
    log.error("Reply failed", {
      conversationId,
      platform: conversation.platform,
      status: error instanceof Meta.MetaApiError ? error.status : undefined,
      code: error instanceof Meta.MetaApiError ? error.code : undefined,
    });
    const failed = await ConversationRepository.updateMessage(message.id, {
      deliveryStatus: "FAILED",
      deliveryError: reason.slice(0, 500),
    });
    Realtime.publish(conversation.platform, "message_sent", {
      conversationId,
      message: failed,
    });
    return fail(
      `${CRM_PLATFORM_LABELS[conversation.platform]} did not accept the message: ${reason}`,
      422
    );
  }

  const sent = await ConversationRepository.updateMessage(message.id, {
    externalMessageId: externalId,
    deliveryStatus: "SENT",
  });

  const updated = await ConversationRepository.update(conversationId, {
    lastMessageAt: now,
    // Answered, so nothing before this is waiting.
    unreadCount: 0,
    ...(data.senderType === "AGENT" && conversation.status !== "AGENT_HANDLED"
      ? { status: "AGENT_HANDLED" }
      : {}),
    ...(data.senderType === "AGENT" && !conversation.assignedTo
      ? { assignedTo: agentId }
      : {}),
  });

  // Every open CRM, the sender's other tabs included, sees the reply.
  Realtime.publish(conversation.platform, "message_sent", {
    conversationId,
    message: sent,
  });
  if (
    updated.status !== conversation.status ||
    updated.assignedTo !== conversation.assignedTo ||
    conversation.unreadCount > 0
  ) {
    Realtime.publish(conversation.platform, "conversation_updated", {
      conversationId,
      status: updated.status,
      assignedTo: updated.assignedTo,
      unreadCount: 0,
    });
  }

  // Answering is reading: blue ticks on the customer's side.
  if (conversation.platform === "WHATSAPP") {
    const lastInbound =
      await ConversationRepository.latestInboundExternalId(conversationId);
    if (lastInbound) {
      Meta.whatsappMarkRead(lastInbound).catch(() => undefined);
    }
  }

  return ok(sent);
}

export async function updateStatus(
  id: string,
  data: TCrmUpdateConversationStatusRequest
): Promise<Result<unknown>> {
  const conversation = await ConversationRepository.findForEvent(id);
  if (!conversation) return NOT_FOUND();
  // Given to an AI that never answers there, the customer would wait forever.
  if (
    data.status === "AI_HANDLED" &&
    (await openStatusFor(conversation.channelId)) !== "AI_HANDLED"
  ) {
    return fail(
      conversation.platform === "SHOPEE"
        ? "Shopee does not allow AI replies"
        : "AI replies are off for this account",
      422
    );
  }

  const updated = await ConversationRepository.update(id, {
    status: data.status,
    // Omitted keeps the assignee; null or "" clears it.
    ...(data.assignedTo === undefined
      ? {}
      : { assignedTo: data.assignedTo || null }),
    ...(data.status === "AI_HANDLED" || data.status === "RESOLVED"
      ? { escalationResolved: true }
      : {}),
    ...(data.status === "RESOLVED" ? { unreadCount: 0 } : {}),
  });
  Realtime.publish(conversation.platform, "conversation_updated", {
    conversationId: id,
    status: updated.status,
    assignedTo: updated.assignedTo,
    escalationResolved: updated.escalationResolved,
    unreadCount: updated.unreadCount,
  });
  // The customer may be waiting already: the AI answers what is open.
  if (data.status === "AI_HANDLED") AiReply.schedule(id);
  return ok(updated);
}

/** Wipes the transcript here (not on the customer's phone) and reopens it. */
export async function reset(id: string): Promise<Result<unknown>> {
  const conversation = await ConversationRepository.findDetail(id);
  if (!conversation) return NOT_FOUND();
  await ConversationRepository.clearMessages(id);
  const updated = await ConversationRepository.update(id, {
    status: await openStatusFor(conversation.channelId),
    assignedTo: null,
    escalationReason: null,
    escalationResolved: false,
    escalationMessageId: null,
    escalatedAt: null,
    unreadCount: 0,
  });
  Realtime.publish(conversation.platform, "conversation_updated", {
    conversationId: id,
    status: updated.status,
    assignedTo: null,
    escalationReason: null,
    escalationResolved: false,
  });
  return ok(updated);
}

export async function react(
  conversationId: string,
  messageId: string,
  emoji: string
): Promise<Result<unknown>> {
  const conversation =
    await ConversationRepository.findForSending(conversationId);
  if (!conversation) return NOT_FOUND();
  const message = await ConversationRepository.findMessage(messageId);
  if (!message || message.conversationId !== conversationId) {
    return fail("Message not found", 404);
  }
  if (!message.externalMessageId) {
    return fail(
      "This message was never delivered, so it cannot take a reaction",
      422
    );
  }

  if (isCrmMarketplacePlatform(conversation.platform)) {
    return fail("Marketplace chats do not support reactions", 422);
  }

  try {
    const { contact } = conversation;
    if (conversation.platform === "WHATSAPP" && Meta.isWhatsappConfigured()) {
      await Meta.whatsappSendReaction(
        { phone: contact.noWhatsapp, userId: contact.waUserId },
        message.externalMessageId,
        emoji
      );
    } else if (
      conversation.platform === "INSTAGRAM" &&
      Meta.isInstagramConfigured() &&
      contact.instagramId
    ) {
      await Meta.instagramSendReaction(
        contact.instagramId,
        message.externalMessageId,
        emoji
      );
    } else {
      return fail("This channel is not connected", 422);
    }
  } catch (error) {
    return fail(
      `The reaction was not accepted: ${error instanceof Meta.MetaApiError ? error.message : "could not reach Meta"}`,
      422
    );
  }

  const reactions = withReaction(
    message.reactions,
    CRM_TEAM_REACTION_SENDER,
    emoji
  );
  const updated = await ConversationRepository.updateMessage(messageId, {
    reactions,
  });
  Realtime.publish(conversation.platform, "message_reaction", {
    conversationId,
    messageId,
    reactions: updated.reactions,
  });
  return ok(updated);
}

/**
 * A received WhatsApp attachment, streamed from Meta. Meta's URL needs the
 * token and expires within minutes, so it is resolved on every view rather
 * than stored. Instagram attachments carry a public CDN URL and never come here.
 */
export async function media(messageId: string): Promise<
  Result<{
    body: ReadableStream<Uint8Array> | null;
    mimeType: string;
    size: number | null;
    filename: string | null;
  }>
> {
  const message = await ConversationRepository.findMessage(messageId);
  if (!message?.mediaId) {
    return fail("Media not found", 404);
  }
  // A marketplace image or video kept as its link (Tokopedia & Shop needs
  // the shop's token to read it); a WhatsApp media id otherwise.
  if (message.mediaId.startsWith("https://")) {
    return marketplaceMedia(message);
  }
  if (!Meta.isWhatsappConfigured()) {
    return fail("WhatsApp is not connected", 422);
  }
  try {
    const file = await Meta.whatsappDownloadMedia(message.mediaId);
    return ok({
      ...file,
      mimeType: message.mediaMimeType || file.mimeType,
      filename: message.mediaFilename,
    });
  } catch (error) {
    log.error("Media download failed", {
      messageId,
      error: error instanceof Error ? error.message : String(error),
    });
    // WhatsApp keeps received media for a limited time only.
    return fail("This attachment is no longer available from WhatsApp", 404);
  }
}

async function marketplaceMedia(
  message: NonNullable<
    Awaited<ReturnType<typeof ConversationRepository.findMessage>>
  >
): ReturnType<typeof media> {
  const conversation = await ConversationRepository.findForSending(
    message.conversationId
  );
  if (conversation?.platform !== "TIKTOK_SHOP") {
    return fail("Media not found", 404);
  }
  try {
    const res = await MarketplaceService.downloadMedia(
      conversation.channelId,
      message.mediaId as string
    );
    const size = Number(res.headers.get("content-length"));
    return ok({
      body: res.body,
      mimeType:
        res.headers.get("content-type") ||
        (message.mediaType === "video" ? "video/mp4" : "image/jpeg"),
      size: Number.isFinite(size) && size > 0 ? size : null,
      filename: message.mediaFilename,
    });
  } catch (error) {
    log.error("Marketplace media download failed", {
      messageId: message.id,
      reason: MarketplaceService.sendFailure(error),
    });
    return fail(
      "This attachment is no longer available from the marketplace",
      404
    );
  }
}

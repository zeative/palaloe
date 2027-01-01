import {
  CRM_DELETE_WINDOW_MS,
  CRM_EDIT_WINDOW_MS,
  CRM_PLATFORM_LABELS,
  CRM_REPLY_WINDOW_MS,
  CRM_TEAM_REACTION_SENDER,
  connectionBehind,
  type crmSendMessageSchema,
  encodeMentions,
  isCrmMarketplacePlatform,
  isViaPhone,
  type TCrmConversationCounts,
  type TCrmDiscord,
  type TCrmPlatform,
  type TCrmUpdateConversationStatusRequest,
  textMaxOf,
} from "@palaloe/contracts";
import type { z } from "zod";
import { fail, ok, type Result } from "$lib/result";
import * as Activity from "$modules/activity/service";
import * as Connections from "$modules/connections/service";
import { isLive, whyNot } from "$pkg/connections";
import * as Discord from "$pkg/discord";
import { log } from "$pkg/logger";
import * as Meta from "$pkg/meta";
import * as Storage from "$pkg/storage";
import * as Web from "$pkg/whatsapp-web";
import * as Providers from "./ai-providers.service";
import * as AiReach from "./ai-reach.service";
import * as AiReply from "./ai-reply";
import * as ChannelRepository from "./channel.repository";
import * as ConversationRepository from "./conversation.repository";
import type { TConversationListQuery } from "./crm.validation";
import * as Email from "./email.service";
import * as MarketplaceService from "./marketplace.service";
import * as Outbound from "./outbound";
import * as Pictures from "./pictures.service";
import { reactionOf, withReaction } from "./reaction";
import * as Realtime from "./realtime";
import { isSample } from "./sample-id";
import { worksIn } from "./sight";
import { textOf } from "./text-of";
import * as TiktokService from "./tiktok.service";

/**
 * Where a new or reopened conversation lands: with the AI when the channel
 * has AI replies on (and a provider is connected), else with the team. Without a
 * contact: whether the AI can answer there at all.
 */
export async function openStatusFor(
  channelId: string,
  contactId?: string
): Promise<"AI_HANDLED" | "AGENT_HANDLED"> {
  const channel = await ChannelRepository.findById(channelId);
  // Never Shopee: its chat API terms prohibit chatbot replies.
  return channel?.chatbotEnabled &&
    channel.type !== "SHOPEE" &&
    (await Providers.isReady()) &&
    (!contactId || (await AiReach.isFor(channel, contactId)))
    ? "AI_HANDLED"
    : "AGENT_HANDLED";
}

const NOT_FOUND = () => fail("Conversation not found", 404);

export async function list(
  query: TConversationListQuery,
  callerId: string
): Promise<Result<unknown>> {
  const page = await ConversationRepository.list(query, callerId);
  for (const chat of page.entries) Pictures.wantFor(chat);
  return ok(page);
}

export async function counts(
  callerId: string,
  only: { platform?: TCrmPlatform; channelId?: string }
): Promise<Result<TCrmConversationCounts>> {
  return ok(await ConversationRepository.counts(callerId, only));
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
  if (!conversation.contact.isGroup) return ok(conversation);
  const authors = new Set(
    conversation.messages.flatMap(({ authorId }) => authorId ?? [])
  );
  return ok({
    ...conversation,
    authorPictures: await Pictures.ofAuthors(
      [...authors],
      conversation.channel
    ),
  });
}

export type TConversationForSending = NonNullable<
  Awaited<ReturnType<typeof ConversationRepository.findForSending>>
>;

/** Why a reply cannot go out right now, or null when it can. */
export function replyBlocker(
  conversation: TConversationForSending
): string | null {
  const { platform, contact } = conversation;
  // Replies in the sample shop are acted out, so nothing has to be connected.
  // Shopee stays closed there, as it is for a real shop.
  const sample = isSample(conversation.id);
  if (sample && platform !== "SHOPEE" && isCrmMarketplacePlatform(platform)) {
    return null;
  }
  // Marketplaces have no 24-hour window: the platform enforces its own rules.
  if (isCrmMarketplacePlatform(platform)) {
    return MarketplaceService.replyBlocker(
      platform,
      conversation.channel.marketplaceShop,
      conversation.externalId
    );
  }
  if (sample) {
    // Only the 24-hour window below applies.
  } else if (platform === "WHATSAPP") {
    const trouble = whyNot(conversation.channel);
    if (trouble) return trouble;
    // The way WhatsApp itself does it: write whenever you like.
    if (isViaPhone(conversation.channel)) return null;
    if (!contact.noWhatsapp && !contact.waUserId) {
      return "This contact has no WhatsApp number";
    }
  } else if (platform === "INSTAGRAM") {
    const trouble = whyNot(conversation.channel);
    if (trouble) return trouble;
    if (!contact.instagramId) {
      return "This contact has not messaged the Instagram account yet";
    }
  } else if (platform === "FACEBOOK") {
    const trouble = whyNot(conversation.channel);
    if (trouble) return trouble;
  } else if (
    platform === "EMAIL" ||
    platform === "DISCORD" ||
    platform === "THREADS"
  ) {
    return whyNot(conversation.channel);
  } else {
    return "Replies on this channel are not supported";
  }
  const last = conversation.lastInboundAt?.getTime() ?? 0;
  if (Date.now() - last > CRM_REPLY_WINDOW_MS) {
    return "The 24-hour reply window has closed. The customer has to message first; WhatsApp templates come with broadcasts.";
  }
  return null;
}

/**
 * Sends the message to its platform; resolves to the platform's message ID.
 * In the sample shop nothing leaves this server.
 */
async function deliver(
  conversation: TConversationForSending,
  data: z.output<typeof crmSendMessageSchema>,
  quotedExternalId: string | null,
  email: Email.TStoredEmail | null
): Promise<string | null> {
  if (isSample(conversation.id)) return null;
  const text = data.content.trim();
  if (email) return Email.deliver(conversation, email, text, data);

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

  if (data.native) {
    return Outbound.sendNative(
      conversation,
      data.native,
      text,
      quotedExternalId
    );
  }
  return data.mediaUrl && data.mediaType
    ? Outbound.sendMedia(
        conversation,
        {
          type: data.mediaType,
          url: data.mediaUrl,
          filename: data.mediaFilename,
          mimeType: data.mediaMimeType,
          isVoice: data.isVoice,
        },
        text,
        quotedExternalId,
        data.mentions
      )
    : Outbound.sendText(conversation, text, quotedExternalId, data.mentions);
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
  const most = textMaxOf(conversation.platform);
  const isOnDiscord = conversation.platform === "DISCORD";
  const mentions = isOnDiscord ? data.mentions : undefined;
  // What is tagged is a number there, which can be longer than the name.
  if (encodeMentions(data.content, mentions).length > most) {
    return fail(`A message takes ${most} characters`, 422);
  }
  // Fetched from this server or by the platform: nobody sends it elsewhere.
  if (data.mediaUrl && !Storage.isOwnFile(data.mediaUrl)) {
    return fail("Attach the file again: this one is not in your bucket", 422);
  }

  if (
    data.native &&
    !isSample(conversationId) &&
    !Outbound.takes(conversation, data.native.type)
  ) {
    return fail(`${conversation.channel.name} can't send that`, 422);
  }

  const quoted = data.quotedMessageId
    ? await ConversationRepository.findMessage(data.quotedMessageId)
    : null;
  const quote =
    quoted && quoted.conversationId === conversationId ? quoted : null;
  const email =
    conversation.platform === "EMAIL"
      ? await Email.envelope(conversation, data, quote)
      : null;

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
    ...(data.native ? { native: data.native } : {}),
    ...(email ? { email } : {}),
    ...(mentions?.length ? { discord: { mentions } } : {}),
    ...(quote
      ? {
          quotedMessageId: quote.id,
          quotedContent: textOf(quote),
          quotedSender: quote.sender,
          quotedAuthor: quote.authorName,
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
      quote?.externalMessageId ?? null,
      email
    );
  } catch (error) {
    const isMarketplace = isCrmMarketplacePlatform(conversation.platform);
    const reason = isMarketplace
      ? MarketplaceService.sendFailure(error)
      : Outbound.failure(error);
    await noteDeadToken(conversation.channel, error);
    log.error("Reply failed", {
      conversationId,
      platform: conversation.platform,
      ...Outbound.failureFields(error),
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

  // In a group the AI only answers who calls it, so the team can talk there too. A
  // channel of a server is everyone's: whoever says something in it has not taken it.
  const takesOver =
    data.senderType === "AGENT" &&
    !(conversation.contact.isGroup && isOnDiscord) &&
    !(conversation.contact.isGroup && conversation.status === "AI_HANDLED");
  const updated = await ConversationRepository.update(conversationId, {
    lastMessageAt: now,
    // Answered, so nothing before this is waiting.
    unreadCount: 0,
    ...(takesOver && conversation.status !== "AGENT_HANDLED"
      ? { status: "AGENT_HANDLED" }
      : {}),
    ...(takesOver && !conversation.assignedTo ? { assignedTo: agentId } : {}),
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
  if (["WHATSAPP", "EMAIL"].includes(conversation.platform)) {
    const lastInbound =
      await ConversationRepository.latestInboundExternalId(conversationId);
    if (lastInbound) Outbound.markRead(conversation, lastInbound);
  }

  return ok(sent);
}

const EDIT_TROUBLE =
  "Only on Discord or a number linked by QR code, and only what you sent";

/** One of ours that its platform still lets us change, and where it is. */
async function changeable(
  conversationId: string,
  messageId: string,
  windowMs: number,
  /** Where it can be changed in no other way than taking it back. */
  isRemoval = false
) {
  const [conversation, message] = await Promise.all([
    ConversationRepository.findForSending(conversationId),
    ConversationRepository.findMessage(messageId),
  ]);
  if (!conversation || message?.conversationId !== conversationId) {
    return fail("Message not found", 404);
  }
  const isAnyTime =
    conversation.platform === "DISCORD" ||
    (isRemoval && conversation.platform === "THREADS");
  if (
    message.sender === "USER" ||
    !(isAnyTime || isViaPhone(conversation.channel))
  ) {
    return fail(EDIT_TROUBLE, 422);
  }
  if (!isAnyTime && Date.now() - message.createdAt.getTime() > windowMs) {
    return fail("It is too long ago for WhatsApp to change this", 422);
  }
  const trouble = whyNot(conversation.channel);
  if (trouble) return fail(trouble, 422);
  return ok({ conversation, message, key: message.externalMessageId });
}

async function settleChange(
  platform: TCrmPlatform,
  conversationId: string,
  messageId: string,
  updates: { content?: string; editedAt?: Date; isDeleted?: boolean }
) {
  const updated = await ConversationRepository.updateMessage(
    messageId,
    updates
  );
  Realtime.publish(platform, "message_updated", {
    conversationId,
    messageId,
    updates,
  });
  return ok(updated);
}

/** Changes the text of a reply, on the customer's phone too. */
export async function editMessage(
  conversationId: string,
  messageId: string,
  content: string
): Promise<Result<unknown>> {
  const found = await changeable(conversationId, messageId, CRM_EDIT_WINDOW_MS);
  if (!found.ok) return found;
  const { conversation, message, key } = found.data;
  if (message.mediaUrl || message.native || message.isDeleted || !key) {
    return fail("Only a text can be changed", 422);
  }
  const most = textMaxOf(conversation.platform);
  const { mentions } = (message.discord ?? {}) as TCrmDiscord;
  if (encodeMentions(content, mentions).length > most) {
    return fail(`A message takes ${most} characters`, 422);
  }
  try {
    const at = [
      conversation.channel.externalChannelId,
      conversation.externalId,
      key,
      content,
    ] as const;
    await (conversation.platform === "DISCORD"
      ? Discord.editText(...at, mentions)
      : Web.editText(...at));
  } catch (error) {
    return fail(`It was not changed: ${Outbound.failure(error)}`, 422);
  }
  return settleChange(conversation.platform, conversationId, messageId, {
    content,
    editedAt: new Date(),
  });
}

/** Takes a reply back, for everyone in the chat. */
export async function deleteMessage(
  conversationId: string,
  messageId: string
): Promise<Result<unknown>> {
  const found = await changeable(
    conversationId,
    messageId,
    CRM_DELETE_WINDOW_MS,
    true
  );
  if (!found.ok) return found;
  const { conversation, key } = found.data;
  // One that never went out only has to go here.
  if (key) {
    try {
      if (conversation.platform === "THREADS") {
        await Outbound.removeOnThreads(conversation, key);
      } else {
        const takeBack =
          conversation.platform === "DISCORD" ? Discord.takeBack : Web.takeBack;
        await takeBack(
          conversation.channel.externalChannelId,
          conversation.externalId,
          key
        );
      }
    } catch (error) {
      return fail(`It was not deleted: ${Outbound.failure(error)}`, 422);
    }
  }
  return settleChange(conversation.platform, conversationId, messageId, {
    isDeleted: true,
  });
}

/** Someone is writing a reply: the customer sees that on WhatsApp. */
export async function typing(id: string): Promise<Result<null>> {
  const conversation = await ConversationRepository.findForSending(id);
  if (!conversation) return NOT_FOUND();
  if (!isSample(id) && !replyBlocker(conversation)) {
    Outbound.typing(
      conversation,
      await ConversationRepository.latestInboundExternalId(id)
    );
  }
  return ok(null);
}

/**
 * Meta answers 190 to a token that was taken back or ran out. The next replies
 * would fail as well, so the account says so before anyone writes them.
 */
async function noteDeadToken(
  channel: TConversationForSending["channel"],
  error: unknown
) {
  const behind = connectionBehind(channel);
  const isDead =
    (error instanceof Meta.MetaApiError && error.code === 190) ||
    (error instanceof Discord.DiscordError && error.status === 401);
  if (!behind || !isDead) return;
  const label = CRM_PLATFORM_LABELS[channel.type];
  await Connections.noteProblem(
    behind.id,
    `${label} no longer takes this token. Paste a new one.`
  );
}

export async function updateStatus(
  id: string,
  data: TCrmUpdateConversationStatusRequest
): Promise<Result<unknown>> {
  const conversation = await ConversationRepository.findForEvent(id);
  if (!conversation) return NOT_FOUND();
  const { isGroup } = conversation.contact;
  if (
    data.status === "AI_HANDLED" &&
    isGroup &&
    !conversation.channel.answersGroups
  ) {
    return fail("The AI does not answer in groups", 422);
  }
  // Given to an AI that never answers there, the customer would wait forever.
  if (
    data.status === "AI_HANDLED" &&
    (await openStatusFor(conversation.channelId)) !== "AI_HANDLED"
  ) {
    return fail(
      conversation.platform === "SHOPEE"
        ? "Shopee does not allow AI replies"
        : (await Providers.isReady())
          ? "AI replies are off for this account"
          : Providers.NOT_READY,
      422
    );
  }

  // With someone who cannot open it, it would be with nobody.
  if (
    data.assignedTo &&
    !(await worksIn(data.assignedTo, conversation.channelId))
  ) {
    return fail("They do not work in this channel", 422, [
      { field: "assignedTo", message: "They do not work in this channel" },
    ]);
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
    // It stays that way when the AI is turned off for the account and on again.
    ...(isGroup && data.status !== "RESOLVED"
      ? { answersHere: data.status === "AI_HANDLED" }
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
  if (data.status === "AI_HANDLED" && !isGroup) AiReply.schedule(id);
  return ok(updated);
}

/** Wipes the transcript here (not on the customer's phone) and reopens it. */
export async function reset(id: string): Promise<Result<unknown>> {
  const conversation = await ConversationRepository.findDetail(id);
  if (!conversation) return NOT_FOUND();
  await ConversationRepository.clearMessages(id);
  await Activity.note("chat_cleared", { about: conversation.contact.name });
  const updated = await ConversationRepository.update(id, {
    status: await openStatusFor(
      conversation.channelId,
      conversation.contact.id
    ),
    assignedTo: null,
    escalationReason: null,
    escalationResolved: false,
    escalationMessageId: null,
    escalatedAt: null,
    unreadCount: 0,
    clearedAt: new Date(),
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
  const sample = isSample(conversationId);
  if (!message.externalMessageId && !sample) {
    return fail(
      "This message was never delivered, so it cannot take a reaction",
      422
    );
  }

  if (isCrmMarketplacePlatform(conversation.platform)) {
    return fail("Marketplace chats do not support reactions", 422);
  }
  if (conversation.platform === "EMAIL") {
    return fail("An email takes no reactions", 422);
  }
  if (conversation.platform === "THREADS") {
    return fail("Threads lets no app react", 422);
  }

  try {
    // In the sample shop it is kept here and sent nowhere.
    if (!sample) {
      const trouble = whyNot(conversation.channel);
      if (trouble) return fail(trouble, 422);
      await Outbound.react(
        conversation,
        message.externalMessageId as string,
        emoji,
        reactionOf(message.reactions, CRM_TEAM_REACTION_SENDER)
      );
    }
  } catch (error) {
    return fail(
      `The reaction was not accepted: ${Outbound.failure(error)}`,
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
 * A received attachment: out of an email, from our own storage. One of WhatsApp's
 * is streamed from where WhatsApp keeps it. Its URL needs a key and expires within minutes, so it is resolved on every view
 * rather than stored. Instagram attachments carry a public CDN URL and never come here.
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
  const stored = Email.storedFile(message.mediaId);
  if (stored) {
    const file = await Storage.opened(stored);
    return file
      ? ok({
          ...file,
          mimeType: message.mediaMimeType ?? "application/octet-stream",
          filename: message.mediaFilename,
        })
      : fail("This file is no longer on the server", 404);
  }
  // A marketplace image or video, or a file from Instagram, kept as its link
  // (TikTok Shop needs the shop's token to read it); a WhatsApp media id otherwise.
  if (
    message.mediaId.startsWith("https://") ||
    message.externalMessageId?.startsWith("tiktok:")
  ) {
    return linkedMedia(message);
  }
  const conversation = await ConversationRepository.findForSending(
    message.conversationId
  );
  if (!conversation || !isLive(conversation.channel)) {
    return fail("This account is not connected", 422);
  }
  const { externalChannelId } = conversation.channel;
  if (conversation.platform === "DISCORD") {
    return onDiscord(externalChannelId, conversation.externalId, message);
  }
  try {
    const file = isViaPhone(conversation.channel)
      ? await Web.downloadMedia(
          externalChannelId,
          conversation.externalId,
          message.mediaId
        )
      : await Meta.whatsappDownloadMedia(externalChannelId, message.mediaId);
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

/** Discord's address of a file is good for a day, so it is asked for each time. */
async function onDiscord(
  bot: string,
  channel: string,
  message: {
    mediaId: string | null;
    mediaMimeType: string | null;
    mediaFilename: string | null;
  }
): ReturnType<typeof media> {
  const GONE = "This attachment is no longer on Discord";
  try {
    const url = await Discord.fileUrl(bot, channel, message.mediaId ?? "");
    const response = url
      ? await fetch(url, { signal: AbortSignal.timeout(60_000) })
      : null;
    if (!response?.ok) return fail(GONE, 404);
    const size = Number(response.headers.get("content-length"));
    return ok({
      body: response.body,
      mimeType:
        message.mediaMimeType ??
        response.headers.get("content-type") ??
        "application/octet-stream",
      size: size > 0 ? size : null,
      filename: message.mediaFilename,
    });
  } catch (error) {
    log.error("Media download failed", { reason: Outbound.failure(error) });
    return fail(GONE, 404);
  }
}

/** An email the way it was laid out. */
export async function original(messageId: string): Promise<Result<string>> {
  const html = await ConversationRepository.originalOf(messageId);
  return html === null ? fail("Message not found", 404) : ok(html);
}

async function linkedMedia(
  message: NonNullable<
    Awaited<ReturnType<typeof ConversationRepository.findMessage>>
  >
): ReturnType<typeof media> {
  const conversation = await ConversationRepository.findForSending(
    message.conversationId
  );
  if (!conversation) return fail("Media not found", 404);
  const { channelId, externalId, platform } = conversation;
  try {
    const url = message.mediaId?.startsWith("https://")
      ? message.mediaId
      : null;
    const res =
      url && (platform === "INSTAGRAM" || platform === "FACEBOOK")
        ? await Meta.instagramFile(url)
        : url
          ? await MarketplaceService.downloadMedia(channelId, url)
          : await TiktokService.download(channelId, message, externalId);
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
    log.error("Media download failed", {
      messageId: message.id,
      reason: MarketplaceService.sendFailure(error),
    });
    return fail(
      `This attachment is no longer available from ${CRM_PLATFORM_LABELS[platform]}`,
      404
    );
  }
}

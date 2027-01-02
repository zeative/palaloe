import {
  apiUrl,
  CRM_WHATSAPP_DIGITS_PATTERN,
  formatWhatsappNumber,
  type TShownNative,
} from "@palaloe/contracts";
import type {
  CrmDeliveryStatus,
  CrmPlatform,
  CrmSender,
} from "$generated/prisma/client/client";
import * as Connections from "$modules/connections/service";
import { log } from "$pkg/logger";
import * as Meta from "$pkg/meta";
import { storedId } from "$pkg/meta/instagram-id";
import { isUniqueViolation } from "$pkg/prisma";
import * as Automations from "./automation.engine";
import * as BroadcastService from "./broadcast.service";
import * as CallEvents from "./call-events";
import * as ChannelRepository from "./channel.repository";
import * as Comments from "./comments.service";
import * as ContactRepository from "./contact.repository";
import * as ConversationRepository from "./conversation.repository";
import { openStatusFor } from "./conversation.service";
import * as Facebook from "./facebook.service";
import * as Files from "./files.service";
import * as Native from "./native";
import { withReaction } from "./reaction";
import { asArray, asString, isObject } from "./read";
import * as Realtime from "./realtime";
import { QUOTE_PREVIEW, textOf } from "./text-of";

/**
 * Meta's messaging webhooks, after the controller has checked the signature.
 *
 * Meta delivers at least once and retries anything that is not answered 200,
 * so every write here is idempotent on the platform's message id. Nothing in
 * a payload is trusted beyond its shape: every field is read defensively and
 * an event that does not match what we handle is skipped, never thrown on.
 */

type TJson = Record<string, unknown>;

export const MAX_CONTENT = 4096;

/**
 * Unix seconds (as a string, as Meta sends it) to a Date; now when absent.
 *
 * The event happened somewhere in that second, so a fresh one takes our own
 * clock: truncated, a reply typed right after ours would sort above it.
 */
export function fromUnixSeconds(value: unknown): Date {
  const seconds = Number(value);
  const now = Date.now();
  if (!Number.isFinite(seconds) || seconds <= 0) return new Date(now);
  const start = seconds * 1000;
  // A clock far ahead of ours would pin the conversation to the top for good.
  if (start > now + 60_000) return new Date(now);
  return new Date(Math.max(start, Math.min(now, start + 999)));
}

/** Unix milliseconds, as Instagram and Facebook send them. */
export function fromUnixMillis(value: unknown): Date {
  const millis = Number(value);
  if (!Number.isFinite(millis) || millis <= 0) return new Date();
  return millis > Date.now() + 60_000 ? new Date() : new Date(millis);
}

export async function handle(payload: unknown): Promise<void> {
  if (!isObject(payload)) return;
  if (payload.object === "whatsapp_business_account") {
    for (const entry of asArray(payload.entry)) {
      if (!isObject(entry)) continue;
      for (const change of asArray(entry.changes)) {
        if (!isObject(change) || !isObject(change.value)) continue;
        if (change.field === "messages" || change.field === "calls") {
          await handleWhatsappValue(change.value, change.field);
        }
      }
    }
  } else if (payload.object === "instagram") {
    for (const entry of asArray(payload.entry)) {
      if (!isObject(entry)) continue;
      const accountId = asString(entry.id);
      if (!accountId) continue;
      for (const event of asArray(entry.messaging)) {
        if (isObject(event)) await handleInstagramEvent(accountId, event);
      }
      // One event, or a list of them: it depends on the kind of app.
      for (const change of [entry, ...asArray(entry.changes)]) {
        if (!isObject(change) || change.field !== "comments") continue;
        if (isObject(change.value)) {
          await Comments.fromInstagram(accountId, change.value);
        }
      }
    }
  } else if (payload.object === "page") {
    for (const entry of asArray(payload.entry)) {
      if (isObject(entry)) await Facebook.handle(entry);
    }
  }
}

// ---------------------------------------------------------------------------
// Shared
// ---------------------------------------------------------------------------

export type TInbound = {
  channelId: string;
  platform: CrmPlatform;
  contactId: string;
  /**
   * The customer's handle on the platform (BSUID or phone, IGSID), or the
   * marketplace's conversation id, which replies are addressed to.
   */
  externalId: string;
  /** Keep `externalId` current on an existing thread (marketplaces). */
  refreshExternalId?: boolean;
  at: Date;
  /** USER for the customer; AGENT for an echo of what the business sent. */
  sender: CrmSender;
  /** The AI stays out of it: mail nobody wrote. */
  isForPeople?: boolean;
  /** Where on Discord it is, as parts of a server can be closed (crm/sight.ts). */
  within?: string[];
};

/**
 * Finds or opens the contact's thread on this channel and records activity.
 * `created` says whether this call opened it, for Palaloe's live list.
 */
export async function touchConversation(inbound: TInbound) {
  const isCustomer = inbound.sender === "USER";
  const opensWith = () =>
    inbound.isForPeople
      ? "AGENT_HANDLED"
      : openStatusFor(inbound.channelId, inbound.contactId);
  let created = false;
  let conversation = await ConversationRepository.findByChannelAndContact(
    inbound.channelId,
    inbound.contactId
  );
  if (!conversation) {
    try {
      conversation = await ConversationRepository.create({
        platform: inbound.platform,
        externalId: inbound.externalId,
        contactId: inbound.contactId,
        channelId: inbound.channelId,
        ...(inbound.within ? { within: inbound.within } : {}),
        status: await opensWith(),
        lastMessageAt: inbound.at,
        lastInboundAt: isCustomer ? inbound.at : null,
      });
      created = true;
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      conversation = await ConversationRepository.findByChannelAndContact(
        inbound.channelId,
        inbound.contactId
      );
      if (!conversation) throw error;
    }
  } else {
    const later = (a: Date | null, b: Date) => (a && a > b ? a : b);
    conversation = await ConversationRepository.update(
      conversation.id,
      {
        lastMessageAt: later(conversation.lastMessageAt, inbound.at),
        ...(inbound.refreshExternalId &&
        conversation.externalId !== inbound.externalId
          ? { externalId: inbound.externalId }
          : {}),
        ...(isCustomer
          ? { lastInboundAt: later(conversation.lastInboundAt, inbound.at) }
          : {}),
        // A customer writing again reopens a closed thread.
        ...(isCustomer && conversation.status === "RESOLVED"
          ? {
              status: await opensWith(),
              escalationResolved: false,
            }
          : {}),
      },
      { by: isCustomer ? "customer" : "automation" }
    );
  }
  await Promise.all([
    ChannelRepository.touch(inbound.channelId, inbound.at),
    ContactRepository.update(inbound.contactId, { lastUpdated: inbound.at }),
  ]);
  return { conversation, created };
}

/** Tells open CRMs about a stored message, with its thread for the list. */
export async function announceMessage(
  platform: CrmPlatform,
  conversationId: string,
  message: Awaited<ReturnType<typeof ConversationRepository.updateMessage>>,
  isNewConversation: boolean,
  /** Shown, and no sound is made of it. */
  isQuiet = false
) {
  // By the time someone reads it, its file was looked at.
  if (Files.isCustomers(message)) void Files.look(message.id);
  if (Realtime.openSockets() === 0) return;
  try {
    const conversation =
      await ConversationRepository.findForEvent(conversationId);
    if (!conversation) return;
    Realtime.publish(platform, "message_received", {
      conversation,
      message,
      isNewConversation,
      ...(isQuiet ? { isQuiet } : {}),
    });
  } catch (error) {
    // The message is stored; Palaloe picks it up on its next refetch.
    log.warn("Realtime event not sent", { error });
  }
}

/** What a reply points at, for the bubble's quote. */
export async function quoteOf(
  conversationId: string,
  externalId: string | null
) {
  if (!externalId) return {};
  const quoted =
    await ConversationRepository.findMessageByExternalId(externalId);
  if (!quoted || quoted.conversationId !== conversationId) return {};
  return {
    quotedMessageId: quoted.id,
    quotedContent: textOf(quoted).slice(0, QUOTE_PREVIEW),
    quotedSender: quoted.sender,
    quotedAuthor: quoted.authorName,
  };
}

/**
 * Stores one message once; a redelivery of the same id is a no-op. The unread
 * count moves with it: up for the customer, back to none when the team
 * answered from the phone or the marketplace's own app.
 */
export async function storeMessage(
  data: Parameters<typeof ConversationRepository.createMessage>[0],
  {
    isNews = true,
    isPast = false,
  }: {
    /** False: whatever waits there waits as before. */
    isNews?: boolean;
    /** It was said long ago, and is only fetched now: nobody is told. */
    isPast?: boolean;
  } = {}
) {
  try {
    const message = await ConversationRepository.createMessage(data, isPast);
    if (isNews && !isPast) {
      await ConversationRepository.update(data.conversationId, {
        unreadCount: data.sender === "USER" ? { increment: 1 } : 0,
      });
    }
    return message;
  } catch (error) {
    if (isUniqueViolation(error)) return null;
    throw error;
  }
}

export async function applyReaction(
  platform: CrmPlatform,
  targetExternalId: string | null,
  contactId: string,
  emoji: string,
  senderName?: string | null
) {
  if (!targetExternalId) return;
  const target =
    await ConversationRepository.findMessageByExternalId(targetExternalId);
  if (!target) return;
  const updated = await ConversationRepository.updateMessage(target.id, {
    reactions: withReaction(
      target.reactions,
      contactId,
      emoji,
      senderName ?? undefined
    ),
  });
  Realtime.publish(platform, "message_reaction", {
    conversationId: target.conversationId,
    messageId: target.id,
    reactions: updated.reactions,
  });
}

// ---------------------------------------------------------------------------
// WhatsApp
// ---------------------------------------------------------------------------

const WHATSAPP_MEDIA_TYPES = [
  "image",
  "video",
  "audio",
  "document",
  "sticker",
] as const;
type TWhatsappMediaType = (typeof WHATSAPP_MEDIA_TYPES)[number];

const DELIVERY_RANK: Record<CrmDeliveryStatus, number> = {
  PENDING: 0,
  SENT: 1,
  DELIVERED: 2,
  READ: 3,
  FAILED: 4,
};

const WHATSAPP_STATUS: Record<string, CrmDeliveryStatus> = {
  sent: "SENT",
  delivered: "DELIVERED",
  read: "READ",
  // A voice note that was listened to has certainly been read.
  played: "READ",
  failed: "FAILED",
};

/** The first event of an account proves its webhook works. */
const noteHeard = (service: "whatsapp" | "instagram", account: string) =>
  Connections.heardFrom([`${service}:${account}`]).catch((error) =>
    log.error("An account's first event was not noted", { error })
  );

async function handleWhatsappValue(value: TJson, field: "messages" | "calls") {
  const metadata = isObject(value.metadata) ? value.metadata : {};
  const phoneNumberId = asString(metadata.phone_number_id);
  if (!phoneNumberId) return;
  const channel = await ChannelRepository.findByExternalId(phoneNumberId);
  if (!channel) {
    log.warn("Webhook for an unknown WhatsApp number, skipped", {});
    return;
  }
  await noteHeard("whatsapp", phoneNumberId);

  // Profile names, keyed by both handles WhatsApp may send.
  const names = new Map<string, string>();
  for (const contact of asArray(value.contacts)) {
    if (!isObject(contact)) continue;
    const name = isObject(contact.profile)
      ? asString(contact.profile.name)
      : null;
    if (!name) continue;
    for (const key of [asString(contact.user_id), asString(contact.wa_id)]) {
      if (key) names.set(key, name);
    }
  }

  if (field === "calls") {
    await CallEvents.fromMeta(channel, value, names);
    return;
  }
  for (const message of asArray(value.messages)) {
    if (!isObject(message)) continue;
    try {
      if (await CallEvents.onPermission(message)) continue;
      await handleWhatsappMessage(channel.id, message, names);
    } catch (error) {
      log.error("WhatsApp message not stored", { error });
    }
  }
  for (const status of asArray(value.statuses)) {
    if (!isObject(status)) continue;
    try {
      await handleWhatsappStatus(status);
    } catch (error) {
      log.error("WhatsApp status not applied", { error });
    }
  }
}

/** Phone as stored on a contact: digits only, or null when it is not a number. */
export function whatsappDigits(value: string | null): string | null {
  const digits = value?.replace(/\D/g, "") ?? "";
  return CRM_WHATSAPP_DIGITS_PATTERN.test(digits) ? digits : null;
}

export async function upsertWhatsappContact(
  phone: string | null,
  userId: string | null,
  profileName: string | null
) {
  const existing = await ContactRepository.findByWhatsapp(phone, userId);
  if (existing) {
    // Fill in a handle WhatsApp has only now shared; never overwrite one.
    const patch: { waUserId?: string; noWhatsapp?: string; name?: string } = {};
    if (userId && !existing.waUserId) patch.waUserId = userId;
    if (phone && !existing.noWhatsapp) patch.noWhatsapp = phone;
    // A placeholder name gives way to the profile name; an edited one stays.
    if (
      profileName &&
      (existing.name === "WhatsApp user" ||
        (existing.noWhatsapp &&
          existing.name === formatWhatsappNumber(existing.noWhatsapp)))
    ) {
      patch.name = profileName;
    }
    if (Object.keys(patch).length > 0) {
      try {
        await ContactRepository.update(existing.id, patch);
      } catch (error) {
        // The handle belongs to another contact already; keep both as they are.
        if (!isUniqueViolation(error)) throw error;
      }
    }
    return existing.id;
  }

  try {
    const created = await ContactRepository.create({
      name:
        profileName ?? (phone ? formatWhatsappNumber(phone) : "WhatsApp user"),
      category: "WHATSAPP",
      noWhatsapp: phone,
      waUserId: userId,
    });
    return created.id;
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    const raced = await ContactRepository.findByWhatsapp(phone, userId);
    if (!raced) throw error;
    return raced.id;
  }
}

async function handleWhatsappMessage(
  channelId: string,
  message: TJson,
  names: Map<string, string>
) {
  const externalMessageId = asString(message.id);
  const type = asString(message.type);
  if (!externalMessageId || !type) return;
  if (await ConversationRepository.findMessageByExternalId(externalMessageId)) {
    return; // a redelivery
  }

  const userId = asString(message.from_user_id);
  const phone = whatsappDigits(asString(message.from));
  if (!userId && !phone) return;
  const profileName =
    (userId && names.get(userId)) ||
    (asString(message.from) && names.get(asString(message.from) as string)) ||
    null;

  const contactId = await upsertWhatsappContact(phone, userId, profileName);
  const at = fromUnixSeconds(message.timestamp);

  if (type === "reaction") {
    const reaction = isObject(message.reaction) ? message.reaction : {};
    // No emoji means the customer took their reaction back.
    await applyReaction(
      "WHATSAPP",
      asString(reaction.message_id),
      contactId,
      asString(reaction.emoji) ?? "",
      profileName
    );
    return;
  }

  const { conversation, created } = await touchConversation({
    channelId,
    platform: "WHATSAPP",
    contactId,
    externalId: userId ?? (phone as string),
    at,
    sender: "USER",
  });

  let content = "";
  let native: TShownNative | null = null;
  let media: {
    mediaType?: string;
    mediaId?: string;
    mediaMimeType?: string;
    mediaFilename?: string;
  } = {};
  if (type === "text") {
    content = isObject(message.text) ? (asString(message.text.body) ?? "") : "";
  } else if ((WHATSAPP_MEDIA_TYPES as readonly string[]).includes(type)) {
    const body = isObject(message[type]) ? (message[type] as TJson) : {};
    content = asString(body.caption) ?? "";
    media = {
      mediaType: type as TWhatsappMediaType,
      mediaId: asString(body.id) ?? undefined,
      mediaMimeType: asString(body.mime_type) ?? undefined,
      mediaFilename: asString(body.filename) ?? undefined,
    };
  } else {
    native = Native.fromMeta(type, message);
    const order = isObject(message.order) ? message.order : {};
    content =
      Native.tapped(type, message) ??
      asString(order.text) ??
      (native ? "" : `[Unsupported WhatsApp message: ${type}]`);
  }

  const context = isObject(message.context) ? message.context : {};
  const stored = await storeMessage({
    conversationId: conversation.id,
    sender: "USER",
    content: content.slice(0, MAX_CONTENT),
    externalMessageId,
    createdAt: at,
    ...media,
    ...(native ? { native } : {}),
    ...(await quoteOf(conversation.id, asString(context.id))),
  });

  if (!stored) return;

  // Media is fetched through our API on demand: Meta's URL needs the token
  // and lives five minutes, so the row points at the proxy route instead.
  const row = media.mediaId
    ? await ConversationRepository.updateMessage(stored.id, {
        mediaUrl: apiUrl.crm.messageMedia(stored.id),
      })
    : stored;
  await announceMessage("WHATSAPP", conversation.id, row, created);
  await Automations.onMessage({
    ...conversation,
    text: content,
    at,
    isFirst: created,
  });
}

async function handleWhatsappStatus(status: TJson) {
  const externalMessageId = asString(status.id);
  const next = WHATSAPP_STATUS[asString(status.status) ?? ""];
  if (!externalMessageId || !next || next === "PENDING") return;

  let deliveryError: string | null = null;
  if (next === "FAILED") {
    const error = asArray(status.errors).find(isObject);
    deliveryError =
      (error &&
        (asString(error.title) ??
          asString(error.message) ??
          (error.code ? `Error ${String(error.code)}` : null))) ||
      "Not delivered";
  }

  // A campaign counts its receipts even when the inbox copy is gone.
  await BroadcastService.applyWhatsappReceipt(
    externalMessageId,
    next,
    fromUnixSeconds(status.timestamp),
    deliveryError
  );
  await applyStatus(externalMessageId, next, deliveryError);
}

/** Moves a WhatsApp message forward: sent, delivered, read, or not at all. */
export async function applyStatus(
  externalMessageId: string,
  next: CrmDeliveryStatus,
  deliveryError: string | null = null,
  platform: CrmPlatform = "WHATSAPP"
) {
  const message =
    await ConversationRepository.findMessageByExternalId(externalMessageId);
  if (!message) return;
  // Webhooks can arrive out of order; never step a message backwards.
  const current = message.deliveryStatus;
  if (current && DELIVERY_RANK[current] >= DELIVERY_RANK[next]) return;
  const updated = await ConversationRepository.updateMessage(message.id, {
    deliveryStatus: next,
    ...(deliveryError ? { deliveryError: deliveryError.slice(0, 500) } : {}),
  });
  Realtime.publish(platform, "message_status_update", {
    conversationId: message.conversationId,
    messageId: message.id,
    deliveryStatus: next,
    deliveryError: updated.deliveryError,
  });
}

// ---------------------------------------------------------------------------
// Instagram
// ---------------------------------------------------------------------------

/** Instagram attachment types, as Palaloe's bubbles name them. */
const INSTAGRAM_MEDIA: Record<string, string> = {
  image: "image",
  video: "video",
  audio: "audio",
  file: "document",
  ig_reel: "video",
  reel: "video",
};

const ECHO_RETRY_MS = 3_000;

function asInstagramId(value: unknown): string | null {
  const id = asString(value);
  return id && storedId(id);
}

export async function upsertInstagramContact(accountId: string, igsid: string) {
  const existing = await ContactRepository.findByInstagramId(igsid);
  if (existing) {
    if (!existing.instagramUsername)
      void fillInstagramProfile(accountId, existing.id, igsid);
    return existing.id;
  }
  try {
    const created = await ContactRepository.create({
      name: "Instagram user",
      category: "INSTAGRAM",
      instagramId: igsid,
    });
    void fillInstagramProfile(accountId, created.id, igsid);
    return created.id;
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    const raced = await ContactRepository.findByInstagramId(igsid);
    if (!raced) throw error;
    return raced.id;
  }
}

/**
 * Instagram webhooks carry only the scoped id; the name and username come
 * from the User Profile API. Best effort and off the webhook's path: a
 * contact without them still works, it just reads "Instagram user".
 */
async function fillInstagramProfile(
  accountId: string,
  contactId: string,
  igsid: string
) {
  try {
    const profile = await Meta.instagramUserProfile(accountId, igsid);
    const contact = await ContactRepository.findRowById(contactId);
    if (!contact) return;
    await ContactRepository.update(contactId, {
      ...(profile.username && !contact.instagramUsername
        ? { instagramUsername: profile.username }
        : {}),
      ...(contact.name === "Instagram user" &&
      (profile.name || profile.username)
        ? { name: (profile.name || profile.username) as string }
        : {}),
    });
  } catch (error) {
    log.warn("Instagram profile lookup failed", {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

async function handleInstagramEvent(accountId: string, event: TJson) {
  try {
    const channel = await ChannelRepository.findByExternalId(accountId);
    if (!channel) {
      log.warn("Webhook for an unknown Instagram account, skipped", {});
      return;
    }
    await noteHeard("instagram", accountId);
    if (isObject(event.message)) {
      await handleInstagramMessage(channel.id, accountId, event, event.message);
    } else if (isObject(event.reaction)) {
      await handleInstagramReaction(event, event.reaction);
    }
  } catch (error) {
    log.error("Instagram event not stored", { error });
  }
}

async function handleInstagramMessage(
  channelId: string,
  accountId: string,
  event: TJson,
  message: TJson
) {
  const mid = asInstagramId(message.mid);
  if (!mid) return;

  if (message.is_deleted === true) {
    const target = await ConversationRepository.findMessageByExternalId(mid);
    if (!target || target.isDeleted) return;
    await ConversationRepository.updateMessage(target.id, { isDeleted: true });
    Realtime.publish("INSTAGRAM", "message_updated", {
      conversationId: target.conversationId,
      messageId: target.id,
      updates: { isDeleted: true },
    });
    return;
  }

  const isEcho = message.is_echo === true;
  const senderId = isObject(event.sender) ? asString(event.sender.id) : null;
  const recipientId = isObject(event.recipient)
    ? asString(event.recipient.id)
    : null;
  // An echo is what the account sent (from Palaloe or the Instagram app):
  // the customer is then the recipient.
  const igsid = isEcho ? recipientId : senderId;
  if (!igsid || igsid === accountId) return;

  if (await ConversationRepository.findMessageByExternalId(mid)) return;
  if (isEcho) {
    // A reply sent from Palaloe is stored before Meta answers with its
    // mid; give that write a moment so its echo is not stored twice.
    await Bun.sleep(ECHO_RETRY_MS);
    if (await ConversationRepository.findMessageByExternalId(mid)) return;
  }

  const contactId = await upsertInstagramContact(accountId, igsid);
  const at = fromUnixMillis(event.timestamp);
  const sender: CrmSender = isEcho ? "AGENT" : "USER";
  const { conversation, created } = await touchConversation({
    channelId,
    platform: "INSTAGRAM",
    contactId,
    externalId: igsid,
    at,
    sender,
  });

  const attachment = asArray(message.attachments).find(isObject);
  const payload =
    attachment && isObject(attachment.payload) ? attachment.payload : {};
  const attachmentType = attachment ? asString(attachment.type) : null;
  const mediaType = attachmentType
    ? (INSTAGRAM_MEDIA[attachmentType] ?? null)
    : null;
  const mediaUrl = asString(payload.url);

  let content = asString(message.text) ?? "";
  if (!content && attachmentType && !mediaType) {
    // Shared posts, story mentions and the like: keep the link if any.
    content = mediaUrl
      ? `[Instagram ${attachmentType}] ${mediaUrl}`
      : `[Instagram ${attachmentType}]`;
  }

  const replyTo = isObject(message.reply_to) ? message.reply_to : {};
  // A picture is shown from where Instagram keeps it. A file goes through us, as
  // it may be anything.
  const isFile = mediaType === "document" && !isEcho;
  const stored = await storeMessage({
    conversationId: conversation.id,
    sender,
    content: content.slice(0, MAX_CONTENT),
    externalMessageId: mid,
    createdAt: at,
    ...(isEcho ? { deliveryStatus: "SENT" as const } : {}),
    ...(mediaType && mediaUrl
      ? { mediaType, mediaUrl, ...(isFile ? { mediaId: mediaUrl } : {}) }
      : {}),
    ...(await quoteOf(conversation.id, asInstagramId(replyTo.mid))),
  });
  if (stored) {
    const row =
      isFile && mediaUrl
        ? await ConversationRepository.updateMessage(stored.id, {
            mediaUrl: apiUrl.crm.messageMedia(stored.id),
          })
        : stored;
    await announceMessage("INSTAGRAM", conversation.id, row, created);
    if (sender === "USER") {
      await Automations.onMessage({
        ...conversation,
        text: content,
        at,
        isFirst: created,
      });
    }
  }
}

async function handleInstagramReaction(event: TJson, reaction: TJson) {
  const senderId = isObject(event.sender) ? asString(event.sender.id) : null;
  if (!senderId) return;
  const contact = await ContactRepository.findByInstagramId(senderId);
  if (!contact) return;
  const removed = asString(reaction.action) === "unreact";
  await applyReaction(
    "INSTAGRAM",
    asInstagramId(reaction.mid),
    contact.id,
    removed ? "" : (asString(reaction.emoji) ?? ""),
    contact.name
  );
}

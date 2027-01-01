import {
  apiUrl,
  formatWhatsappNumber,
  type TShownNative,
  viaPhoneId,
} from "@palaloe/contracts";
import type { CrmSender } from "$generated/prisma/client/client";
import * as Links from "$modules/connections/links";
import * as Connections from "$modules/connections/service";
import { accountsOf } from "$pkg/connections";
import { log } from "$pkg/logger";
import { isUniqueViolation } from "$pkg/prisma";
import {
  groupName,
  isGroup,
  messageKey,
  phoneOf,
  pictureUrl,
} from "$pkg/whatsapp-web";
import * as AiReply from "./ai-reply";
import * as Automations from "./automation.engine";
import * as Broadcasts from "./broadcast.service";
import * as CallEvents from "./call-events";
import * as ChannelRepository from "./channel.repository";
import * as ContactRepository from "./contact.repository";
import * as ConversationRepository from "./conversation.repository";
import * as Native from "./native";
import * as Pictures from "./pictures.service";
import { asArray, asString, isObject } from "./read";
import * as Realtime from "./realtime";
import {
  announceMessage,
  applyReaction,
  applyStatus,
  MAX_CONTENT,
  quoteOf,
  storeMessage,
  touchConversation,
  upsertWhatsappContact,
} from "./webhook.service";

/**
 * What happens on the numbers linked by their QR code, as the engine reports
 * it ($pkg/whatsapp-web). The same inbox as Meta's webhooks fill; what differs
 * is that the phone is another place the team can answer from, so its own
 * messages and reads come in as well.
 */

type TJson = Record<string, unknown>;

export async function handle(event: unknown): Promise<void> {
  if (!isObject(event)) return;
  const kind = asString(event.event) ?? "";
  const deviceId = asString(event.device_id);
  const payload = isObject(event.payload) ? event.payload : {};
  if (!deviceId) return;
  if (kind === "device.paired") {
    const phone = phoneOf(asString(payload.jid) ?? asString(event.device_jid));
    if (phone) await Links.finish(deviceId, phone);
    return;
  }

  const account = accountsOf("whatsapp-web").find(
    ({ keys }) => keys.deviceId === deviceId
  );
  if (!account) return;
  if (kind.startsWith("device.")) {
    await handleDevice(account.id, kind, payload);
    return;
  }
  const phone = account.account;
  if (kind.startsWith("call.")) {
    return CallEvents.fromEngine(phone, kind, payload);
  }
  const chat = asString(payload.chat_id);
  if (chat && isGroup(chat) && !(await takesGroups(phone))) return;
  switch (kind) {
    case "message":
      return handleMessage(phone, payload, asString(event.timestamp));
    case "message.ack":
      return handleReceipt(phone, payload);
    case "message.reaction":
      return handleReaction(phone, payload);
    case "message.edited":
      return handleEdit(phone, payload);
    case "message.revoked":
      return handleRevoke(phone, payload);
    case "group.info":
      return handleGroup(phone, payload);
  }
}

// --- The number itself ----------------------------------------------------------

const until = (value: unknown) => {
  const at = asString(value);
  return at
    ? ` until ${new Date(at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" })} UTC`
    : "";
};

async function handleDevice(id: string, kind: string, payload: TJson) {
  let problem: string | null;
  let stopped = true;
  if (kind === "device.connected") problem = null;
  else if (kind === "device.logged_out") {
    problem = "Signed out on the phone. Link it again.";
  } else if (kind === "device.temporary_ban") {
    const why = asString(payload.reason);
    problem = `WhatsApp blocks this number${until(payload.expires_at)}${why ? `: ${why}` : ""}`;
  } else if (kind === "device.reachout_timelock") {
    // Those who wrote already can still be answered.
    stopped = false;
    problem =
      payload.is_active === true
        ? `WhatsApp keeps this number from starting new chats${until(payload.ends_at)}`
        : null;
  } else if (
    kind === "device.disconnected" &&
    payload.auto_reconnect === false &&
    payload.reason !== "connection_lost"
  ) {
    problem = "WhatsApp closed the connection. Link the number again.";
  } else return;
  if (problem) log.warn("A linked WhatsApp number has a problem", { kind });
  await Connections.noteProblem(id, problem, problem !== null && stopped);
}

// --- Messages -------------------------------------------------------------------

/** How the engine names a file, and how our bubbles do. */
const MEDIA = {
  image: "image",
  video: "video",
  video_note: "video",
  audio: "audio",
  document: "document",
  sticker: "sticker",
} as const;

/** What it understands that we do not draw yet. */
const UNDRAWN = ["list", "template", "buttons", "group_invite"];

const when = (...times: (string | null)[]) => {
  const at = new Date(times.find(Boolean) ?? Date.now());
  const now = Date.now();
  return Number.isNaN(at.getTime()) || at.getTime() > now + 60_000
    ? new Date(now)
    : at;
};

/**
 * The customer of a chat. Its address is their number, or an ID when WhatsApp
 * keeps the number from us; then the ID is all there is to tell them by.
 */
async function customerOf(chat: string, name: string | null) {
  const phone = phoneOf(chat);
  return upsertWhatsappContact(phone, phone ? null : chat, name);
}

/** Not one of those that come in together after a while without a connection. */
const CALL_AGE_MS = 15 * 60_000;
const isFresh = (at: Date) => Date.now() - at.getTime() < CALL_AGE_MS;

/** What someone is called: as the phone saved them, or as they call themselves. */
const nameOf = (payload: TJson) =>
  [payload.sender_display_name, payload.from_name]
    .map(asString)
    // Without either, the engine names them by their address.
    .find((name) => name && /\p{L}/u.test(name)) ?? null;

/** Until WhatsApp says what it is called. */
const UNNAMED_GROUP = "WhatsApp group";
const ASK_AGAIN_MS = 10 * 60_000;
const askedAt = new Map<string, number>();

const takesGroups = async (phone: string) =>
  (await ChannelRepository.findByExternalId(viaPhoneId(phone)))?.groups ===
  true;

/** The group as a chat of its own. Its name is not in its messages. */
async function groupOf(phone: string, chat: string) {
  const known = await ContactRepository.findByWhatsapp(null, chat);
  const isRecent = Date.now() - (askedAt.get(chat) ?? 0) < ASK_AGAIN_MS;
  if (known && (known.name !== UNNAMED_GROUP || isRecent)) return known.id;
  const name = await groupName(viaPhoneId(phone), chat).catch(() => null);
  if (name) askedAt.delete(chat);
  else askedAt.set(chat, Date.now());
  if (known) {
    if (name) await ContactRepository.update(known.id, { name });
    return known.id;
  }
  try {
    const made = await ContactRepository.create({
      name: name ?? UNNAMED_GROUP,
      category: "WHATSAPP",
      waUserId: chat,
      isGroup: true,
    });
    return made.id;
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    const raced = await ContactRepository.findByWhatsapp(null, chat);
    if (!raced) throw error;
    return raced.id;
  }
}

async function handleGroup(phone: string, payload: TJson) {
  const chat = asString(payload.chat_id);
  if (!chat) return;
  const known = await ContactRepository.findByWhatsapp(null, chat);
  if (!known?.isGroup) return;
  if (asArray(payload.changes).includes("picture")) {
    const find = () => pictureUrl(viaPhoneId(phone), chat);
    Pictures.wantOfContact(known.id, find, true);
  }
  const name = asString(payload.name)?.trim();
  if (!name) return;
  await ContactRepository.update(known.id, { name });
  Realtime.publish("WHATSAPP", "contact_updated", {
    contactId: known.id,
    changes: { name },
  });
}

/** Who wrote it, where that is not whoever the chat is with. */
function authorOf(payload: TJson) {
  const authorId = asString(payload.from);
  const phone = phoneOf(authorId);
  return {
    authorId,
    authorName:
      nameOf(payload) ?? (phone ? formatWhatsappNumber(phone) : "Someone"),
  };
}

async function handleMessage(
  phone: string,
  payload: TJson,
  sentAt: string | null
) {
  const id = asString(payload.id);
  const chat = asString(payload.chat_id);
  if (!id || !chat) return;
  const externalMessageId = messageKey(phone, id);
  if (await ConversationRepository.findMessageByExternalId(externalMessageId)) {
    return; // a redelivery
  }
  const channel = await ChannelRepository.findByExternalId(viaPhoneId(phone));
  if (!channel) return;

  const found = Object.entries(MEDIA).find(([name]) => payload[name]);
  const about = found ? payload[found[0]] : null;
  const filename = isObject(about) ? asString(about.filename) : null;
  if (isObject(payload.poll) && payload.poll.type !== "creation") {
    return handlePoll(phone, payload, payload.poll);
  }
  const native = Native.fromEngine(payload);
  // The engine puts these in words as well, which would say it twice.
  let content =
    native && native.type !== "product" ? "" : (asString(payload.body) ?? "");
  if (!content && !found && !native) {
    const kind = UNDRAWN.find((name) => payload[name]);
    // Protocol chatter without anything in it.
    if (!kind) return;
    content = `[Unsupported WhatsApp message: ${kind}]`;
  }

  // Written on the phone, by someone on the team.
  const isOurs = payload.is_from_me === true;
  const sender: CrmSender = isOurs ? "AGENT" : "USER";
  const at = when(asString(payload.timestamp), sentAt);
  const inGroup = isGroup(chat);
  const contactId = inGroup
    ? await groupOf(phone, chat)
    : await customerOf(chat, isOurs ? null : nameOf(payload));
  const { conversation, created } = await touchConversation({
    channelId: channel.id,
    platform: "WHATSAPP",
    contactId,
    externalId: chat,
    refreshExternalId: true,
    at,
    sender,
  });
  const quoted = asString(payload.replied_to_id);
  const quote = await quoteOf(
    conversation.id,
    quoted ? messageKey(phone, quoted) : null
  );
  const stored = await storeMessage({
    conversationId: conversation.id,
    sender,
    content: content.slice(0, MAX_CONTENT),
    externalMessageId,
    createdAt: at,
    ...(isOurs ? { deliveryStatus: "SENT" as const } : {}),
    ...(inGroup && !isOurs ? authorOf(payload) : {}),
    ...(found
      ? {
          mediaType: found[1],
          mediaId: externalMessageId,
          mediaFilename: filename,
        }
      : {}),
    ...(native ? { native } : {}),
    ...quote,
  });
  if (!stored) return;

  // Fetched from WhatsApp when someone looks at it, through our own API.
  const row = found
    ? await ConversationRepository.updateMessage(stored.id, {
        mediaUrl: apiUrl.crm.messageMedia(stored.id),
      })
    : stored;
  await announceMessage("WHATSAPP", conversation.id, row, created);
  if (!isOurs && inGroup && channel.answersGroups && isFresh(at)) {
    AiReply.heardInGroup(conversation.id, {
      id: stored.id,
      author: asString(payload.from) ?? "",
      isCall:
        quote.quotedSender === "AI" ||
        asArray(payload.mentions).some(
          (who) => phoneOf(asString(who)) === phone
        ) ||
        (await AiReply.isCalled(content, channel.callWords)),
    });
  }
  if (!isOurs && !inGroup) {
    await Automations.onMessage({
      ...conversation,
      text: content,
      at,
      isFirst: created,
    });
  }
}

/** Someone voted: the poll shows who for what. Changing it replaces their vote. */
async function handlePoll(phone: string, payload: TJson, vote: TJson) {
  const id = asString(vote.poll_id);
  const { authorId, authorName } = authorOf(payload);
  if (!id || !authorId || vote.type !== "vote") return;
  const message = await ConversationRepository.findMessageByExternalId(
    messageKey(phone, id)
  );
  const poll = message?.native as TShownNative | null | undefined;
  if (!message || poll?.type !== "poll") return;
  const options = asArray(vote.selected_options)
    .map(asString)
    .filter((option): option is string => option !== null);
  const { [authorId]: _, ...others } = poll.votes ?? {};
  const native = {
    ...poll,
    votes:
      options.length > 0
        ? { ...others, [authorId]: { name: authorName, options } }
        : others,
  };
  await ConversationRepository.updateMessage(message.id, { native });
  Realtime.publish("WHATSAPP", "message_updated", {
    conversationId: message.conversationId,
    messageId: message.id,
    updates: { native },
  });
}

const RECEIPT = {
  delivered: "DELIVERED",
  read: "READ",
  played: "READ",
} as const;

async function handleReceipt(phone: string, payload: TJson) {
  const type = asString(payload.receipt_type) ?? "";
  const keys = asArray(payload.ids)
    .map(asString)
    .filter((id): id is string => id !== null)
    .map((id) => messageKey(phone, id));

  // Opened on the phone: nothing waits for the team here either.
  if (type === "read-self" || phoneOf(asString(payload.from)) === phone) {
    for (const key of keys) {
      const message = await ConversationRepository.findMessageByExternalId(key);
      if (message?.sender !== "USER") continue;
      if (await ConversationRepository.clearUnread(message.conversationId)) {
        Realtime.publish("WHATSAPP", "conversation_read", {
          conversationId: message.conversationId,
        });
      }
      return;
    }
    return;
  }

  const reached = RECEIPT[type as keyof typeof RECEIPT];
  if (!reached) return;
  // One of a group has read it: that is not yet everyone.
  const next = isGroup(asString(payload.chat_id) ?? "") ? "DELIVERED" : reached;
  for (const key of keys) {
    await Broadcasts.applyWhatsappReceipt(key, next, new Date(), null);
    await applyStatus(key, next);
  }
}

async function handleReaction(phone: string, payload: TJson) {
  const target = asString(payload.reacted_message_id);
  const chat = asString(payload.chat_id);
  if (!target || !chat || payload.is_from_me === true) return;
  const { authorId, authorName } = authorOf(payload);
  await applyReaction(
    "WHATSAPP",
    messageKey(phone, target),
    // Someone in a group is no contact of ours for a thumbs-up.
    isGroup(chat)
      ? (authorId ?? chat)
      : await customerOf(chat, nameOf(payload)),
    asString(payload.reaction) ?? "",
    authorName
  );
}

function isAuthor(
  { sender, authorId }: { sender: CrmSender; authorId: string | null },
  payload: TJson
) {
  if (sender !== "USER") return payload.is_from_me === true;
  // Everyone in a group can name its messages, by either of their addresses.
  return (
    payload.is_from_me !== true &&
    (!authorId || [payload.from, payload.from_lid].includes(authorId))
  );
}

/**
 * Only whoever wrote a message changes it: the engine passes on what it is
 * told, and a customer could name one of ours.
 */
async function change(
  phone: string,
  payload: TJson,
  id: string | null,
  updates: { content?: string; isDeleted?: boolean }
) {
  const target = id
    ? await ConversationRepository.findMessageByExternalId(
        messageKey(phone, id)
      )
    : null;
  if (!target || !isAuthor(target, payload)) return;
  const changes = {
    ...updates,
    ...(updates.content ? { editedAt: new Date() } : {}),
  };
  await ConversationRepository.updateMessage(target.id, changes);
  Realtime.publish("WHATSAPP", "message_updated", {
    conversationId: target.conversationId,
    messageId: target.id,
    updates: changes,
  });
}

async function handleEdit(phone: string, payload: TJson) {
  const content = asString(payload.body)?.slice(0, MAX_CONTENT);
  if (!content) return;
  await change(phone, payload, asString(payload.original_message_id), {
    content,
  });
}

const handleRevoke = (phone: string, payload: TJson) =>
  change(phone, payload, asString(payload.revoked_message_id), {
    isDeleted: true,
  });

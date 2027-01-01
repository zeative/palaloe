import { apiUrl } from "@palaloe/contracts";
import type { CrmChannel, CrmSender } from "$generated/prisma/client/client";
import * as Connections from "$modules/connections/service";
import { log } from "$pkg/logger";
import * as Facebook from "$pkg/meta/facebook";
import { isUniqueViolation, prisma } from "$pkg/prisma";
import * as Automations from "./automation.engine";
import * as ChannelRepository from "./channel.repository";
import * as Comments from "./comments.service";
import * as ContactRepository from "./contact.repository";
import * as ConversationRepository from "./conversation.repository";
import * as Pictures from "./pictures.service";
import { asArray, asString, isObject } from "./read";
import * as Realtime from "./realtime";
import {
  announceMessage,
  applyReaction,
  fromUnixMillis,
  MAX_CONTENT,
  quoteOf,
  storeMessage,
  touchConversation,
} from "./webhook.service";

/**
 * A Page of Facebook, as Meta tells of it: what people write in Messenger, what the Page
 * answers from anywhere else, and comments under its posts. Read as carefully as the
 * rest of Meta's webhook: nothing in it is trusted beyond its shape.
 */

type TJson = Record<string, unknown>;

/** What a contact is called until Meta says more, if it ever does. */
const SOMEONE = "Facebook user";
/** Ours is stored before Meta has answered with its ID: time for that to happen. */
const ECHO_RETRY_MS = 3_000;
/** Meta shows a thumb as a sticker, and a shared post as a link. */
const MEDIA: Record<string, string> = {
  image: "image",
  sticker: "image",
  video: "video",
  reel: "video",
  ig_reel: "video",
  audio: "audio",
  file: "document",
};

export async function handle(entry: TJson): Promise<void> {
  const pageId = asString(entry.id);
  if (!pageId) return;
  const channel = await ChannelRepository.findByExternalId(pageId);
  if (channel?.type !== "FACEBOOK") {
    log.warn("Webhook for an unknown Facebook Page, skipped", {});
    return;
  }
  await Connections.heardFrom([`facebook:${pageId}`]).catch((error) =>
    log.error("An account's first event was not noted", { error })
  );
  for (const event of asArray(entry.messaging)) {
    if (!isObject(event)) continue;
    try {
      await take(channel, event);
    } catch (error) {
      log.error("Facebook event not stored", { error });
    }
  }
  for (const change of asArray(entry.changes)) {
    if (!isObject(change) || change.field !== "feed") continue;
    if (isObject(change.value)) {
      await Comments.fromFacebook(channel, change.value);
    }
  }
}

const idIn = (value: unknown) => (isObject(value) ? asString(value.id) : null);

async function take(channel: CrmChannel, event: TJson) {
  const at = fromUnixMillis(event.timestamp);
  const sender = idIn(event.sender);
  if (isObject(event.message)) return message(channel, event, event.message);
  // A button of a menu or a card: what it says is what they said.
  if (isObject(event.postback)) {
    const { mid, title } = event.postback;
    return message(channel, event, { mid, text: title });
  }
  if (!sender) return;
  if (isObject(event.reaction)) {
    const { mid, action, emoji } = event.reaction;
    const contact = await ContactRepository.findByFacebookId(sender);
    if (!contact) return;
    return applyReaction(
      "FACEBOOK",
      asString(mid),
      contact.id,
      action === "unreact" ? "" : (asString(emoji) ?? ""),
      contact.name
    );
  }
  if (isObject(event.message_edit)) {
    return edited(asString(event.message_edit.mid), event.message_edit.text);
  }
  if (isObject(event.read)) {
    return seen(channel.id, sender, fromUnixMillis(event.read.watermark), at);
  }
}

async function message(channel: CrmChannel, event: TJson, said: TJson) {
  const mid = asString(said.mid);
  if (!mid) return;
  const isEcho = said.is_echo === true;
  const psid = idIn(isEcho ? event.recipient : event.sender);
  if (!psid || psid === channel.externalChannelId) return;
  if (await ConversationRepository.findMessageByExternalId(mid)) return;
  if (isEcho) {
    await Bun.sleep(ECHO_RETRY_MS);
    if (await ConversationRepository.findMessageByExternalId(mid)) return;
  }

  const at = fromUnixMillis(event.timestamp);
  const sender: CrmSender = isEcho ? "AGENT" : "USER";
  const contactId = await upsertContact(channel.externalChannelId, psid);
  const { conversation, created } = await touchConversation({
    channelId: channel.id,
    platform: "FACEBOOK",
    contactId,
    externalId: psid,
    at,
    sender,
  });

  const text = (asString(said.text) ?? "").slice(0, MAX_CONTENT);
  const files = filesIn(said, Boolean(text));
  const replyTo = isObject(said.reply_to) ? said.reply_to : {};
  const parts = files.length > 0 ? files : [{ text: "" }];
  for (const [i, { mediaType, mediaUrl, text: about }] of parts.entries()) {
    // A file goes through us, as it may be anything.
    const isFile = mediaType === "document" && !isEcho;
    const stored = await storeMessage(
      {
        conversationId: conversation.id,
        sender,
        content: i === 0 ? text || about || "" : about || "",
        // Several pictures are one message there.
        externalMessageId: i === 0 ? mid : `${mid}:${i}`,
        createdAt: new Date(at.getTime() + i),
        ...(isEcho ? { deliveryStatus: "SENT" as const } : {}),
        ...(mediaType && mediaUrl
          ? { mediaType, mediaUrl, ...(isFile ? { mediaId: mediaUrl } : {}) }
          : {}),
        ...(i === 0
          ? await quoteOf(conversation.id, asString(replyTo.mid))
          : {}),
      },
      { isNews: i === 0 }
    );
    if (!stored) return;
    const row = isFile
      ? await ConversationRepository.updateMessage(stored.id, {
          mediaUrl: apiUrl.crm.messageMedia(stored.id),
        })
      : stored;
    await announceMessage("FACEBOOK", conversation.id, row, created && i === 0);
  }
  if (isEcho) return;
  await Automations.onMessage({
    ...conversation,
    text,
    at,
    isFirst: created,
  });
}

type TFile = { mediaType?: string; mediaUrl?: string; text?: string };
function filesIn(said: TJson, hasText: boolean): TFile[] {
  const seenUrls = new Set<string>();
  return asArray(said.attachments)
    .filter(isObject)
    .flatMap((one): TFile[] => {
      const type = asString(one.type) ?? "";
      const payload = isObject(one.payload) ? one.payload : {};
      const said = asString(payload.url);
      const url = said?.startsWith("https://") ? said : null;
      const mediaType = MEDIA[type];
      if (mediaType && url) {
        // A sticker comes twice, as what it is and as a picture.
        if (seenUrls.has(url)) return [];
        seenUrls.add(url);
        return [{ mediaType, mediaUrl: url }];
      }
      // The link they shared is in what they wrote already.
      if (type === "fallback" && hasText) return [];
      const about = [asString(payload.title), url].filter(Boolean).join(" ");
      return [{ text: about || `[Facebook ${type || "attachment"}]` }];
    });
}

async function edited(mid: string | null, text: unknown) {
  const content = asString(text);
  const target =
    mid && (await ConversationRepository.findMessageByExternalId(mid));
  if (!target || content === null) return;
  const updates = {
    content: content.slice(0, MAX_CONTENT),
    editedAt: new Date(),
  };
  await ConversationRepository.updateMessage(target.id, updates);
  Realtime.publish("FACEBOOK", "message_updated", {
    conversationId: target.conversationId,
    messageId: target.id,
    updates,
  });
}

/** They read everything up to there. */
async function seen(channelId: string, psid: string, upTo: Date, now: Date) {
  const rows = await prisma.crmMessage.findMany({
    where: {
      conversation: { channelId, externalId: psid },
      sender: { not: "USER" },
      deliveryStatus: { in: ["SENT", "DELIVERED"] },
      createdAt: {
        lte: upTo,
        // Nobody looks at the ticks of last month.
        gte: new Date(now.getTime() - 7 * 24 * 60 * 60_000),
      },
    },
    select: { id: true, conversationId: true },
  });
  for (const { id, conversationId } of rows) {
    await ConversationRepository.updateMessage(id, { deliveryStatus: "READ" });
    Realtime.publish("FACEBOOK", "message_status_update", {
      conversationId,
      messageId: id,
      deliveryStatus: "READ",
      deliveryError: null,
    });
  }
}

/** `name`: as it stands over a comment, which is the one place Meta always says it. */
export async function upsertContact(
  pageId: string,
  psid: string,
  name: string | null = null
): Promise<string> {
  const known = await ContactRepository.findByFacebookId(psid);
  if (known) {
    if (known.name === SOMEONE) void introduce(pageId, known.id, psid, name);
    return known.id;
  }
  try {
    const { id } = await ContactRepository.create({
      name: name ?? SOMEONE,
      category: "FACEBOOK",
      facebookId: psid,
    });
    void introduce(pageId, id, psid, name);
    return id;
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    const raced = await ContactRepository.findByFacebookId(psid);
    if (!raced) throw error;
    return raced.id;
  }
}

/** Best effort: Meta only tells an app it let see who they are. */
async function introduce(
  pageId: string,
  contactId: string,
  psid: string,
  said: string | null
) {
  try {
    const profile = await Facebook.profile(pageId, psid);
    const name = profile.name ?? said;
    const contact = await ContactRepository.findRowById(contactId);
    if (name && contact?.name === SOMEONE) {
      await ContactRepository.update(contactId, { name });
      Realtime.publish("FACEBOOK", "contact_updated", {
        contactId,
        changes: { name },
      });
    }
    if (profile.picture) {
      Pictures.wantOfContact(contactId, async () => profile.picture);
    }
  } catch (error) {
    log.warn("Facebook did not say who wrote", {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

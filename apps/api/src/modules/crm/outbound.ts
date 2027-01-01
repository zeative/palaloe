import {
  isViaPhone,
  type TDiscordMention,
  type TNative,
  type TNativeType,
} from "@palaloe/contracts";
import type { CrmPlatform } from "$generated/prisma/client/client";
import * as Discord from "$pkg/discord";
import { MailboxError, MailboxRefused } from "$pkg/mailbox";
import * as Meta from "$pkg/meta";
import * as Facebook from "$pkg/meta/facebook";
import * as Storage from "$pkg/storage";
import * as Threads from "$pkg/threads";
import * as Web from "$pkg/whatsapp-web";
import * as ConversationRepository from "./conversation.repository";
import * as Email from "./email.service";
import { isMediaHeader } from "./template-message";
import { keyOf, postOf } from "./threads-id";

/**
 * Sending on WhatsApp, Instagram, Facebook, Threads and Discord: the one place that
 * knows whether an account goes through Meta or is linked by its QR code. Marketplaces
 * and email have their own (marketplace.service, email.service).
 */

/** What is needed of a conversation to answer in it. */
export type TThread = {
  id: string;
  platform: CrmPlatform;
  /** The customer's address there; for a linked number, their JID. */
  externalId: string;
  channel: { type: CrmPlatform; externalChannelId: string };
  contact: {
    noWhatsapp: string | null;
    waUserId: string | null;
    instagramId: string | null;
  };
};

const ATTACHMENT: Record<string, Meta.TInstagramAttachmentType> = {
  image: "image",
  video: "video",
  audio: "audio",
  document: "file",
};

const from = ({ channel }: TThread) => channel.externalChannelId;
const igsid = ({ contact }: TThread) => contact.instagramId as string;
/**
 * WhatsApp's user IDs differ per business, so with numbers of two of them the
 * one this chat came in with is right, and the contact's may not be.
 */
const recipient = ({
  contact,
  externalId,
}: TThread): Meta.TWhatsappRecipient => ({
  phone: contact.noWhatsapp,
  userId: /^\d+$/.test(externalId) ? contact.waUserId : externalId,
});

/** Whose profile it is; the channel says as well that it is on Threads. */
const profile = (thread: TThread) => postOf(from(thread));

/**
 * Nothing is said on Threads but under something: what was picked to answer, or what
 * they wrote last.
 */
async function replyOnThreads(
  thread: TThread,
  text: string,
  quotedExternalId?: string | null,
  media?: TOutgoingMedia
): Promise<string | null> {
  const to =
    quotedExternalId ??
    (await ConversationRepository.latestInboundExternalId(thread.id));
  if (!to) throw new Meta.MetaApiError("There is nothing to reply to", 422);
  if (media && media.type !== "image" && media.type !== "video") {
    throw new Meta.MetaApiError("It takes pictures and videos only", 422);
  }
  const id = await Threads.reply(
    profile(thread),
    postOf(to),
    text,
    media && {
      type: media.type as "image" | "video",
      url: Storage.linkFor(media.url),
    }
  );
  return id && keyOf(id);
}

/** Takes back what we said there. */
export const removeOnThreads = (thread: TThread, key: string) =>
  Threads.remove(profile(thread), postOf(key));

/** Resolves to the platform's ID of the message. */
export async function sendText(
  thread: TThread,
  text: string,
  quotedExternalId?: string | null,
  /** Only Discord has them. */
  mentions?: TDiscordMention[]
): Promise<string | null> {
  if (thread.platform === "DISCORD") {
    return Discord.sendText(
      from(thread),
      thread.externalId,
      text,
      quotedExternalId,
      mentions
    );
  }
  if (thread.platform === "THREADS") {
    return replyOnThreads(thread, text, quotedExternalId);
  }
  if (thread.platform === "FACEBOOK") {
    return Facebook.sendText(
      from(thread),
      thread.externalId,
      text,
      quotedExternalId
    );
  }
  if (isViaPhone(thread.channel)) {
    return Web.sendText(from(thread), thread.externalId, text, {
      quoted: quotedExternalId,
    });
  }
  return thread.platform === "WHATSAPP"
    ? Meta.whatsappSendText(
        from(thread),
        recipient(thread),
        text,
        quotedExternalId
      )
    : Meta.instagramSendText(
        from(thread),
        igsid(thread),
        text,
        quotedExternalId
      );
}

export type TOutgoingMedia = {
  type: Meta.TWhatsappMediaType;
  /** Of a file uploaded here ($pkg/storage). */
  url: string;
  filename?: string | null;
  mimeType?: string | null;
  isVoice?: boolean;
};

export async function sendMedia(
  thread: TThread,
  media: TOutgoingMedia,
  caption: string,
  quotedExternalId?: string | null,
  mentions?: TDiscordMention[]
): Promise<string | null> {
  if (thread.platform === "DISCORD") {
    return Discord.sendFile(
      from(thread),
      thread.externalId,
      media,
      caption,
      quotedExternalId,
      mentions
    );
  }
  if (thread.platform === "THREADS") {
    return replyOnThreads(thread, caption, quotedExternalId, media);
  }
  if (thread.platform === "FACEBOOK") {
    const sent = await Facebook.sendAttachment(
      from(thread),
      thread.externalId,
      ATTACHMENT[media.type] ?? "file",
      Storage.linkFor(media.url),
      quotedExternalId
    );
    // A file carries no text there either.
    if (caption) {
      await Facebook.sendText(from(thread), thread.externalId, caption);
    }
    return sent;
  }
  if (isViaPhone(thread.channel)) {
    return Web.sendMedia(from(thread), thread.externalId, media, {
      caption,
      quoted: quotedExternalId,
      isVoice: media.isVoice,
    });
  }
  if (thread.platform === "WHATSAPP") {
    // A file on this server is handed over, so nobody has to reach in for it.
    const here = Storage.local(media.url);
    return Meta.whatsappSendMedia(
      from(thread),
      recipient(thread),
      media.type,
      here
        ? {
            id: await Meta.whatsappUploadMedia(
              from(thread),
              here,
              media.mimeType || here.type
            ),
          }
        : { link: media.url },
      {
        caption: caption || null,
        filename: media.filename,
        replyToMessageId: quotedExternalId,
        isVoice: media.isVoice,
      }
    );
  }
  const id = await Meta.instagramSendAttachment(
    from(thread),
    igsid(thread),
    ATTACHMENT[media.type] ?? "file",
    Storage.linkFor(media.url)
  );
  // Instagram attachments carry no caption: the text follows on its own.
  if (caption) {
    await Meta.instagramSendText(from(thread), igsid(thread), caption);
  }
  return id;
}

/**
 * A template from a number linked by its QR code, which takes none: the same thing as
 * an ordinary message, its file under the name the team gave it.
 */
export function sendWritten(
  channel: { externalChannelId: string },
  to: string,
  template: {
    displayName: string;
    headerType: string | null;
    headerMediaUrl: string | null;
  },
  text: string
): Promise<string | null> {
  const { headerType, headerMediaUrl: url } = template;
  if (!isMediaHeader(headerType) || !url) {
    return Web.sendText(channel.externalChannelId, to, text);
  }
  const ending = /\.[a-z0-9]+$/.exec(url)?.[0] ?? "";
  return Web.sendMedia(
    channel.externalChannelId,
    to,
    {
      type: (headerType as "IMAGE" | "VIDEO" | "DOCUMENT").toLowerCase() as
        | "image"
        | "video"
        | "document",
      url,
      filename: `${template.displayName.replace(/[\\/:*?"<>|]+/g, " ").trim()}${ending}`,
    },
    { caption: text }
  );
}

/** What a channel has of its own to send; the web app offers the same. */
export function takes(thread: TThread, type: TNativeType): boolean {
  if (thread.platform !== "WHATSAPP") return false;
  const isMetas = type === "buttons";
  const isPhones = type === "poll";
  return isViaPhone(thread.channel) ? !isMetas : !isPhones;
}

export async function sendNative(
  thread: TThread,
  native: TNative,
  text: string,
  quotedExternalId?: string | null
): Promise<string | null> {
  if (isViaPhone(thread.channel)) {
    return Web.sendNative(from(thread), thread.externalId, native);
  }
  if (native.type === "poll") throw new Error("Meta has no polls");
  return Meta.whatsappSendNative(
    from(thread),
    recipient(thread),
    native,
    text,
    quotedExternalId
  );
}

/** "typing…" on the other side. Best effort: nothing waits for it. */
export function typing(thread: TThread, lastInbound: string | null): void {
  let sent: Promise<void> | null = null;
  if (thread.platform === "DISCORD") {
    sent = Discord.typing(from(thread), thread.externalId);
  } else if (thread.platform === "INSTAGRAM") {
    sent = Meta.instagramTyping(from(thread), igsid(thread));
  } else if (thread.platform === "FACEBOOK") {
    sent = Facebook.typing(from(thread), thread.externalId);
  } else if (thread.platform !== "WHATSAPP") {
    return;
  } else if (isViaPhone(thread.channel)) {
    sent = Web.typing(from(thread), thread.externalId);
  } else if (lastInbound) {
    sent = Meta.whatsappTyping(from(thread), lastInbound);
  }
  sent?.catch(() => undefined);
}

/** An empty emoji takes the reaction back. */
export async function react(
  thread: TThread,
  externalMessageId: string,
  emoji: string,
  /** What we reacted with before. The other platforms put the new one in its place. */
  before: string | null = null
): Promise<void> {
  if (thread.platform === "DISCORD") {
    return Discord.react(
      from(thread),
      thread.externalId,
      externalMessageId,
      emoji,
      before
    );
  }
  if (thread.platform === "FACEBOOK") {
    return Facebook.react(
      from(thread),
      thread.externalId,
      externalMessageId,
      emoji
    );
  }
  if (isViaPhone(thread.channel)) {
    return Web.react(from(thread), thread.externalId, externalMessageId, emoji);
  }
  return thread.platform === "WHATSAPP"
    ? Meta.whatsappSendReaction(
        from(thread),
        recipient(thread),
        externalMessageId,
        emoji
      )
    : Meta.instagramSendReaction(
        from(thread),
        igsid(thread),
        externalMessageId,
        emoji
      );
}

/** Blue ticks on the customer's side, or read in the mailbox. Best effort: nothing waits for it. */
export function markRead(thread: TThread, externalMessageId: string): void {
  if (thread.platform === "EMAIL") {
    Email.markRead(from(thread), externalMessageId);
    return;
  }
  if (thread.platform !== "WHATSAPP") return;
  const sent = isViaPhone(thread.channel)
    ? Web.markRead(from(thread), thread.externalId, externalMessageId)
    : Meta.whatsappMarkRead(from(thread), externalMessageId);
  sent.catch(() => undefined);
}

/** Why it did not go out, in the platform's own words where it gave any. */
export function failure(error: unknown): string {
  if (error instanceof Meta.MetaApiError) return error.message;
  if (error instanceof Web.WhatsappWebError) return error.message;
  if (error instanceof Discord.DiscordError) return error.message;
  if (error instanceof MailboxError || error instanceof MailboxRefused) {
    return error.message;
  }
  return "Could not reach it";
}

/** For the log: never the message itself. */
export const failureFields = (error: unknown) =>
  error instanceof Meta.MetaApiError ||
  error instanceof Web.WhatsappWebError ||
  error instanceof Discord.DiscordError
    ? { status: error.status, code: error.code }
    : {};

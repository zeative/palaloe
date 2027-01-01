import {
  CRM_UPLOAD_MEDIA,
  type TCrmKnowledgeFile,
  type TCrmMessageSource,
} from "@palaloe/contracts";
import type { CrmSender } from "$generated/prisma/client/client";
import { log } from "$pkg/logger";
import { bubblesOf, splitForPlatform, type TAiPlatform } from "./ai-prompt";
import * as ConversationRepository from "./conversation.repository";
import type { TConversationForSending } from "./conversation.service";
import * as Email from "./email.service";
import * as MarketplaceService from "./marketplace.service";
import * as Outbound from "./outbound";
import * as Realtime from "./realtime";
import { isSample } from "./sample-id";
import { QUOTE_PREVIEW, textOf } from "./text-of";

/** Text that goes out without anyone typing it: the AI's, or an automation's. */

/** Shopee forbids chatbot replies, so only these get any. */
export const isAiPlatform = (platform: string): platform is TAiPlatform =>
  platform === "WHATSAPP" ||
  platform === "INSTAGRAM" ||
  platform === "TIKTOK" ||
  platform === "TIKTOK_SHOP" ||
  platform === "EMAIL" ||
  platform === "DISCORD" ||
  platform === "FACEBOOK" ||
  platform === "THREADS";

type TStored = Awaited<ReturnType<typeof ConversationRepository.updateMessage>>;

/** The message it answers, for its first part to point at. */
export type TQuoted = {
  id: string;
  externalMessageId: string | null;
  sender: CrmSender;
  authorName: string | null;
  content: string;
  transcript?: string | null;
  native?: unknown;
};

/** One message: some text, a file, or in an email both. */
type TPart = { text: string; file?: TCrmKnowledgeFile };

/** How a reply is written by someone who is there, rather than thrown over. */
type TPace = {
  /** Its parts go out as messages of their own, rather than as one. */
  isSplit: boolean;
  /** Something of ours went out just now: the first part waits as well. */
  isFollowing?: boolean;
  /** Asked before each part that waited: whether it is still ours to answer. */
  goesOn: () => Promise<boolean>;
};

/** The time it takes to type a line, held short. Tests set `scale` to 0. */
export const typingTime = { scale: 1 };
const typingMs = ({ text, file }: TPart) =>
  typingTime.scale * (file ? 1_200 : Math.min(3_500, 700 + text.length * 25));

function partsOf(
  text: string,
  files: TCrmKnowledgeFile[],
  platform: TAiPlatform,
  isSplit: boolean
): TPart[] {
  const parts: TPart[] = (isSplit ? bubblesOf : splitForPlatform)(
    text,
    platform
  ).map((part) => ({ text: part }));
  if (platform !== "EMAIL") {
    return [...parts, ...files.map((file) => ({ text: "", file }))];
  }
  // It is attached to what is written.
  const last = parts.pop() ?? { text: "" };
  return [...parts, { ...last, file: files[0] }];
}

/**
 * Sends it to the platform, one stored message per part. Resolves to why a part
 * did not go out, or null.
 */
export async function send(
  conversation: TConversationForSending,
  text: string,
  {
    sender,
    sources = [],
    files = [],
    quoted,
    pace,
    stored,
    isAutomatic = sender === "AGENT",
  }: {
    sender: Exclude<CrmSender, "USER">;
    sources?: TCrmMessageSource[];
    /** They go out after the text. */
    files?: TCrmKnowledgeFile[];
    quoted?: TQuoted;
    /** One by one, with "typing…" in between. */
    pace?: TPace;
    /** Each message as it came to be, sent or not. */
    stored?: TStored[];
    /** Nobody thought about it: an automation, or what is always said then. */
    isAutomatic?: boolean;
  }
): Promise<string | null> {
  const { platform } = conversation;
  if (!isAiPlatform(platform)) return "Replies are not possible here";
  const parts = partsOf(text, files, platform, Boolean(pace?.isSplit));
  // One answer, however many messages: its sources close the last one with text.
  const closing = parts.findLastIndex((part) => part.text);
  const answers =
    pace && (parts.length > 1 || pace.isFollowing)
      ? await ConversationRepository.latestInboundExternalId(conversation.id)
      : null;
  for (const [i, part] of parts.entries()) {
    if (pace && (i > 0 || pace.isFollowing)) {
      if (!isSample(conversation.id)) Outbound.typing(conversation, answers);
      await Bun.sleep(typingMs(part));
      // Someone took over in the middle of it: the rest is theirs to say.
      if (!(await pace.goesOn())) return null;
    }
    const { file } = part;
    const quote = i === 0 ? quoted : undefined;
    const now = new Date();
    const email =
      // To the customer alone: nobody looked at whom they would like to have it too.
      platform === "EMAIL"
        ? await Email.envelope(conversation, { cc: [] })
        : null;
    const message = await ConversationRepository.createMessage({
      conversationId: conversation.id,
      sender,
      isAutomatic,
      content: part.text,
      ...(file
        ? {
            mediaUrl: file.url,
            mediaType: CRM_UPLOAD_MEDIA[file.mimeType].type,
            mediaFilename: file.filename,
            mediaMimeType: file.mimeType,
          }
        : {}),
      ...(email ? { email } : {}),
      ...(quote
        ? {
            quotedMessageId: quote.id,
            quotedContent: textOf(quote).slice(0, QUOTE_PREVIEW),
            quotedSender: quote.sender,
            quotedAuthor: quote.authorName,
          }
        : {}),
      ...(sources.length > 0 && i === closing ? { aiSources: sources } : {}),
      deliveryStatus: "PENDING",
      createdAt: now,
    });
    const tell = (row: TStored) => {
      stored?.push(row);
      Realtime.publish(platform, "message_sent", {
        conversationId: conversation.id,
        message: row,
      });
    };
    try {
      const externalMessageId =
        email && !isSample(conversation.id)
          ? await Email.deliver(
              conversation,
              email,
              part.text,
              file
                ? {
                    mediaUrl: file.url,
                    mediaFilename: file.filename,
                    mediaMimeType: file.mimeType,
                  }
                : {},
              true
            )
          : await deliver(
              conversation,
              platform,
              part,
              quote?.externalMessageId
            );
      tell(
        await ConversationRepository.updateMessage(message.id, {
          externalMessageId,
          deliveryStatus: "SENT",
        })
      );
    } catch (error) {
      const reason =
        platform === "TIKTOK_SHOP" || platform === "TIKTOK"
          ? MarketplaceService.sendFailure(error)
          : Outbound.failure(error);
      log.error("A reply was not delivered", {
        conversationId: conversation.id,
        platform,
        ...Outbound.failureFields(error),
      });
      tell(
        await ConversationRepository.updateMessage(message.id, {
          deliveryStatus: "FAILED",
          deliveryError: reason.slice(0, 500),
        })
      );
      return reason;
    }
    await ConversationRepository.update(conversation.id, {
      lastMessageAt: now,
      // Answered: the team has nothing waiting here, unless it is handed over.
      // After an automation there still is: it did not read what they wrote. In a
      // group it answered one of them, and the rest is as unread as it was.
      ...(sender === "AI" && !conversation.contact.isGroup
        ? { unreadCount: 0 }
        : {}),
    });
  }
  return null;
}

/** Sends one part on the thread's platform and returns its message id. */
function deliver(
  conversation: TConversationForSending,
  platform: TAiPlatform,
  { text, file }: TPart,
  quoted?: string | null
): Promise<string | null> {
  if (isSample(conversation.id)) return Promise.resolve(null);
  if (platform !== "TIKTOK_SHOP" && platform !== "TIKTOK") {
    return file
      ? Outbound.sendMedia(
          conversation,
          { ...file, type: CRM_UPLOAD_MEDIA[file.mimeType].type },
          text,
          quoted
        )
      : Outbound.sendText(conversation, text, quoted);
  }
  // Labelled as a bot reply on the marketplace.
  return MarketplaceService.send({
    platform,
    channelId: conversation.channelId,
    conversationExternalId: conversation.externalId,
    text,
    image: file,
    byAi: true,
  });
}

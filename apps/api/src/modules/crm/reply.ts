import type { TCrmMessageSource } from "@palaloe/contracts";
import type { CrmSender } from "$generated/prisma/client/client";
import { log } from "$pkg/logger";
import { splitForPlatform, type TAiPlatform } from "./ai-prompt";
import * as ConversationRepository from "./conversation.repository";
import type { TConversationForSending } from "./conversation.service";
import * as Email from "./email.service";
import * as MarketplaceService from "./marketplace.service";
import * as Outbound from "./outbound";
import * as Realtime from "./realtime";
import { isSample } from "./sample-id";

/** Text that goes out without anyone typing it: the AI's, or an automation's. */

/** Shopee forbids chatbot replies, so only these get any. */
export const isAiPlatform = (platform: string): platform is TAiPlatform =>
  platform === "WHATSAPP" ||
  platform === "INSTAGRAM" ||
  platform === "TIKTOK" ||
  platform === "TIKTOK_SHOP" ||
  platform === "EMAIL";

type TStored = Awaited<ReturnType<typeof ConversationRepository.updateMessage>>;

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
    stored,
  }: {
    sender: Exclude<CrmSender, "USER">;
    sources?: TCrmMessageSource[];
    /** Each message as it came to be, sent or not. */
    stored?: TStored[];
  }
): Promise<string | null> {
  const { platform } = conversation;
  if (!isAiPlatform(platform)) return "Replies are not possible here";
  const parts = splitForPlatform(text, platform);
  for (const [i, part] of parts.entries()) {
    const now = new Date();
    const email =
      platform === "EMAIL" ? await Email.envelope(conversation, {}) : null;
    const message = await ConversationRepository.createMessage({
      conversationId: conversation.id,
      sender,
      isAutomatic: sender === "AGENT",
      content: part,
      ...(email ? { email } : {}),
      // One answer, however many messages: its sources close the last one.
      ...(sources.length > 0 && i === parts.length - 1
        ? { aiSources: sources }
        : {}),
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
          ? await Email.deliver(conversation, email, part, {}, true)
          : await deliver(conversation, platform, part);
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
      // After an automation there still is: it did not read what they wrote.
      ...(sender === "AI" ? { unreadCount: 0 } : {}),
    });
  }
  return null;
}

/** Sends one part on the thread's platform and returns its message id. */
function deliver(
  conversation: TConversationForSending,
  platform: TAiPlatform,
  part: string
): Promise<string | null> {
  if (isSample(conversation.id)) return Promise.resolve(null);
  if (platform !== "TIKTOK_SHOP" && platform !== "TIKTOK") {
    return Outbound.sendText(conversation, part);
  }
  // Labelled as a bot reply on the marketplace.
  return MarketplaceService.send({
    platform,
    channelId: conversation.channelId,
    conversationExternalId: conversation.externalId,
    text: part,
    byAi: true,
  });
}

import {
  CRM_REPLY_WINDOW_MS,
  type TCrmChannel,
  formatWhatsappNumber,
  isViaPhone,
} from "@palaloe/contracts";
import Link from "next/link";
import { PLATFORM_META, type TPlatform } from "@/constants/platforms";
import { t, tx } from "@/i18n";
import type { TChat } from "@/services/inbox";
import type { TSnippetChannel } from "@/services/snippet/types";
import { UPLOAD_TYPES } from "@/services/upload";
import { displayBuyerHandle, displayIgHandle } from "./handles";
import { Disconnected } from "./disconnected";
import type { TMarkup } from "./message";

/** What a channel's chats can do. Everything else is the same everywhere. */
type TBehaviour = {
  markup: TMarkup;
  /** Bold, italic and so on are drawn by the app the customer uses. */
  formatting: boolean;
  quotes: boolean;
  reactions: boolean;
  snippets: TSnippetChannel;
  /** For the file input. */
  accept: string;
  /** Only for a day after the customer's last message. */
  replyWindow: boolean;
};

const MARKETPLACE: TBehaviour = {
  markup: "basic",
  formatting: false,
  quotes: false,
  reactions: false,
  snippets: "ALL",
  accept: "image/jpeg,image/png",
  replyWindow: false,
};

export const BEHAVIOUR: Record<TPlatform, TBehaviour> = {
  WHATSAPP: {
    markup: "whatsapp",
    formatting: true,
    quotes: true,
    reactions: true,
    snippets: "WHATSAPP",
    accept: UPLOAD_TYPES.join(","),
    replyWindow: true,
  },
  INSTAGRAM: {
    markup: "basic",
    formatting: false,
    quotes: true,
    reactions: true,
    snippets: "INSTAGRAM",
    accept: UPLOAD_TYPES.join(","),
    replyWindow: true,
  },
  FACEBOOK: {
    markup: "basic",
    formatting: false,
    quotes: true,
    reactions: true,
    snippets: "ALL",
    accept: UPLOAD_TYPES.join(","),
    replyWindow: true,
  },
  THREADS: {
    markup: "basic",
    formatting: false,
    quotes: true,
    reactions: false,
    snippets: "ALL",
    accept: UPLOAD_TYPES.filter((type) => /^(image|video)\//.test(type)).join(
      ",",
    ),
    replyWindow: false,
  },
  TIKTOK: MARKETPLACE,
  SHOPEE: MARKETPLACE,
  TIKTOK_SHOP: MARKETPLACE,
  DISCORD: {
    markup: "discord",
    formatting: true,
    quotes: true,
    reactions: true,
    snippets: "ALL",
    accept: UPLOAD_TYPES.join(","),
    replyWindow: false,
  },
  EMAIL: {
    markup: "basic",
    formatting: false,
    quotes: true,
    reactions: false,
    snippets: "ALL",
    accept: UPLOAD_TYPES.join(","),
    replyWindow: false,
  },
};

/** The customer's number or handle, when it is one a person can read. */
export function addressOf({ platform, contact }: TChat): string | undefined {
  if (contact?.isGroup)
    return platform === "DISCORD" ? t("Channel") : t("Group");
  if (platform === "WHATSAPP")
    return contact?.noWhatsapp
      ? formatWhatsappNumber(contact.noWhatsapp)
      : undefined;
  if (platform === "EMAIL") return contact?.email ?? undefined;
  if (platform === "TIKTOK")
    return contact?.tiktokUsername ? `@${contact.tiktokUsername}` : undefined;
  if (platform === "DISCORD")
    return contact?.discordUsername ? `@${contact.discordUsername}` : undefined;
  if (platform === "THREADS")
    return contact?.threadsUsername ? `@${contact.threadsUsername}` : undefined;
  if (platform === "FACEBOOK") return undefined;
  if (platform === "INSTAGRAM") {
    const handle = displayIgHandle(contact?.instagramUsername);
    return handle ? `@${handle}` : undefined;
  }
  return displayBuyerHandle(contact?.marketplaceUsername);
}

/** Why a reply cannot be sent, or null. The API refuses the same cases. */
export function replyLock(
  chat: TChat,
  /** The account it goes out from; undefined while that is not known yet. */
  account?: TCrmChannel,
  now = Date.now(),
): React.ReactNode {
  const { platform, lastInboundAt } = chat;
  if (account && !account.canSend && platform !== "SHOPEE")
    return <Disconnected account={account} />;
  if (platform === "SHOPEE")
    return t(
      "Shopee hasn't opened its reply API yet. Answer this buyer in Seller Centre.",
    );
  // Written to because of a comment: one message, until they answer.
  if (platform === "TIKTOK" && !lastInboundAt)
    return t("TikTok opens replies once they write back.");
  if (!BEHAVIOUR[platform].replyWindow) return null;
  if (chat.channel && isViaPhone(chat.channel)) return null;
  if (lastInboundAt && now - Date.parse(lastInboundAt) < CRM_REPLY_WINDOW_MS)
    return null;

  const reason = lastInboundAt
    ? t("Replies close 24 hours after their last message.")
    : t("This customer hasn't written to you yet.");
  return platform === "WHATSAPP" ? (
    <>
      {tx("{reason} Reach them with a <link>template campaign</link>.", {
        reason,
        link: (text) => (
          <Link
            href="/whatsapp/campaigns"
            className="text-foreground font-medium underline-offset-4 hover:underline"
          >
            {text}
          </Link>
        ),
      })}
    </>
  ) : (
    t("{reason} {channel} opens replies once they write.", {
      reason,
      channel: PLATFORM_META[platform].label,
    })
  );
}

/** Why the AI cannot answer here by itself, or undefined. */
export function aiOff(chat: TChat): string | undefined {
  if (chat.platform === "SHOPEE") return t("Shopee doesn't allow AI replies");
  if (!chat.channel?.chatbotEnabled)
    return t(
      "AI replies are off for this account. Turn them on under AI, Chats.",
    );
  if (chat.contact?.isGroup && !chat.channel.answersGroups)
    return t("The AI doesn't answer in groups. Turn it on under AI, Chats.");
  return undefined;
}

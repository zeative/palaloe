import { type TConnection, isViaPhone } from "@palaloe/contracts";
import { inWords, t } from "@/i18n";
import type { TChannel } from "@/stores/channel";

/** Everything Palaloe shows per platform, in one place. */
export type TPlatform =
  | "WHATSAPP"
  | "INSTAGRAM"
  | "FACEBOOK"
  | "THREADS"
  | "TIKTOK"
  | "SHOPEE"
  | "TIKTOK_SHOP"
  | "DISCORD"
  | "EMAIL";

export const PLATFORM_META: Record<
  TPlatform,
  { label: string; logo: string; channel: TChannel }
> = {
  WHATSAPP: {
    label: "WhatsApp",
    logo: "logos:whatsapp-icon",
    channel: "whatsapp",
  },
  INSTAGRAM: {
    label: "Instagram",
    logo: "brand:instagram",
    channel: "instagram",
  },
  FACEBOOK: { label: "Facebook", logo: "logos:facebook", channel: "facebook" },
  THREADS: { label: "Threads", logo: "brand:threads", channel: "threads" },
  TIKTOK: { label: "TikTok", logo: "brand:tiktok", channel: "tiktok" },
  SHOPEE: { label: "Shopee", logo: "brand:shopee", channel: "shopee" },
  TIKTOK_SHOP: {
    label: "TikTok Shop",
    logo: "brand:tiktok-shop",
    channel: "tiktok-shop",
  },
  DISCORD: {
    label: "Discord",
    logo: "logos:discord-icon",
    channel: "discord",
  },
  EMAIL: { label: "Email", logo: "solar:letter-bold", channel: "email" },
};

/** What is connected to get one. "email" is the server the app writes from. */
export const CHANNEL_SERVICE: Record<TChannel, TConnection> = {
  whatsapp: "whatsapp",
  instagram: "instagram",
  facebook: "facebook",
  threads: "threads",
  tiktok: "tiktok",
  shopee: "shopee",
  "tiktok-shop": "tiktok-shop",
  discord: "discord",
  email: "mailbox",
};

/** Where an account is connected by signing in there. */
export const MARKETPLACE_PLATFORMS = [
  "SHOPEE",
  "TIKTOK_SHOP",
  "TIKTOK",
] as const;
export type TMarketplacePlatform = (typeof MARKETPLACE_PLATFORMS)[number];

export const isMarketplacePlatform = (
  platform: string | null | undefined,
): platform is TMarketplacePlatform =>
  (MARKETPLACE_PLATFORMS as readonly unknown[]).includes(platform);

export const CHANNEL_PLATFORM: Record<TChannel, TPlatform> = {
  whatsapp: "WHATSAPP",
  instagram: "INSTAGRAM",
  facebook: "FACEBOOK",
  threads: "THREADS",
  tiktok: "TIKTOK",
  shopee: "SHOPEE",
  "tiktok-shop": "TIKTOK_SHOP",
  discord: "DISCORD",
  email: "EMAIL",
};

/** Channels whose inbox is the marketplace one (no campaigns, templates or 24-hour window). */
export const isMarketplaceChannel = (channel: TChannel) =>
  channel === "shopee" || channel === "tiktok-shop";

/** "Shopee shop", "TikTok Shop", "TikTok account". */
export const shopName = (label: string) =>
  label.endsWith(" Shop")
    ? label
    : label === "TikTok"
      ? t("{name} account", { name: label })
      : t("{name} shop", { name: label });

/**
 * The logo of one account. A WhatsApp number that goes through Meta has Meta's mark
 * on it; one linked by its QR code, which can do less, has not.
 */
export function logoOf(account: {
  type: string;
  externalChannelId?: string;
}): string {
  if (account.type === "WHATSAPP" && account.externalChannelId) {
    return isViaPhone({ externalChannelId: account.externalChannelId })
      ? PLATFORM_META.WHATSAPP.logo
      : "brand:whatsapp-meta";
  }
  return PLATFORM_META[account.type as TPlatform].logo;
}

/** Announced, and not there yet. The landing page and the README list the same. */
export const COMING_CHANNELS = inWords(
  (): {
    name: string;
    logo: string;
    /** Its own; the others are drawn in the colour of the text. */
    colour?: string;
  }[] => [
    { name: "Tokopedia", logo: "brand:tokopedia", colour: "#03ac0e" },
    { name: "Lazada", logo: "brand:lazada", colour: "#f0306c" },
    { name: "Blibli", logo: "simple-icons:blibli", colour: "#0095da" },
    { name: "Telegram", logo: "simple-icons:telegram", colour: "#26a5e4" },
    { name: "LINE", logo: "simple-icons:line", colour: "#06c755" },
    { name: "WeChat", logo: "simple-icons:wechat", colour: "#07c160" },
    { name: "Zalo", logo: "simple-icons:zalo", colour: "#0068ff" },
    { name: "KakaoTalk", logo: "simple-icons:kakaotalk", colour: "#f2c200" },
    { name: "Viber", logo: "simple-icons:viber", colour: "#7360f2" },
    { name: "X", logo: "simple-icons:x" },
    { name: "Amazon", logo: "simple-icons:amazon", colour: "#ff9900" },
    { name: "eBay", logo: "simple-icons:ebay", colour: "#e53238" },
    { name: "Shopify", logo: "simple-icons:shopify", colour: "#7ab55c" },
    { name: t("Website chat"), logo: "solar:chat-round-dots-bold" },
  ],
);

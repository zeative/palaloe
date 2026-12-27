import { type TConnection, isViaPhone } from "@palaloe/contracts";
import type { TChannel } from "@/stores/channel";

/** Everything Palaloe shows per platform, in one place. */
export type TPlatform =
  "WHATSAPP" | "INSTAGRAM" | "TIKTOK" | "SHOPEE" | "TIKTOK_SHOP" | "EMAIL";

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
  TIKTOK: { label: "TikTok", logo: "brand:tiktok", channel: "tiktok" },
  SHOPEE: { label: "Shopee", logo: "brand:shopee", channel: "shopee" },
  TIKTOK_SHOP: {
    label: "TikTok Shop",
    logo: "brand:tiktok-shop",
    channel: "tiktok-shop",
  },
  EMAIL: { label: "Email", logo: "solar:letter-bold", channel: "email" },
};

/** What is connected to get one. "email" is the server the app writes from. */
export const CHANNEL_SERVICE: Record<TChannel, TConnection> = {
  whatsapp: "whatsapp",
  instagram: "instagram",
  tiktok: "tiktok",
  shopee: "shopee",
  "tiktok-shop": "tiktok-shop",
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
  tiktok: "TIKTOK",
  shopee: "SHOPEE",
  "tiktok-shop": "TIKTOK_SHOP",
  email: "EMAIL",
};

/** Channels whose inbox is the marketplace one (no campaigns, templates or 24-hour window). */
export const isMarketplaceChannel = (channel: TChannel) =>
  channel === "shopee" || channel === "tiktok-shop";

/** "Shopee shop", "TikTok Shop", "TikTok account". */
export const shopName = (label: string) =>
  label.endsWith(" Shop")
    ? label
    : `${label} ${label === "TikTok" ? "account" : "shop"}`;

/**
 * The logo of one account. WhatsApp has two: a number that goes through Meta,
 * and one linked by its QR code, which can do less.
 */
export function logoOf(account: {
  type: string;
  externalChannelId?: string;
}): string {
  if (account.type === "WHATSAPP" && account.externalChannelId) {
    return isViaPhone({ externalChannelId: account.externalChannelId })
      ? "brand:whatsapp-qr"
      : "brand:whatsapp-meta";
  }
  return PLATFORM_META[account.type as TPlatform].logo;
}

/** Announced, and not there yet. The landing page and the README list the same. */
export const COMING_CHANNELS: { name: string; logo: string }[] = [
  { name: "Tokopedia", logo: "brand:tokopedia" },
  { name: "Lazada", logo: "brand:lazada" },
  { name: "Blibli", logo: "simple-icons:blibli" },
  { name: "Telegram", logo: "simple-icons:telegram" },
  { name: "Messenger", logo: "simple-icons:messenger" },
  { name: "LINE", logo: "simple-icons:line" },
  { name: "WeChat", logo: "simple-icons:wechat" },
  { name: "Zalo", logo: "simple-icons:zalo" },
  { name: "KakaoTalk", logo: "simple-icons:kakaotalk" },
  { name: "Viber", logo: "simple-icons:viber" },
  { name: "Discord", logo: "simple-icons:discord" },
  { name: "X", logo: "simple-icons:x" },
  { name: "Amazon", logo: "simple-icons:amazon" },
  { name: "eBay", logo: "simple-icons:ebay" },
  { name: "Shopify", logo: "simple-icons:shopify" },
  { name: "Website chat", logo: "solar:chat-round-dots-bold" },
];

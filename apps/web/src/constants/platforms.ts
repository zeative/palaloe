import type { TChannel } from "@/stores/channel";

/**
 * Everything Palaloe shows per platform, in one place. TikTok Shop is called
 * "Tokopedia & Shop" on screen: that is the name Indonesian sellers know it by.
 */
export type TPlatform = "WHATSAPP" | "INSTAGRAM" | "SHOPEE" | "TIKTOK_SHOP";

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
  SHOPEE: { label: "Shopee", logo: "brand:shopee", channel: "shopee" },
  TIKTOK_SHOP: {
    label: "Tokopedia & Shop",
    logo: "brand:tokopedia-shop",
    channel: "tiktok-shop",
  },
};

export const MARKETPLACE_PLATFORMS = ["SHOPEE", "TIKTOK_SHOP"] as const;
export type TMarketplacePlatform = (typeof MARKETPLACE_PLATFORMS)[number];

export const isMarketplacePlatform = (
  platform: string | null | undefined,
): platform is TMarketplacePlatform =>
  platform === "SHOPEE" || platform === "TIKTOK_SHOP";

export const CHANNEL_PLATFORM: Record<TChannel, TPlatform> = {
  whatsapp: "WHATSAPP",
  instagram: "INSTAGRAM",
  shopee: "SHOPEE",
  "tiktok-shop": "TIKTOK_SHOP",
};

/** Channels whose inbox is the marketplace one (no campaigns, templates or 24-hour window). */
export const isMarketplaceChannel = (channel: TChannel) =>
  channel === "shopee" || channel === "tiktok-shop";

/** "Shopee shop", but "Tokopedia & Shop" rather than "Tokopedia & Shop shop". */
export const shopName = (label: string) =>
  label.endsWith(" Shop") ? label : `${label} shop`;

"use client";

import { formatWhatsappNumber } from "@palaloe/contracts";
import {
  type TMarketplacePlatform,
  type TPlatform,
  isMarketplacePlatform,
} from "@/constants/platforms";
import type { TStatusShape, TStatusTone } from "@/components/status";
import { said, t } from "@/i18n";
import { getError } from "@/utils/api";
import { formatDate } from "@/utils/format";

export type Platform = TPlatform;

export type MarketplaceShop = {
  platform: TMarketplacePlatform;
  shopId: string;
  region: string | null;
  status: "ACTIVE" | "REAUTH_REQUIRED" | "DISCONNECTED";
  authorizationExpiresAt: string | null;
  accessTokenExpiresAt: string;
  lastError: string | null;
  lastRefreshedAt: string | null;
  lastSyncedAt: string | null;
};

export type Account = {
  id: string;
  name: string;
  type: Platform;
  externalChannelId: string;
  phone?: string | null;
  instagramUsername?: string | null;
  connected: boolean;
  token?: { expiresAt: string | null; problem: string | null } | null;
  sample: boolean;
  lastUpdated?: string | null;
  marketplace?: MarketplaceShop | null;
  createdAt?: string;
  updatedAt?: string;
};

export const isMarketplaceAccount = (a: Pick<Account, "type">) =>
  isMarketplacePlatform(a.type);

export type AccountsResponse = { content?: { entries?: Account[] } };

// Same params as the AI configuration page, so both screens share one cached list.
export const ACCOUNTS_PARAMS = { rows: 100 };

export const handleOf = (
  a: Pick<
    Account,
    "type" | "phone" | "instagramUsername" | "marketplace" | "externalChannelId"
  >,
) => {
  if (a.type === "WHATSAPP")
    return a.phone ? formatWhatsappNumber(a.phone) : null;
  if (a.type === "INSTAGRAM")
    return a.instagramUsername ? `@${a.instagramUsername}` : null;
  if (a.type === "EMAIL") return a.externalChannelId;
  // Its name is its handle.
  if (["TIKTOK", "DISCORD", "FACEBOOK", "THREADS"].includes(a.type))
    return null;
  if (!a.marketplace) return null;
  return t("Shop {id}", { id: a.marketplace.shopId });
};

const DAY = 24 * 60 * 60 * 1000;

export type Health = {
  /** The worst first, which is also the order they are listed in. */
  rank: 0 | 1 | 2 | 3;
  shape: TStatusShape;
  tone?: TStatusTone;
  label: string;
  /** On hover, for whoever has to fix it. */
  detail?: string;
};

/**
 * A marketplace shop is healthy while its seller authorization lasts and the API can still
 * refresh its tokens. Authorization ends on a fixed date (the seller picks up to a year on
 * Shopee); the shop has to be reconnected before then.
 */
function marketplaceHealth(
  shop: MarketplaceShop | null | undefined,
  now: number,
): Health {
  if (!shop || shop.status === "DISCONNECTED")
    return { rank: 2, shape: "off", label: t("Disconnected") };
  if (shop.status === "REAUTH_REQUIRED")
    return {
      rank: 0,
      shape: "failed",
      label: t("Needs reconnecting"),
      detail: shop.lastError ? said(shop.lastError) : undefined,
    };
  const ends = shop.authorizationExpiresAt;
  if (ends) {
    const left = new Date(ends).getTime() - now;
    if (left <= 0)
      return { rank: 0, shape: "failed", label: t("Needs reconnecting") };
    if (left <= 14 * DAY)
      return {
        rank: 1,
        shape: "waiting",
        tone: "warning",
        label: t("Ends {day}", { day: formatDate(ends) }),
        detail: t("The seller's approval runs out. Reconnect before then."),
      };
  }
  if (shop.lastError)
    return {
      rank: 1,
      shape: "waiting",
      tone: "warning",
      label: t("Trying again"),
      detail: said(shop.lastError),
    };
  return { rank: 3, shape: "done", label: t("Connected") };
}

/** A WhatsApp or Instagram account is as healthy as the token behind it. */
export function healthOf(account: Account, now: number): Health {
  if (isMarketplaceAccount(account))
    return marketplaceHealth(account.marketplace, now);
  if (!account.connected)
    return { rank: 2, shape: "off", label: t("Disconnected") };
  const { expiresAt, problem } = account.token ?? {};
  const left = expiresAt ? new Date(expiresAt).getTime() - now : Infinity;
  if (left <= 0) return { rank: 0, shape: "failed", label: t("Token ended") };
  if (problem)
    return {
      rank: 1,
      shape: "waiting",
      tone: "warning",
      label: t("Needs a look"),
      detail: said(problem),
    };
  if (left <= 14 * DAY)
    return {
      rank: 1,
      shape: "waiting",
      tone: "warning",
      label: t("Ends {day}", { day: formatDate(expiresAt as string) }),
      detail: t("The token runs out then. Paste a new one before."),
    };
  return { rank: 3, shape: "done", label: t("Connected") };
}

export const errorText = (error: unknown) => getError(error).message;

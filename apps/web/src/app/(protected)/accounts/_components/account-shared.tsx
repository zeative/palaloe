"use client";

import { useEffect, useState } from "react";
import { Icon } from "@iconify/react";
import { getError } from "@/utils/api";
import { cn } from "@/utils/classname";

export type Platform = "WHATSAPP" | "INSTAGRAM" | "SHOPEE" | "TIKTOK_SHOP";

export type MarketplaceShop = {
  platform: "SHOPEE" | "TIKTOK_SHOP";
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
  phone?: string | null;
  instagramUsername?: string | null;
  connected: boolean;
  lastUpdated?: string | null;
  marketplace?: MarketplaceShop | null;
  createdAt?: string;
  updatedAt?: string;
};

export const isMarketplaceAccount = (a: Pick<Account, "type">) =>
  a.type === "SHOPEE" || a.type === "TIKTOK_SHOP";

export type AccountsResponse = { content?: { entries?: Account[] } };

// Same params as the AI configuration page, so both screens share one cached list.
export const ACCOUNTS_PARAMS = { rows: 100 };

export const PLATFORM: Record<
  Platform,
  { label: string; logo: string; noun: string; via: string }
> = {
  WHATSAPP: {
    label: "WhatsApp",
    logo: "logos:whatsapp-icon",
    noun: "number",
    via: "Meta Business",
  },
  INSTAGRAM: {
    label: "Instagram",
    logo: "brand:instagram",
    noun: "account",
    via: "Instagram Login",
  },
  SHOPEE: {
    label: "Shopee",
    logo: "brand:shopee",
    noun: "shop",
    via: "Shopee Open Platform",
  },
  TIKTOK_SHOP: {
    label: "Tokopedia & Shop",
    logo: "brand:tokopedia-shop",
    noun: "shop",
    via: "Partner Center",
  },
};

export const handleOf = (
  a: Pick<Account, "type" | "phone" | "instagramUsername" | "marketplace">,
) => {
  if (a.type === "WHATSAPP") return a.phone || null;
  if (a.type === "INSTAGRAM")
    return a.instagramUsername ? `@${a.instagramUsername}` : null;
  if (!a.marketplace) return null;
  return `Shop ID ${a.marketplace.shopId}${a.marketplace.region ? ` · ${a.marketplace.region}` : ""}`;
};

const DAY = 24 * 60 * 60 * 1000;

export type HealthTone = "ok" | "attention" | "failed" | "neutral";

export type Health = {
  tone: HealthTone;
  label: string;
  icon: string;
  detail: string;
};

export const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  });

export const formatDateTime = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Jakarta",
  });

export function relativeTime(iso: string, now: number) {
  const diff = now - new Date(iso).getTime();
  if (diff < 60_000) return "just now";
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} ${days === 1 ? "day" : "days"} ago`;
  return formatDate(iso);
}

/**
 * A marketplace shop is healthy while its seller authorization lasts and the API can still
 * refresh its tokens. Authorization ends on a fixed date (the seller picks up to a year on
 * Shopee); the shop has to be reconnected before then.
 */
function marketplaceHealth(
  shop: MarketplaceShop | null | undefined,
  now: number,
): Health {
  if (!shop || shop.status === "DISCONNECTED") {
    return {
      tone: "neutral",
      label: "Disconnected",
      icon: "lucide:unplug",
      detail:
        "Not receiving buyer chats. Its past conversations stay in the inbox.",
    };
  }
  if (shop.status === "REAUTH_REQUIRED") {
    return {
      tone: "failed",
      label: "Reconnect needed",
      icon: "lucide:x-circle",
      detail: shop.lastError
        ? `The marketplace refused the shop's tokens: ${shop.lastError}. Reconnect to receive and send chats again.`
        : "The shop's authorization ended or was revoked. Reconnect to receive and send chats again.",
    };
  }
  const ends = shop.authorizationExpiresAt;
  if (ends) {
    const left = new Date(ends).getTime() - now;
    const days = Math.ceil(left / DAY);
    if (left <= 0) {
      return {
        tone: "failed",
        label: "Authorization ended",
        icon: "lucide:x-circle",
        detail: `The seller's authorization ended on ${formatDate(ends)}. Reconnect to keep receiving chats.`,
      };
    }
    if (days <= 14) {
      return {
        tone: "attention",
        label: "Ends soon",
        icon: "lucide:alert-triangle",
        detail: `The seller's authorization ends in ${days} ${days === 1 ? "day" : "days"} (${formatDate(ends)}). Reconnect before then.`,
      };
    }
  }
  if (shop.lastError) {
    return {
      tone: "attention",
      label: "Check connection",
      icon: "lucide:alert-triangle",
      detail: `Last attempt failed: ${shop.lastError}. Palaloe retries on its own.`,
    };
  }
  return {
    tone: "ok",
    label: "Connected",
    icon: "lucide:check-circle-2",
    detail: ends
      ? `Authorized until ${formatDate(ends)}. Tokens renew automatically.`
      : "Tokens renew automatically.",
  };
}

export function healthOf(account: Account, now: number): Health {
  if (isMarketplaceAccount(account))
    return marketplaceHealth(account.marketplace, now);
  return account.connected
    ? {
        tone: "ok",
        label: "Connected",
        icon: "lucide:check-circle-2",
        detail: "Uses the access token set on the server.",
      }
    : {
        tone: "neutral",
        label: "Not connected",
        icon: "lucide:unplug",
        detail:
          "The server no longer has this account's credentials. Its past chats stay in the inbox.",
      };
}

const TONE: Record<HealthTone, string> = {
  ok: "bg-success/10 text-success",
  attention: "bg-warning/10 text-warning",
  failed: "bg-destructive/10 text-destructive",
  neutral: "bg-muted text-muted-foreground",
};

export function HealthBadge({
  health,
  className,
}: {
  health: Health;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium",
        TONE[health.tone],
        className,
      )}
    >
      <Icon icon={health.icon} className="size-3" aria-hidden />
      {health.label}
    </span>
  );
}

/** Current time that re-renders every `intervalMs`, for relative dates and expiry checks. */
export function useNow(intervalMs = 60_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}

export const errorText = (error: unknown) => getError(error).message;

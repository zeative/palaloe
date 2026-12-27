import { createHmac, timingSafeEqual } from "node:crypto";
import { isOn, keysOf, type TConnectionKeys } from "$pkg/connections";

/**
 * Shopee Open Platform v2, the parts Palaloe's buyer chat needs: shop
 * authorization, tokens, shop info and push (webhook) verification.
 *
 * Only endpoints read in Shopee's public reference are here. The SellerChat
 * reference (send_message, get_conversation_list, upload_image, …) is visible
 * only to an account with Chat API approved, so those calls are not written
 * yet: `sendText` throws `ShopeeChatApiPendingError` until someone with that
 * access reads the reference and fills it in. Inbound chat needs none of it:
 * Shopee pushes every buyer message (webchat push, code 10).
 *
 * Exception to the "no secrets in a URL" rule, forced by Shopee: shop-level
 * calls carry `access_token` and `sign` in the query string. These URLs are
 * built here and never logged; errors carry only Shopee's error code and
 * message.
 *
 * Sources: open.shopee.com developer-guide 16, 18, 20; API reference for
 * v2.public.get_access_token, v2.public.refresh_access_token,
 * v2.shop.get_shop_info, v2.push.get_lost_push_message,
 * v2.push.confirm_consumed_lost_push_message; push-mechanism 10, 12, 15, 16.
 */

const HOSTS = {
  live: {
    api: "https://partner.shopeemobile.com",
    auth: "https://open.shopee.com/auth",
  },
  sandbox: {
    api: "https://openplatform.sandbox.test-stable.shopee.sg",
    auth: "https://open.sandbox.test-stable.shopee.com/auth",
  },
} as const;

const REQUEST_TIMEOUT_MS = 15_000;

/** Push codes (v2.push.set_app_push_config). */
export const SHOPEE_PUSH = {
  SHOP_AUTHORIZED: 1,
  SHOP_DEAUTHORIZED: 2,
  WEBCHAT: 10,
  AUTHORIZATION_EXPIRING: 12,
} as const;

export class ShopeeApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    /** Shopee's `error` field, e.g. "error_auth", "invalid_code". */
    readonly code?: string
  ) {
    super(message);
    this.name = "ShopeeApiError";
  }
}

/** Sending needs the SellerChat reference, which is not public. */
export class ShopeeChatApiPendingError extends Error {
  constructor() {
    super(
      "Replying to Shopee chats is not available yet: Shopee's chat API reference opens only to an app with Chat API approved"
    );
    this.name = "ShopeeChatApiPendingError";
  }
}

/** Whether Shopee shops can be connected and their chats received. */
export const isShopeeConfigured = () => isOn("shopee");

type TKeys = TConnectionKeys["shopee"];

function credentials(keys: TKeys | null = keysOf("shopee")) {
  if (!keys) throw new Error("Shopee is not connected");
  return {
    partnerId: keys.partnerId,
    partnerKey: keys.partnerKey,
    hosts: HOSTS[keys.environment],
  };
}

const nowSeconds = () => Math.floor(Date.now() / 1000);

function hmacHex(key: string, message: string) {
  return createHmac("sha256", key).update(message, "utf8").digest("hex");
}

/**
 * The request signature: HMAC-SHA256 (partner key), lowercase hex, over
 * partner_id + path + timestamp, plus access_token + shop_id for shop APIs.
 */
export function signRequest(input: {
  partnerId: string;
  partnerKey: string;
  path: string;
  timestamp: number;
  accessToken?: string;
  shopId?: string;
}) {
  const base = `${input.partnerId}${input.path}${input.timestamp}${input.accessToken ?? ""}${input.shopId ?? ""}`;
  return hmacHex(input.partnerKey, base);
}

type TShop = { accessToken: string; shopId: string };

function signedUrl(path: string, shop?: TShop, keys?: TKeys) {
  const { partnerId, partnerKey, hosts } = credentials(keys);
  const timestamp = nowSeconds();
  const query = new URLSearchParams({
    partner_id: partnerId,
    timestamp: String(timestamp),
    sign: signRequest({
      partnerId,
      partnerKey,
      path,
      timestamp,
      accessToken: shop?.accessToken,
      shopId: shop?.shopId,
    }),
  });
  if (shop) {
    query.set("access_token", shop.accessToken);
    query.set("shop_id", shop.shopId);
  }
  return `${hosts.api}${path}?${query.toString()}`;
}

async function request(
  path: string,
  init: { method: "GET" | "POST"; body?: unknown; shop?: TShop; keys?: TKeys }
): Promise<Record<string, unknown>> {
  const res = await fetch(signedUrl(path, init.shop, init.keys), {
    method: init.method,
    headers: init.body ? { "Content-Type": "application/json" } : undefined,
    body: init.body ? JSON.stringify(init.body) : undefined,
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  const json = (await res.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;
  // Shopee answers errors with `error` set, sometimes on HTTP 200.
  const error = typeof json?.error === "string" ? json.error : "";
  if (!res.ok || error) {
    const message =
      (typeof json?.message === "string" && json.message) ||
      error ||
      `Shopee answered HTTP ${res.status}`;
    throw new ShopeeApiError(message, res.status, error || undefined);
  }
  return json ?? {};
}

/**
 * Where to send the seller to connect a shop. Shopee returns to
 * `redirectUri` with `code`, `shop_id` and `state`.
 */
export function authorizationUrl(redirectUri: string, state: string) {
  const { partnerId, hosts } = credentials();
  const query = new URLSearchParams({
    partner_id: partnerId,
    auth_type: "seller",
    redirect_uri: redirectUri,
    response_type: "code",
    state,
  });
  return `${hosts.auth}?${query.toString()}`;
}

export type TShopeeTokens = {
  accessToken: string;
  refreshToken: string;
  accessTokenExpiresAt: Date;
  /** Refresh tokens last 30 days and are single use. */
  refreshTokenExpiresAt: Date;
};

const REFRESH_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * `expire_in` is documented as seconds (14400), but one reference sample
 * shows an absolute timestamp; a value that large is read as one.
 */
function expiryOf(expireIn: unknown, requestedAt: number): Date {
  const value = Number(expireIn);
  if (!Number.isFinite(value) || value <= 0) {
    return new Date(requestedAt + 4 * 60 * 60 * 1000);
  }
  return value > 1_000_000_000
    ? new Date(value * 1000)
    : new Date(requestedAt + value * 1000);
}

function tokensOf(json: Record<string, unknown>, requestedAt: number) {
  const accessToken = json.access_token;
  const refreshToken = json.refresh_token;
  if (typeof accessToken !== "string" || typeof refreshToken !== "string") {
    throw new ShopeeApiError("Shopee returned no tokens", 200);
  }
  return {
    accessToken,
    refreshToken,
    accessTokenExpiresAt: expiryOf(json.expire_in, requestedAt),
    refreshTokenExpiresAt: new Date(requestedAt + REFRESH_TOKEN_TTL_MS),
  } satisfies TShopeeTokens;
}

/** Exchanges the one-time `code` (10 minutes) for the shop's tokens. */
export async function getAccessToken(
  code: string,
  shopId: string
): Promise<TShopeeTokens> {
  const { partnerId } = credentials();
  const requestedAt = Date.now();
  const json = await request("/api/v2/auth/token/get", {
    method: "POST",
    body: { code, partner_id: Number(partnerId), shop_id: Number(shopId) },
  });
  return tokensOf(json, requestedAt);
}

/** Uses the single-use refresh token; the new one replaces it. */
export async function refreshAccessToken(
  refreshToken: string,
  shopId: string
): Promise<TShopeeTokens> {
  const { partnerId } = credentials();
  const requestedAt = Date.now();
  const json = await request("/api/v2/auth/access_token/get", {
    method: "POST",
    body: {
      refresh_token: refreshToken,
      partner_id: Number(partnerId),
      shop_id: Number(shopId),
    },
  });
  return tokensOf(json, requestedAt);
}

export type TShopeeShopInfo = {
  name: string | null;
  region: string | null;
  /** BANNED, FROZEN or NORMAL. */
  status: string | null;
  /** When the seller's authorization of this app ends (max 365 days). */
  authorizationExpiresAt: Date | null;
};

export async function getShopInfo(shop: TShop): Promise<TShopeeShopInfo> {
  const json = await request("/api/v2/shop/get_shop_info", {
    method: "GET",
    shop,
  });
  const expire = Number(json.expire_time);
  return {
    name: typeof json.shop_name === "string" ? json.shop_name : null,
    region: typeof json.region === "string" ? json.region : null,
    status: typeof json.status === "string" ? json.status : null,
    authorizationExpiresAt:
      Number.isFinite(expire) && expire > 0 ? new Date(expire * 1000) : null,
  };
}

export type TShopeeLostPush = {
  shopId: string;
  code: number;
  timestamp: number;
  /** The push body as a JSON string. */
  data: string;
};

/**
 * Pushes Shopee could not deliver in the last 3 days, oldest first, 100 at a
 * time. Confirm each page so the next call moves on.
 */
export async function getLostPushMessages(keys?: TKeys): Promise<{
  messages: TShopeeLostPush[];
  hasNextPage: boolean;
  lastMessageId: number | null;
}> {
  const json = await request("/api/v2/push/get_lost_push_message", {
    method: "GET",
    keys,
  });
  const response = (json.response ?? {}) as Record<string, unknown>;
  const list = Array.isArray(response.push_message_list)
    ? (response.push_message_list as Record<string, unknown>[])
    : [];
  const last = Number(response.last_message_id);
  return {
    messages: list.map((item) => ({
      shopId: String(item.shop_id ?? ""),
      code: Number(item.code),
      timestamp: Number(item.timestamp),
      data:
        typeof item.data === "string"
          ? item.data
          : JSON.stringify(item.data ?? {}),
    })),
    hasNextPage: response.has_next_page === true,
    lastMessageId: Number.isFinite(last) && last > 0 ? last : null,
  };
}

export async function confirmLostPushMessages(lastMessageId: number) {
  await request("/api/v2/push/confirm_consumed_lost_push_message", {
    method: "POST",
    body: { last_message_id: lastMessageId },
  });
}

/**
 * Verifies a push: `Authorization` must equal HMAC-SHA256 (partner key, hex)
 * of the registered callback URL + "|" + the raw body, byte for byte.
 */
export function pushSignature(
  partnerKey: string,
  callbackUrl: string,
  rawBody: string
) {
  return hmacHex(partnerKey, `${callbackUrl}|${rawBody}`);
}

export function verifyPushSignature(
  callbackUrl: string,
  rawBody: string,
  authorization: string | undefined | null
): boolean {
  const keys = keysOf("shopee");
  if (!authorization || !keys) return false;
  const expected = pushSignature(keys.partnerKey, callbackUrl, rawBody);
  const given = authorization.trim().toLowerCase();
  if (given.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(given), Buffer.from(expected));
}

/**
 * Sends a text reply. Not written yet: the SellerChat send_message path,
 * body and `content` shape are in the locked reference (see the file header).
 */
export async function sendText(
  _shop: TShop,
  _input: { toUserId: string; conversationId: string; text: string }
): Promise<string> {
  throw new ShopeeChatApiPendingError();
}

/** Sends an image reply. Pending for the same reason as `sendText`. */
export async function sendImage(
  _shop: TShop,
  _input: { toUserId: string; conversationId: string; imageUrl: string }
): Promise<string> {
  throw new ShopeeChatApiPendingError();
}

import { createHmac, timingSafeEqual } from "node:crypto";
import { env, isTiktokShopConfigured } from "$pkg/config";

/**
 * TikTok Shop Partner API, the parts Palaloe's buyer chat needs. In
 * Indonesia the platform is "Tokopedia & Shop" and partner apps must not
 * show TikTok branding, so Palaloe never names it TikTok on screen.
 *
 * Every path, parameter and field here is from the Partner Center reference
 * (partner.tiktokshop.com/docv2): sign-your-api-request, common-parameters,
 * connecting-shops, authorization-overview-202407, get-authorized-shops-202309,
 * get-conversations-202309, get-conversation-messages-202309,
 * send-message-202606, upload-image-for-buyer-messages-202309,
 * mark-buyer-messages-as-read-202309, tts-webhooks-overview.
 *
 * Exception to the "no secrets in a URL" rule, forced by TikTok: the token
 * endpoints take `app_secret` in the query of a GET. Those URLs are built and
 * sent from here only and never logged; errors carry TikTok's code and
 * message alone.
 */

const API_HOST = "https://open-api.tiktokglobalshop.com";
const AUTH_HOST = "https://auth.tiktok-shops.com";
/** The seller authorization page outside the US. */
const AUTHORIZE_URL = "https://services.tiktokshop.com/open/authorize";

const REQUEST_TIMEOUT_MS = 15_000;
const UPLOAD_TIMEOUT_MS = 60_000;

/** Text messages are capped at 2000 characters. */
export const TIKTOK_SHOP_TEXT_LIMIT = 2000;

export class TiktokShopApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: number
  ) {
    super(message);
    this.name = "TiktokShopApiError";
  }
}

/** 105002: the access token expired; refresh and retry. */
export const isExpiredToken = (error: unknown) =>
  error instanceof TiktokShopApiError && error.code === 105002;

export { isTiktokShopConfigured };

function credentials() {
  if (!isTiktokShopConfigured()) {
    throw new Error(
      "TikTok Shop is not configured — set TIKTOK_SHOP_APP_KEY, TIKTOK_SHOP_APP_SECRET and TIKTOK_SHOP_SERVICE_ID"
    );
  }
  return {
    appKey: env.TIKTOK_SHOP_APP_KEY as string,
    appSecret: env.TIKTOK_SHOP_APP_SECRET as string,
    serviceId: env.TIKTOK_SHOP_SERVICE_ID as string,
  };
}

function hmacHex(key: string, message: string) {
  return createHmac("sha256", key).update(message, "utf8").digest("hex");
}

/**
 * The request signature: query params except `sign` and `access_token`,
 * sorted by key and joined as key+value, after the path, then the body
 * (unless multipart), all wrapped in the app secret and HMAC-SHA256'd with
 * it, lowercase hex.
 */
export function signRequest(input: {
  appSecret: string;
  path: string;
  query: Record<string, string>;
  body?: string;
}) {
  const params = Object.keys(input.query)
    .filter((key) => key !== "sign" && key !== "access_token")
    .sort()
    .map((key) => `${key}${input.query[key]}`)
    .join("");
  const base = `${input.appSecret}${input.path}${params}${input.body ?? ""}${input.appSecret}`;
  return hmacHex(input.appSecret, base);
}

/** The shop as stored after connecting: its token and cipher. */
export type TTiktokShop = { accessToken: string; shopCipher: string | null };

type TRequest = {
  method: "GET" | "POST" | "PUT";
  query?: Record<string, string | undefined>;
  body?: unknown;
  form?: FormData;
  shop: TTiktokShop;
  /** Send `shop_cipher`; every Customer Service endpoint takes it. */
  withCipher?: boolean;
  timeoutMs?: number;
};

async function request(
  path: string,
  init: TRequest
): Promise<Record<string, unknown>> {
  const { appKey, appSecret } = credentials();
  const query: Record<string, string> = {
    app_key: appKey,
    timestamp: String(Math.floor(Date.now() / 1000)),
  };
  for (const [key, value] of Object.entries(init.query ?? {})) {
    if (value !== undefined) query[key] = value;
  }
  if (init.withCipher && init.shop.shopCipher) {
    query.shop_cipher = init.shop.shopCipher;
  }
  // Signed byte for byte as sent: serialize once, compact.
  const body = init.form
    ? undefined
    : init.body !== undefined
      ? JSON.stringify(init.body)
      : undefined;
  query.sign = signRequest({ appSecret, path, query, body });

  const headers: Record<string, string> = {
    "x-tts-access-token": init.shop.accessToken,
  };
  if (!init.form) headers["content-type"] = "application/json";

  const res = await fetch(
    `${API_HOST}${path}?${new URLSearchParams(query).toString()}`,
    {
      method: init.method,
      headers,
      body: init.form ?? body,
      signal: AbortSignal.timeout(init.timeoutMs ?? REQUEST_TIMEOUT_MS),
    }
  );
  return envelope(res);
}

async function envelope(res: Response): Promise<Record<string, unknown>> {
  const json = (await res.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;
  const code = Number(json?.code);
  if (!res.ok || !json || code !== 0) {
    const message =
      (typeof json?.message === "string" && json.message) ||
      `TikTok Shop answered HTTP ${res.status}`;
    throw new TiktokShopApiError(
      message,
      res.status,
      Number.isFinite(code) ? code : undefined
    );
  }
  return (json.data ?? {}) as Record<string, unknown>;
}

// ---------------------------------------------------------------------------
// Authorization
// ---------------------------------------------------------------------------

/**
 * Where to send the seller to connect the shop. TikTok returns to the
 * Redirect URL set on the app in Partner Center, with `code` and `state`.
 */
export function authorizationUrl(state: string) {
  const { serviceId } = credentials();
  const query = new URLSearchParams({ service_id: serviceId, state });
  return `${AUTHORIZE_URL}?${query.toString()}`;
}

export type TTiktokShopTokens = {
  accessToken: string;
  refreshToken: string;
  accessTokenExpiresAt: Date;
  /** Equals how long the seller granted the authorization for. */
  refreshTokenExpiresAt: Date | null;
  sellerName: string | null;
  region: string | null;
};

const fromUnix = (value: unknown) => {
  const seconds = Number(value);
  return Number.isFinite(seconds) && seconds > 0
    ? new Date(seconds * 1000)
    : null;
};

async function tokenCall(
  path: "/api/v2/token/get" | "/api/v2/token/refresh",
  params: Record<string, string>
): Promise<TTiktokShopTokens> {
  const { appKey, appSecret } = credentials();
  const query = new URLSearchParams({
    app_key: appKey,
    app_secret: appSecret,
    ...params,
  });
  const res = await fetch(`${AUTH_HOST}${path}?${query.toString()}`, {
    method: "GET",
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  const data = await envelope(res);
  const accessToken = data.access_token;
  const refreshToken = data.refresh_token;
  if (typeof accessToken !== "string" || typeof refreshToken !== "string") {
    throw new TiktokShopApiError("TikTok Shop returned no tokens", res.status);
  }
  return {
    accessToken,
    refreshToken,
    // Seven days by default; fall back to that if the field is missing.
    accessTokenExpiresAt:
      fromUnix(data.access_token_expire_in) ??
      new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    refreshTokenExpiresAt: fromUnix(data.refresh_token_expire_in),
    sellerName: typeof data.seller_name === "string" ? data.seller_name : null,
    region:
      typeof data.seller_base_region === "string"
        ? data.seller_base_region
        : null,
  };
}

/** Exchanges the one-time `code` (30 minutes) for the seller's tokens. */
export function getAccessToken(authCode: string) {
  return tokenCall("/api/v2/token/get", {
    auth_code: authCode,
    grant_type: "authorized_code",
  });
}

export function refreshAccessToken(refreshToken: string) {
  return tokenCall("/api/v2/token/refresh", {
    refresh_token: refreshToken,
    grant_type: "refresh_token",
  });
}

export type TTiktokAuthorizedShop = {
  id: string;
  name: string | null;
  region: string | null;
  cipher: string | null;
  /** The shop code shown in Seller Center. */
  code: string | null;
};

export async function getAuthorizedShops(
  accessToken: string
): Promise<TTiktokAuthorizedShop[]> {
  const data = await request("/authorization/202309/shops", {
    method: "GET",
    shop: { accessToken, shopCipher: null },
  });
  const shops = Array.isArray(data.shops)
    ? (data.shops as Record<string, unknown>[])
    : [];
  const str = (value: unknown) =>
    typeof value === "string" && value !== "" ? value : null;
  return shops
    .filter((shop) => str(shop.id))
    .map((shop) => ({
      id: shop.id as string,
      name: str(shop.name),
      region: str(shop.region),
      cipher: str(shop.cipher),
      code: str(shop.code),
    }));
}

// ---------------------------------------------------------------------------
// Customer Service
// ---------------------------------------------------------------------------

export type TTiktokParticipant = {
  imUserId: string;
  userId: string | null;
  role: string;
  nickname: string | null;
  avatar: string | null;
  /** TIKTOK_SHOP or TOKOPEDIA, for a buyer of an Indonesian shop. */
  platform: string | null;
};

export type TTiktokConversation = {
  id: string;
  canSendMessage: boolean;
  unreadCount: number;
  createTime: number;
  participants: TTiktokParticipant[];
  latestMessageTime: number | null;
};

export type TTiktokMessage = {
  id: string;
  type: string;
  /** The message `content`, a JSON string. */
  content: string;
  createTime: number;
  isVisible: boolean;
  senderRole: string;
  senderImUserId: string | null;
  senderNickname: string | null;
};

const str = (value: unknown) =>
  typeof value === "string" && value !== "" ? value : null;

function participantOf(raw: Record<string, unknown>): TTiktokParticipant {
  return {
    imUserId: String(raw.im_user_id ?? ""),
    userId: str(raw.user_id),
    role: String(raw.role ?? ""),
    nickname: str(raw.nickname),
    avatar: str(raw.avatar),
    // Get Conversations names it buyer_platform, Get Conversation platform.
    platform: str(raw.buyer_platform) ?? str(raw.platform),
  };
}

/** One page (up to 20) of the shop's conversations, newest first. */
export async function getConversations(
  shop: TTiktokShop,
  pageToken?: string
): Promise<{
  conversations: TTiktokConversation[];
  nextPageToken: string | null;
}> {
  const data = await request("/customer_service/202309/conversations", {
    method: "GET",
    shop,
    withCipher: true,
    query: { page_size: "20", locale: "id-ID", page_token: pageToken },
  });
  const list = Array.isArray(data.conversations)
    ? (data.conversations as Record<string, unknown>[])
    : [];
  return {
    conversations: list
      .filter((item) => str(item.id))
      .map((item) => {
        const latest = (item.latest_message ?? {}) as Record<string, unknown>;
        const latestTime = Number(latest.create_time);
        return {
          id: item.id as string,
          canSendMessage: item.can_send_message === true,
          unreadCount: Number(item.unread_count) || 0,
          createTime: Number(item.create_time) || 0,
          participants: (Array.isArray(item.participants)
            ? (item.participants as Record<string, unknown>[])
            : []
          ).map(participantOf),
          latestMessageTime: Number.isFinite(latestTime) ? latestTime : null,
        };
      }),
    nextPageToken: str(data.next_page_token),
  };
}

/** One conversation with its participants (the buyer's nickname and avatar). */
export async function getConversation(
  shop: TTiktokShop,
  conversationId: string
): Promise<{ id: string; participants: TTiktokParticipant[] } | null> {
  const data = await request(
    `/customer_service/202601/conversations/${encodeURIComponent(conversationId)}`,
    { method: "GET", shop, withCipher: true }
  );
  const conversation = (data.conversation ?? null) as Record<
    string,
    unknown
  > | null;
  if (!conversation || !str(conversation.id)) return null;
  return {
    id: conversation.id as string,
    participants: (Array.isArray(conversation.participants)
      ? (conversation.participants as Record<string, unknown>[])
      : []
    ).map(participantOf),
  };
}

/** One page (up to 10) of a conversation's messages, newest first. */
export async function getConversationMessages(
  shop: TTiktokShop,
  conversationId: string,
  pageToken?: string
): Promise<{ messages: TTiktokMessage[]; nextPageToken: string | null }> {
  const data = await request(
    `/customer_service/202309/conversations/${encodeURIComponent(conversationId)}/messages`,
    {
      method: "GET",
      shop,
      withCipher: true,
      query: {
        page_size: "10",
        locale: "id-ID",
        sort_order: "DESC",
        page_token: pageToken,
      },
    }
  );
  const list = Array.isArray(data.messages)
    ? (data.messages as Record<string, unknown>[])
    : [];
  return {
    messages: list
      .filter((item) => str(item.id))
      .map((item) => {
        const sender = (item.sender ?? {}) as Record<string, unknown>;
        return {
          id: item.id as string,
          type: String(item.type ?? "OTHER"),
          content:
            typeof item.content === "string"
              ? item.content
              : JSON.stringify(item.content ?? {}),
          createTime: Number(item.create_time) || 0,
          isVisible: item.is_visible !== false,
          senderRole: String(sender.role ?? ""),
          senderImUserId: str(sender.im_user_id),
          senderNickname: str(sender.nickname),
        };
      }),
    nextPageToken: str(data.next_page_token),
  };
}

/**
 * Who wrote a reply: a person in Palaloe, or the AI. TikTok asks apps to
 * label bot replies ROBOT rather than pass them off as an agent's.
 */
export type TTiktokSenderRole = "CUSTOMER_SERVICE" | "ROBOT";

async function sendMessage(
  shop: TTiktokShop,
  conversationId: string,
  type: "TEXT" | "IMAGE",
  content: Record<string, unknown>,
  senderRole: TTiktokSenderRole
): Promise<string> {
  const data = await request(
    `/customer_service/202606/conversations/${encodeURIComponent(conversationId)}/messages`,
    {
      method: "POST",
      shop,
      withCipher: true,
      body: {
        type,
        content: JSON.stringify(content),
        sender_role: senderRole,
      },
    }
  );
  const id = str(data.message_id);
  if (!id)
    throw new TiktokShopApiError("TikTok Shop returned no message id", 200);
  return id;
}

export function sendText(
  shop: TTiktokShop,
  conversationId: string,
  text: string,
  senderRole: TTiktokSenderRole = "CUSTOMER_SERVICE"
) {
  return sendMessage(
    shop,
    conversationId,
    "TEXT",
    { content: text.slice(0, TIKTOK_SHOP_TEXT_LIMIT) },
    senderRole
  );
}

/** Uploads an image (jpg, gif, webp or png, up to 10 MB) for a message. */
export async function uploadImage(
  shop: TTiktokShop,
  image: Blob,
  filename: string
): Promise<{ url: string; width: number; height: number }> {
  const form = new FormData();
  form.append("data", image, filename);
  const data = await request("/customer_service/202309/images/upload", {
    method: "POST",
    shop,
    withCipher: true,
    form,
    timeoutMs: UPLOAD_TIMEOUT_MS,
  });
  const url = str(data.url);
  if (!url)
    throw new TiktokShopApiError("TikTok Shop returned no image url", 200);
  return {
    url,
    width: Number(data.width) || 0,
    height: Number(data.height) || 0,
  };
}

export function sendImage(
  shop: TTiktokShop,
  conversationId: string,
  image: { url: string; width: number; height: number },
  senderRole: TTiktokSenderRole = "CUSTOMER_SERVICE"
) {
  return sendMessage(shop, conversationId, "IMAGE", image, senderRole);
}

/** Marks the buyer's messages read, as the docs suggest before replying. */
export async function markRead(shop: TTiktokShop, conversationId: string) {
  await request(
    `/customer_service/202309/conversations/${encodeURIComponent(conversationId)}/messages/read`,
    { method: "POST", shop, withCipher: true, body: {} }
  );
}

/**
 * Image hosts the shop's token may be sent to. The docs do not name the CDN
 * that serves buyer images, so the token goes only to TikTok's and
 * ByteDance's own domains; any other link is fetched without it.
 */
const TOKEN_IMAGE_HOSTS = [
  "tiktokcdn.com",
  "tiktokcdn-us.com",
  "ibyteimg.com",
  "byteimg.com",
  "tiktokglobalshop.com",
  "tiktokshop.com",
  "tokopedia.com",
  "tokopedia.net",
];

const isTokenImageHost = (hostname: string) =>
  TOKEN_IMAGE_HOSTS.some(
    (domain) => hostname === domain || hostname.endsWith(`.${domain}`)
  );

/**
 * Downloads an image a buyer sent. Indonesian shops need the access token
 * header and `shop_cipher` on the image link itself.
 */
export async function downloadImage(shop: TTiktokShop, url: string) {
  const target = new URL(url);
  if (target.protocol !== "https:") {
    throw new TiktokShopApiError("Refusing a non-https image link", 400);
  }
  const withToken = isTokenImageHost(target.hostname);
  if (withToken && shop.shopCipher) {
    target.searchParams.set("shop_cipher", shop.shopCipher);
  }
  const res = await fetch(target, {
    headers: withToken ? { "x-tts-access-token": shop.accessToken } : {},
    redirect: withToken ? "error" : "follow",
    signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
  });
  if (!res.ok || !res.body) {
    throw new TiktokShopApiError(
      `TikTok Shop image answered HTTP ${res.status}`,
      res.status
    );
  }
  return res;
}

// ---------------------------------------------------------------------------
// Webhooks
// ---------------------------------------------------------------------------

/**
 * Verifies a webhook: `Authorization` must equal HMAC-SHA256 (app secret,
 * lowercase hex) of the app key followed by the raw body, byte for byte.
 */
export function webhookSignature(
  appKey: string,
  appSecret: string,
  rawBody: string
) {
  return hmacHex(appSecret, `${appKey}${rawBody}`);
}

export function verifyWebhookSignature(
  rawBody: string,
  authorization: string | undefined | null
): boolean {
  if (!authorization || !isTiktokShopConfigured()) return false;
  const expected = webhookSignature(
    env.TIKTOK_SHOP_APP_KEY as string,
    env.TIKTOK_SHOP_APP_SECRET as string,
    rawBody
  );
  const given = authorization.trim().toLowerCase();
  if (given.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(given), Buffer.from(expected));
}

/** Webhook topic types (the payload's numeric `type`). */
export const TIKTOK_SHOP_EVENT = {
  SELLER_DEAUTHORIZATION: 6,
  UPCOMING_AUTHORIZATION_EXPIRATION: 7,
  NEW_CONVERSATION: 13,
  NEW_MESSAGE: 14,
} as const;

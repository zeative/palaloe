import { randomBytes } from "node:crypto";
import {
  apiUrl,
  CRM_PLATFORM_LABELS,
  type TCrmMarketplaceConnectRequest,
  type TCrmMarketplacePlatform,
  type TCrmMarketplaceStatus,
} from "@palaloe/contracts";
import type {
  CrmMarketplaceShop,
  CrmSender,
} from "$generated/prisma/client/client";
import { fail, ok, type Result } from "$lib/result";
import { storable } from "$lib/storable";
import * as Activity from "$modules/activity/service";
import { apiAddress, webAddress } from "$pkg/address";
import { keysOf } from "$pkg/connections";
import { log } from "$pkg/logger";
import { isUniqueViolation } from "$pkg/prisma";
import { canKeepSecrets, decrypt, encrypt } from "$pkg/secrets";
import * as Shopee from "$pkg/shopee";
import * as Storage from "$pkg/storage";
import * as Tiktok from "$pkg/tiktok";
import * as TiktokShop from "$pkg/tiktok-shop";
import * as AiSettingsRepository from "./ai-settings.repository";
import * as Automations from "./automation.engine";
import * as ContactRepository from "./contact.repository";
import * as ConversationRepository from "./conversation.repository";
import type { TMarketplace } from "./marketplace.repository";
import * as MarketplaceRepository from "./marketplace.repository";
import * as Pictures from "./pictures.service";
import { asString, isObject } from "./read";
import { syncAccount as syncTiktok } from "./tiktok.service";
import {
  announceMessage,
  fromUnixSeconds,
  MAX_CONTENT,
  storeMessage,
  touchConversation,
} from "./webhook.service";

/**
 * Where an account is connected by signing in there: Shopee's and TikTok Shop's
 * buyer chat, and TikTok itself (its events and comments: tiktok.service).
 *
 * A shop is connected from Palaloe: the admin starts OAuth here, the
 * marketplace sends the seller back to Palaloe, and Palaloe hands the code
 * over (`connect`). Each shop gets a CrmChannel plus a CrmMarketplaceShop
 * with its tokens encrypted ($pkg/secrets). Tokens are refreshed ahead of
 * expiry, one refresh at a time per shop: Shopee's refresh token is single
 * use, so two racing refreshes would lock the shop out.
 *
 * Buyer messages arrive by webhook (answered 200 at once, processed after)
 * and are reconciled by a poll, since neither marketplace promises delivery.
 * Message ids are stored as `<platform>:<id>`, so redeliveries are no-ops.
 */

type TJson = Record<string, unknown>;

const PLATFORM_SLUG: Record<TMarketplace, string> = {
  SHOPEE: "shopee",
  TIKTOK_SHOP: "tiktok-shop",
  TIKTOK: "tiktok",
};

export const externalMessageId = (platform: TMarketplace, id: string) =>
  `${platform.toLowerCase()}:${id}`;

// ---------------------------------------------------------------------------
// Status and URLs
// ---------------------------------------------------------------------------

/** Sellers are sent back to one, and webhooks are built on the other. */
const ADDRESSES = { WEB_URL: webAddress, API_PUBLIC_URL: apiAddress };

const HAS_APP: Record<TMarketplace, () => boolean> = {
  SHOPEE: Shopee.isShopeeConfigured,
  TIKTOK_SHOP: TiktokShop.isTiktokShopConfigured,
  TIKTOK: Tiktok.isTiktokConfigured,
};
const hasApp = (platform: TMarketplace) => HAS_APP[platform]();

const isConfigured = (platform: TMarketplace) =>
  hasApp(platform) && canKeepSecrets() && missing().length === 0;

const missing = () =>
  Object.entries(ADDRESSES).flatMap(([name, address]) =>
    address() ? [] : name
  );

/** Where the marketplace sends the seller back: a CRM page. */
export function redirectUrl(platform: TMarketplace) {
  const base = webAddress();
  return base && `${base}/accounts/connect/${PLATFORM_SLUG[platform]}`;
}

const WEBHOOK: Record<TMarketplace, string> = {
  SHOPEE: apiUrl.crm.shopeeWebhook,
  TIKTOK_SHOP: apiUrl.crm.tiktokShopWebhook,
  TIKTOK: apiUrl.crm.tiktokWebhook,
};
/** The webhook URL, exactly as registered: Shopee signs over it. */
export function webhookUrl(platform: TMarketplace) {
  const base = apiAddress();
  return base && `${base}${WEBHOOK[platform]}`;
}

/** What a marketplace can do here, and what it is still short of. */
export function setup(platform: TMarketplace) {
  return {
    configured: isConfigured(platform),
    sandbox:
      platform === "SHOPEE" && keysOf("shopee")?.environment === "sandbox",
    missing: missing(),
    webhookUrl: webhookUrl(platform),
    redirectUrl: redirectUrl(platform),
    // Shopee's chat send API is in a reference only approved apps can
    // read, and its terms prohibit chatbot replies.
    replies: platform !== "SHOPEE",
    aiReplies: platform !== "SHOPEE",
  };
}

export function status(): Result<TCrmMarketplaceStatus> {
  return ok({
    SHOPEE: setup("SHOPEE"),
    TIKTOK_SHOP: setup("TIKTOK_SHOP"),
    TIKTOK: setup("TIKTOK"),
  });
}

// ---------------------------------------------------------------------------
// OAuth state: single use, bound to the admin who started the connect
// ---------------------------------------------------------------------------

const STATE_TTL_MS = 30 * 60_000;
const MAX_OPEN_STATES = 200;
const states = new Map<
  string,
  { platform: TMarketplace; userId: string; expiresAt: number }
>();

function mintState(platform: TMarketplace, userId: string) {
  const now = Date.now();
  for (const [key, entry] of states) {
    if (entry.expiresAt <= now) states.delete(key);
  }
  if (states.size >= MAX_OPEN_STATES) {
    const oldest = states.keys().next().value;
    if (oldest !== undefined) states.delete(oldest);
  }
  const state = randomBytes(24).toString("base64url");
  states.set(state, { platform, userId, expiresAt: now + STATE_TTL_MS });
  return state;
}

function redeemState(state: string, platform: TMarketplace, userId: string) {
  const entry = states.get(state);
  if (!entry) return false;
  states.delete(state);
  return (
    entry.expiresAt > Date.now() &&
    entry.platform === platform &&
    entry.userId === userId
  );
}

export function authorizeUrl(
  platform: TCrmMarketplacePlatform,
  userId: string
): Result<{ authorizationUrl: string }> {
  if (!isConfigured(platform)) {
    return fail(
      `${CRM_PLATFORM_LABELS[platform]}'s app is not connected yet`,
      409
    );
  }
  const state = mintState(platform, userId);
  const back = redirectUrl(platform) as string;
  const authorizationUrl =
    platform === "SHOPEE"
      ? Shopee.authorizationUrl(back, state)
      : platform === "TIKTOK"
        ? Tiktok.authorizationUrl(back, state)
        : TiktokShop.authorizationUrl(state);
  return ok({ authorizationUrl });
}

// ---------------------------------------------------------------------------
// Connect and disconnect
// ---------------------------------------------------------------------------

const describe = (error: unknown) =>
  error instanceof Shopee.ShopeeApiError ||
  error instanceof TiktokShop.TiktokShopApiError ||
  error instanceof Tiktok.TiktokApiError
    ? error.message
    : error instanceof Error && error.name === "TimeoutError"
      ? "it did not answer in time"
      : "it could not be reached";

export async function connect(
  data: TCrmMarketplaceConnectRequest,
  userId: string
): Promise<Result<unknown>> {
  const { platform } = data;
  if (!isConfigured(platform)) {
    return fail(
      `${CRM_PLATFORM_LABELS[platform]}'s app is not connected yet`,
      409
    );
  }
  if (!redeemState(data.state, platform, userId)) {
    return fail(
      "This connect link has expired or was started by someone else. Start again from Connections.",
      400
    );
  }

  try {
    const connected = await CONNECT[platform](data, userId);
    if (platform !== "SHOPEE") {
      // Fill the inbox with recent chats; Palaloe does not wait for it.
      void syncChannel(connected.channel.id).catch(() => undefined);
    }
    await Activity.note("account_connected", {
      about: connected.channel.name,
      note: CRM_PLATFORM_LABELS[platform],
    });
    return ok({
      channelId: connected.channel.id,
      platform,
      name: connected.channel.name,
    });
  } catch (error) {
    log.error("Marketplace connect failed", {
      platform,
      reason: describe(error),
    });
    if (error instanceof ConnectError) {
      return fail(error.message, 422);
    }
    return fail(
      `${CRM_PLATFORM_LABELS[platform]} did not accept the connection: ${describe(error)}`,
      422
    );
  }
}

class ConnectError extends Error {}

async function connectShopee(
  data: TCrmMarketplaceConnectRequest,
  userId: string
) {
  if (!data.shopId) {
    throw new ConnectError(
      "Shopee sent no shop_id. Connect with the shop's seller account, not a main account."
    );
  }
  const tokens = await Shopee.getAccessToken(data.code, data.shopId);
  const info = await Shopee.getShopInfo({
    accessToken: tokens.accessToken,
    shopId: data.shopId,
  });
  return MarketplaceRepository.upsertConnected({
    platform: "SHOPEE",
    shopId: data.shopId,
    name: info.name ? `Shopee · ${info.name}` : `Shopee shop ${data.shopId}`,
    shop: {
      region: info.region,
      accessToken: encrypt(tokens.accessToken),
      refreshToken: encrypt(tokens.refreshToken),
      accessTokenExpiresAt: tokens.accessTokenExpiresAt,
      refreshTokenExpiresAt: tokens.refreshTokenExpiresAt,
      authorizationExpiresAt: info.authorizationExpiresAt,
      status: "ACTIVE",
      lastRefreshedAt: new Date(),
      connectedById: userId,
    },
  });
}

async function connectTiktokShop(
  data: TCrmMarketplaceConnectRequest,
  userId: string
) {
  const tokens = await TiktokShop.getAccessToken(data.code);
  const shops = await TiktokShop.getAuthorizedShops(tokens.accessToken);
  // A seller's own app binds to exactly one shop.
  const shop = shops[0];
  if (!shop) {
    throw new ConnectError(
      "TikTok Shop authorized no shop for this app. Check the app's shop authorization in Partner Center."
    );
  }
  return MarketplaceRepository.upsertConnected({
    platform: "TIKTOK_SHOP",
    shopId: shop.id,
    name: `TikTok Shop · ${shop.name ?? tokens.sellerName ?? shop.code ?? shop.id}`,
    shop: {
      shopCipher: shop.cipher,
      region: shop.region ?? tokens.region,
      accessToken: encrypt(tokens.accessToken),
      refreshToken: encrypt(tokens.refreshToken),
      accessTokenExpiresAt: tokens.accessTokenExpiresAt,
      refreshTokenExpiresAt: tokens.refreshTokenExpiresAt,
      // The refresh token lives exactly as long as the seller's grant.
      authorizationExpiresAt: tokens.refreshTokenExpiresAt,
      status: "ACTIVE",
      lastRefreshedAt: new Date(),
      connectedById: userId,
    },
  });
}

async function connectTiktok(
  data: TCrmMarketplaceConnectRequest,
  userId: string
) {
  const tokens = await Tiktok.getAccessToken(
    data.code,
    redirectUrl("TIKTOK") as string
  );
  const account = { id: tokens.accountId, accessToken: tokens.accessToken };
  const { username, name } = await Tiktok.profile(account);
  const connected = await MarketplaceRepository.upsertConnected({
    platform: "TIKTOK",
    shopId: account.id,
    name: username ? `@${username}` : (name ?? "TikTok"),
    shop: {
      accessToken: encrypt(tokens.accessToken),
      refreshToken: encrypt(tokens.refreshToken),
      accessTokenExpiresAt: tokens.accessTokenExpiresAt,
      refreshTokenExpiresAt: tokens.refreshTokenExpiresAt,
      authorizationExpiresAt: tokens.refreshTokenExpiresAt,
      status: "ACTIVE",
      lastRefreshedAt: new Date(),
      connectedById: userId,
    },
  });
  // Without them its chats are still read, every few minutes.
  await hearTiktok().catch((error) =>
    MarketplaceRepository.update(connected.shop.id, {
      lastError: `New messages come in late: ${describe(error)}`.slice(0, 500),
    })
  );
  return connected;
}

/** Has TikTok tell this install of messages and comments as they come. */
export async function hearTiktok() {
  const url = webhookUrl("TIKTOK") as string;
  await Tiktok.listen(url, "DIRECT_MESSAGE");
  await Tiktok.listen(url, "COMMENT");
}

const CONNECT: Record<
  TMarketplace,
  (
    data: TCrmMarketplaceConnectRequest,
    userId: string
  ) => Promise<{ channel: { id: string; name: string } }>
> = {
  SHOPEE: connectShopee,
  TIKTOK_SHOP: connectTiktokShop,
  TIKTOK: connectTiktok,
};

/**
 * Stops using the shop: tokens wiped, AI off. The channel and its history
 * stay; connecting the shop again picks them back up.
 */
export async function disconnect(channelId: string): Promise<Result<unknown>> {
  const shop = await MarketplaceRepository.findByChannelId(channelId);
  if (!shop) {
    return fail("Marketplace shop not found", 404);
  }
  await MarketplaceRepository.update(shop.id, {
    status: "DISCONNECTED",
    accessToken: "",
    refreshToken: "",
    lastError: null,
  });
  // AI off; threads it was answering go to the team.
  await AiSettingsRepository.setChannelAutomation(channelId, {
    chatbotEnabled: false,
  });
  await Activity.note("account_disconnected", {
    about: shop.channel.name,
    note: CRM_PLATFORM_LABELS[shop.platform],
  });
  return ok({ channelId });
}

// ---------------------------------------------------------------------------
// Tokens
// ---------------------------------------------------------------------------

/** Refresh this long before the access token runs out. */
const REFRESH_MARGIN_MS: Record<TMarketplace, number> = {
  // Access tokens last 4 hours.
  SHOPEE: 30 * 60_000,
  // Access tokens last 7 days.
  TIKTOK_SHOP: 24 * 60 * 60_000,
  // Access tokens last a day.
  TIKTOK: 4 * 60 * 60_000,
};

const refreshing = new Map<string, Promise<CrmMarketplaceShop>>();

class ShopUnavailableError extends Error {}

/** A token refusal (not a network fault) means the seller must reconnect. */
const isAuthRefusal = (error: unknown) =>
  error instanceof Shopee.ShopeeApiError ||
  ((error instanceof TiktokShop.TiktokShopApiError ||
    error instanceof Tiktok.TiktokApiError) &&
    error.status < 500);

async function refreshShop(shop: CrmMarketplaceShop) {
  const platform = shop.platform as TMarketplace;
  try {
    const refreshToken = decrypt(shop.refreshToken);
    const tokens =
      platform === "SHOPEE"
        ? await Shopee.refreshAccessToken(refreshToken, shop.shopId)
        : platform === "TIKTOK"
          ? await Tiktok.refreshAccessToken(refreshToken)
          : await TiktokShop.refreshAccessToken(refreshToken);
    return await MarketplaceRepository.update(shop.id, {
      accessToken: encrypt(tokens.accessToken),
      refreshToken: encrypt(tokens.refreshToken),
      accessTokenExpiresAt: tokens.accessTokenExpiresAt,
      ...(tokens.refreshTokenExpiresAt
        ? { refreshTokenExpiresAt: tokens.refreshTokenExpiresAt }
        : {}),
      ...(platform !== "SHOPEE" && tokens.refreshTokenExpiresAt
        ? { authorizationExpiresAt: tokens.refreshTokenExpiresAt }
        : {}),
      lastRefreshedAt: new Date(),
      lastError: null,
      status: "ACTIVE",
    });
  } catch (error) {
    const reason = describe(error);
    log.error("Marketplace token refresh failed", {
      platform,
      reason,
    });
    await MarketplaceRepository.update(shop.id, {
      lastError: `Token refresh failed: ${reason}`.slice(0, 500),
      ...(isAuthRefusal(error) ? { status: "REAUTH_REQUIRED" as const } : {}),
    });
    throw new ShopUnavailableError(
      `${CRM_PLATFORM_LABELS[platform]} needs reconnecting: ${reason}`
    );
  }
}

/** One refresh per shop at a time; concurrent callers share it. */
function refreshOnce(shop: CrmMarketplaceShop) {
  const pending = refreshing.get(shop.id);
  if (pending) return pending;
  const run = refreshShop(shop).finally(() => refreshing.delete(shop.id));
  refreshing.set(shop.id, run);
  return run;
}

type TLiveShop = {
  row: CrmMarketplaceShop;
  accessToken: string;
};

/** The shop with a usable access token, refreshed first when close to expiry. */
async function liveShop(channelId: string, force = false): Promise<TLiveShop> {
  const found = await MarketplaceRepository.findByChannelId(channelId);
  if (!found || found.status === "DISCONNECTED") {
    throw new ShopUnavailableError("This shop is not connected");
  }
  if (found.status === "REAUTH_REQUIRED") {
    throw new ShopUnavailableError(
      "This shop's authorization ended. Reconnect it from Connections."
    );
  }
  let row: CrmMarketplaceShop = found;
  const margin = REFRESH_MARGIN_MS[row.platform as TMarketplace];
  if (force || row.accessTokenExpiresAt.getTime() - Date.now() < margin) {
    row = await refreshOnce(row);
  }
  return { row, accessToken: decrypt(row.accessToken) };
}

const tiktokShopOf = (shop: TLiveShop): TiktokShop.TTiktokShop => ({
  accessToken: shop.accessToken,
  shopCipher: shop.row.shopCipher,
});

/** Runs a TikTok call, refreshing once if the token turned out expired. */
async function withTiktokShop<T>(
  channelId: string,
  call: (shop: TiktokShop.TTiktokShop, live: TLiveShop) => Promise<T>
): Promise<T> {
  const live = await liveShop(channelId);
  try {
    return await call(tiktokShopOf(live), live);
  } catch (error) {
    if (!TiktokShop.isExpiredToken(error)) throw error;
    const fresh = await liveShop(channelId, true);
    return call(tiktokShopOf(fresh), fresh);
  }
}

/** The same for an account of TikTok itself. */
export async function withTiktok<T>(
  channelId: string,
  call: (account: Tiktok.TTiktokAccount) => Promise<T>
): Promise<T> {
  const account = ({ row, accessToken }: TLiveShop) => ({
    id: row.shopId,
    accessToken,
  });
  const live = await liveShop(channelId);
  try {
    return await call(account(live));
  } catch (error) {
    if (!Tiktok.isExpiredToken(error)) throw error;
    return call(account(await liveShop(channelId, true)));
  }
}

// ---------------------------------------------------------------------------
// Ingest (shared by webhooks and the reconciliation poll)
// ---------------------------------------------------------------------------

export type TIncoming = {
  platform: TMarketplace;
  channelId: string;
  conversationExternalId: string;
  messageId: string;
  sender: CrmSender;
  buyer: {
    id: string;
    name: string | null;
    /** TikTok: their @name. */
    username?: string | null;
    avatar?: string | null;
  };
  at: Date;
  content: string;
  media?: { type: string; url?: string; ref?: string } | null;
};

const ECHO_WAIT_MS = 3_000;

export async function upsertBuyer(
  platform: TMarketplace,
  buyer: TIncoming["buyer"]
): Promise<string> {
  const existing = await ContactRepository.findByMarketplaceBuyer(
    platform,
    buyer.id
  );
  const fallbackName =
    platform === "TIKTOK"
      ? "TikTok user"
      : `${CRM_PLATFORM_LABELS[platform]} buyer`;
  if (existing) {
    if (buyer.avatar)
      Pictures.wantOfContact(existing.id, async () => buyer.avatar);
    // Fill in what the first message did not carry.
    const isUnnamed =
      existing.name === fallbackName ||
      // TikTok says in a chat only their @name, and under a video the other.
      (existing.tiktokUsername !== null &&
        existing.name === existing.tiktokUsername);
    if (buyer.name && isUnnamed && buyer.name !== existing.name) {
      await ContactRepository.update(existing.id, {
        name: buyer.name,
        ...(platform === "TIKTOK"
          ? { tiktokUsername: buyer.username }
          : { marketplaceUsername: buyer.name }),
      });
    }
    return existing.id;
  }
  try {
    const created = await ContactRepository.create({
      name: buyer.name ?? fallbackName,
      category: platform,
      ...(platform === "TIKTOK"
        ? { tiktokId: buyer.id, tiktokUsername: buyer.username }
        : platform === "SHOPEE"
          ? { shopeeBuyerId: buyer.id, marketplaceUsername: buyer.name }
          : { tiktokBuyerId: buyer.id, marketplaceUsername: buyer.name }),
    });
    if (buyer.avatar)
      Pictures.wantOfContact(created.id, async () => buyer.avatar);
    return created.id;
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    const raced = await ContactRepository.findByMarketplaceBuyer(
      platform,
      buyer.id
    );
    if (!raced) throw error;
    return raced.id;
  }
}

/** Stores one marketplace message; returns whether it was new. */
export async function ingest(incoming: TIncoming): Promise<boolean> {
  const messageKey = externalMessageId(incoming.platform, incoming.messageId);
  if (await ConversationRepository.findMessageByExternalId(messageKey)) {
    return false;
  }
  if (incoming.sender !== "USER") {
    // A reply sent from Palaloe is stored before the marketplace returns
    // its id; give that write a moment so its echo is not stored twice.
    await Bun.sleep(ECHO_WAIT_MS);
    if (await ConversationRepository.findMessageByExternalId(messageKey)) {
      return false;
    }
  }

  const contactId = await upsertBuyer(incoming.platform, incoming.buyer);
  const { conversation, created } = await touchConversation({
    channelId: incoming.channelId,
    platform: incoming.platform,
    contactId,
    externalId: incoming.conversationExternalId,
    refreshExternalId: true,
    at: incoming.at,
    sender: incoming.sender === "USER" ? "USER" : "AGENT",
  });

  const media = incoming.media;
  const stored = await storeMessage({
    conversationId: conversation.id,
    sender: incoming.sender,
    content: incoming.content.slice(0, MAX_CONTENT),
    externalMessageId: messageKey,
    createdAt: incoming.at,
    ...(incoming.sender !== "USER" ? { deliveryStatus: "SENT" as const } : {}),
    ...(media?.url ? { mediaType: media.type, mediaUrl: media.url } : {}),
    // A link that needs the shop's token is kept as a reference and
    // served through /crm/messages/:id/media.
    ...(media?.ref ? { mediaType: media.type, mediaId: media.ref } : {}),
  });
  if (!stored) return false;

  const message = media?.ref
    ? await ConversationRepository.updateMessage(stored.id, {
        mediaUrl: apiUrl.crm.messageMedia(stored.id),
      })
    : stored;
  await announceMessage(incoming.platform, conversation.id, message, created);
  if (incoming.platform !== "SHOPEE" && incoming.sender === "USER") {
    await Automations.onMessage({
      ...conversation,
      text: incoming.content,
      at: incoming.at,
      isFirst: created,
    });
  }
  return true;
}

// ---------------------------------------------------------------------------
// Shopee
// ---------------------------------------------------------------------------

/** What a Shopee message reads as in Palaloe. */
function shopeeContent(
  type: string,
  content: TJson
): Pick<TIncoming, "content" | "media"> {
  const text = asString(content.text);
  switch (type) {
    case "text":
    case "faq_liveagent":
      return { content: text ?? "" };
    case "image": {
      const url = asString(content.url);
      return url
        ? { content: "", media: { type: "image", url } }
        : { content: "[Image]" };
    }
    case "sticker": {
      const url = asString(content.image_url);
      return url
        ? { content: "", media: { type: "sticker", url } }
        : { content: "[Sticker]" };
    }
    case "video": {
      const url = asString(content.video_url);
      return url
        ? { content: "", media: { type: "video", url } }
        : { content: "[Video]" };
    }
    case "item":
      return {
        content: `[Product] item ${String(content.item_id ?? "")}`.trim(),
      };
    case "order":
      return {
        content: `[Order] ${asString(content.order_sn) ?? ""}`.trim(),
      };
    default:
      return { content: text ?? `[Shopee ${type || "message"}]` };
  }
}

/** One webchat push (code 10) message. */
async function ingestShopeeMessage(shopId: string, raw: TJson) {
  const messageId = asString(String(raw.message_id ?? ""));
  const conversationId = asString(String(raw.conversation_id ?? ""));
  if (!messageId || !conversationId) return false;

  const shop = await MarketplaceRepository.findByShop("SHOPEE", shopId);
  if (!shop || shop.status === "DISCONNECTED") {
    log.warn("Shopee push for an unknown shop, skipped", {});
    return false;
  }

  // The seller's own messages are pushed only with a separate whitelist;
  // they are recognised by the sending shop.
  const fromShop = String(raw.from_shop_id ?? "");
  const isSeller = fromShop !== "" && fromShop === shopId;
  const buyerId = String((isSeller ? raw.to_id : raw.from_id) ?? "");
  if (!buyerId || buyerId === "0") return false;
  const buyerName = asString(isSeller ? raw.to_user_name : raw.from_user_name);

  const type = asString(raw.message_type) ?? "";
  const body = isObject(raw.content) ? raw.content : {};
  return ingest({
    platform: "SHOPEE",
    channelId: shop.channelId,
    conversationExternalId: conversationId,
    messageId,
    sender: isSeller ? "AGENT" : "USER",
    buyer: { id: buyerId, name: buyerName },
    at: fromUnixSeconds(raw.created_timestamp),
    ...shopeeContent(type, body),
  });
}

async function markShops(
  platform: TMarketplace,
  shopIds: string[],
  data: Parameters<typeof MarketplaceRepository.updateMany>[1]
) {
  if (shopIds.length === 0) return;
  await MarketplaceRepository.updateMany(
    { platform, shopId: { in: shopIds }, status: { not: "DISCONNECTED" } },
    data
  );
}

/** One Shopee push body, already verified and parsed. */
async function handleShopeePayload(payload: TJson): Promise<boolean> {
  const code = Number(payload.code);
  const data = isObject(payload.data) ? payload.data : {};
  const shopId = String(payload.shop_id ?? data.shop_id ?? data.shopid ?? "");

  if (code === Shopee.SHOPEE_PUSH.WEBCHAT) {
    if (asString(data.type) !== "message" || !isObject(data.content)) {
      return false;
    }
    return ingestShopeeMessage(shopId, data.content);
  }
  if (code === Shopee.SHOPEE_PUSH.SHOP_DEAUTHORIZED) {
    const ids = Array.isArray(data.shop_id_list)
      ? data.shop_id_list.map(String)
      : [shopId].filter(Boolean);
    const expired = asString(data.authorize_type) === "expiry";
    await markShops("SHOPEE", ids, {
      status: "REAUTH_REQUIRED",
      lastError: expired
        ? "The seller's authorization expired"
        : "The seller removed this app's access",
    });
    return false;
  }
  if (code === Shopee.SHOPEE_PUSH.AUTHORIZATION_EXPIRING) {
    const ids = Array.isArray(data.shop_expire_soon)
      ? data.shop_expire_soon.map(String)
      : [];
    const before = Number(data.expire_before);
    if (Number.isFinite(before) && before > 0) {
      await markShops("SHOPEE", ids, {
        authorizationExpiresAt: new Date(before * 1000),
      });
    }
    return false;
  }
  return false;
}

/** Called after the controller answered Shopee: never throws. */
export async function handleShopeePush(rawBody: string) {
  try {
    const payload = storable(JSON.parse(rawBody)) as unknown;
    if (isObject(payload)) await handleShopeePayload(payload);
  } catch (error) {
    log.error("Shopee push not processed", {
      reason: error instanceof Error ? error.message : String(error),
    });
  }
}

/** Replays pushes Shopee failed to deliver in the last 3 days. */
async function recoverShopeePushes() {
  let stored = 0;
  for (let page = 0; page < 10; page++) {
    const lost = await Shopee.getLostPushMessages();
    for (const item of lost.messages) {
      try {
        const data = JSON.parse(item.data) as unknown;
        if (!isObject(data)) continue;
        const isNew = await handleShopeePayload({
          shop_id: item.shopId,
          code: item.code,
          timestamp: item.timestamp,
          data,
        });
        if (isNew) stored++;
      } catch (error) {
        log.warn("Shopee lost push skipped", {
          reason: error instanceof Error ? error.message : String(error),
        });
      }
    }
    if (lost.lastMessageId) {
      await Shopee.confirmLostPushMessages(lost.lastMessageId);
    }
    if (!lost.hasNextPage || !lost.lastMessageId) break;
  }
  return stored;
}

// ---------------------------------------------------------------------------
// TikTok Shop
// ---------------------------------------------------------------------------

const parseJson = (value: unknown): TJson => {
  if (isObject(value)) return value;
  if (typeof value !== "string") return {};
  try {
    const parsed = storable(JSON.parse(value)) as unknown;
    return isObject(parsed) ? parsed : {};
  } catch {
    return {};
  }
};

/** What a TikTok Shop message reads as in Palaloe. */
function tiktokContent(
  type: string,
  rawContent: unknown
): Pick<TIncoming, "content" | "media"> {
  const content = parseJson(rawContent);
  const text = asString(content.content);
  switch (type) {
    case "TEXT":
      return { content: text ?? "" };
    case "IMAGE":
    case "EMOTICONS": {
      const url = asString(content.url);
      return url
        ? { content: "", media: { type: "image", ref: url } }
        : { content: "[Image]" };
    }
    case "VIDEO": {
      const url = asString(content.url);
      return url
        ? { content: "", media: { type: "video", ref: url } }
        : { content: "[Video]" };
    }
    case "PRODUCT_CARD":
      return {
        content: `[Product card] ${asString(content.product_id) ?? ""}`.trim(),
      };
    case "BUYER_ENTER_FROM_PRODUCT":
      return {
        content:
          `[Buyer came from a product] ${asString(content.product_id) ?? ""}`.trim(),
      };
    case "ORDER_CARD":
      return {
        content: `[Order card] ${asString(content.order_id) ?? ""}`.trim(),
      };
    case "BUYER_ENTER_FROM_ORDER":
      return {
        content:
          `[Buyer came from an order] ${asString(content.order_id) ?? ""}`.trim(),
      };
    case "LOGISTICS_CARD":
      return {
        content: `[Shipping card] ${asString(content.order_id) ?? ""}`.trim(),
      };
    case "RETURN_REFUND_CARD":
      return {
        content:
          `[Return/refund card] ${asString(content.order_id) ?? ""}`.trim(),
      };
    case "COUPON_CARD":
      return { content: "[Coupon card]" };
    default:
      return { content: text ?? `[${type || "Message"}]` };
  }
}

/** BUYER is the customer; the rest are the shop's side. */
function tiktokSender(role: string): CrmSender | null {
  if (role === "BUYER") return "USER";
  if (role === "SHOP" || role === "CUSTOMER_SERVICE") return "AGENT";
  if (role === "ROBOT" || role === "SYSTEM") return "AI";
  return null;
}

type TTiktokBuyer = {
  imUserId: string;
  name: string | null;
  avatar: string | null;
};

/** The buyer in a conversation, looked up when a webhook carries only ids. */
async function tiktokBuyerOf(
  channelId: string,
  conversationId: string
): Promise<TTiktokBuyer | null> {
  try {
    const conversation = await withTiktokShop(channelId, (shop) =>
      TiktokShop.getConversation(shop, conversationId)
    );
    const buyer = conversation?.participants.find((p) => p.role === "BUYER");
    return buyer
      ? { imUserId: buyer.imUserId, name: buyer.nickname, avatar: buyer.avatar }
      : null;
  } catch (error) {
    log.warn("TikTok Shop conversation lookup failed", {
      reason: describe(error),
    });
    return null;
  }
}

async function findTiktokShop(shopId: string) {
  const shop = await MarketplaceRepository.findByShop("TIKTOK_SHOP", shopId);
  if (shop) return shop;
  // The docs do not promise that a webhook's shop_id equals the shop id
  // from Get Authorized Shops. A seller's app has one shop, so fall back.
  const active = await MarketplaceRepository.listByStatus(["ACTIVE"]);
  const tiktok = active.filter((row) => row.platform === "TIKTOK_SHOP");
  if (tiktok.length === 1) {
    log.warn(
      "TikTok Shop webhook shop_id did not match; using the only shop",
      {}
    );
    return tiktok[0];
  }
  return null;
}

async function handleTiktokMessage(shopId: string, data: TJson) {
  const messageId = asString(data.message_id);
  const conversationId = asString(data.conversation_id);
  if (!messageId || !conversationId || data.is_visible === false) return;

  const shop = await findTiktokShop(shopId);
  if (!shop || shop.status === "DISCONNECTED") {
    log.warn("TikTok Shop webhook for an unknown shop, skipped", {});
    return;
  }
  const senderInfo = isObject(data.sender) ? data.sender : {};
  const sender = tiktokSender(asString(senderInfo.role) ?? "");
  if (!sender) return;
  if (
    await ConversationRepository.findMessageByExternalId(
      externalMessageId("TIKTOK_SHOP", messageId)
    )
  ) {
    return;
  }

  // The webhook names the buyer only when the buyer wrote; otherwise, and
  // for the nickname, the conversation says who it is.
  const known = sender === "USER" ? asString(senderInfo.im_user_id) : null;
  const looked =
    !known ||
    !(await ContactRepository.findByMarketplaceBuyer("TIKTOK_SHOP", known))
      ? await tiktokBuyerOf(shop.channelId, conversationId)
      : null;
  const buyerId = known ?? looked?.imUserId;
  if (!buyerId) return;

  await ingest({
    platform: "TIKTOK_SHOP",
    channelId: shop.channelId,
    conversationExternalId: conversationId,
    messageId,
    sender,
    buyer: { id: buyerId, name: looked?.name ?? null, avatar: looked?.avatar },
    at: fromUnixSeconds(data.create_time),
    ...tiktokContent(asString(data.type) ?? "", data.content),
  });
}

/** Called after the controller answered TikTok: never throws. */
export async function handleTiktokWebhook(rawBody: string) {
  try {
    const payload = storable(JSON.parse(rawBody)) as unknown;
    if (!isObject(payload)) return;
    const type = Number(payload.type);
    const shopId = String(payload.shop_id ?? "");
    const data = isObject(payload.data) ? payload.data : {};
    if (type === TiktokShop.TIKTOK_SHOP_EVENT.NEW_MESSAGE) {
      await handleTiktokMessage(shopId, data);
    } else if (type === TiktokShop.TIKTOK_SHOP_EVENT.SELLER_DEAUTHORIZATION) {
      await markShops("TIKTOK_SHOP", [shopId], {
        status: "REAUTH_REQUIRED",
        lastError: "The seller removed this app's access",
      });
    } else if (
      type === TiktokShop.TIKTOK_SHOP_EVENT.UPCOMING_AUTHORIZATION_EXPIRATION
    ) {
      const expires = Number(data.expiration_time);
      if (Number.isFinite(expires) && expires > 0) {
        await markShops("TIKTOK_SHOP", [shopId], {
          authorizationExpiresAt: new Date(expires * 1000),
        });
      }
    }
  } catch (error) {
    log.error("TikTok Shop webhook not processed", {
      reason: error instanceof Error ? error.message : String(error),
    });
  }
}

/** How far back a first sync reads. */
const FIRST_SYNC_MS = 7 * 24 * 60 * 60_000;
const SYNC_CONVERSATION_PAGES = 3;
const SYNC_MESSAGE_PAGES = 5;

/** Pulls conversations with activity since the last sync. */
async function syncTiktokShop(channelId: string) {
  const shop = await MarketplaceRepository.findByChannelId(channelId);
  if (!shop) return { conversations: 0, messages: 0 };
  const since = Math.floor(
    (shop.lastSyncedAt?.getTime() ?? Date.now() - FIRST_SYNC_MS) / 1000
  );
  let newest = since;
  let conversations = 0;
  let messages = 0;
  let pageToken: string | undefined;

  for (let page = 0; page < SYNC_CONVERSATION_PAGES; page++) {
    const result = await withTiktokShop(channelId, (s) =>
      TiktokShop.getConversations(s, pageToken)
    );
    let reachedOld = false;
    for (const conversation of result.conversations) {
      const latest = conversation.latestMessageTime ?? conversation.createTime;
      if (latest <= since) {
        reachedOld = true;
        continue;
      }
      newest = Math.max(newest, latest);
      const buyer = conversation.participants.find((p) => p.role === "BUYER");
      if (!buyer?.imUserId) continue;
      conversations++;
      messages += await syncTiktokConversation(
        channelId,
        conversation.id,
        buyer,
        since
      );
    }
    if (!result.nextPageToken || reachedOld) break;
    pageToken = result.nextPageToken;
  }

  await MarketplaceRepository.update(shop.id, {
    lastSyncedAt: new Date(newest * 1000),
    lastError: null,
  });
  return { conversations, messages };
}

async function syncTiktokConversation(
  channelId: string,
  conversationId: string,
  buyer: TiktokShop.TTiktokParticipant,
  since: number
) {
  const collected: TiktokShop.TTiktokMessage[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < SYNC_MESSAGE_PAGES; page++) {
    const result = await withTiktokShop(channelId, (s) =>
      TiktokShop.getConversationMessages(s, conversationId, pageToken)
    );
    collected.push(...result.messages);
    const oldest = result.messages.at(-1)?.createTime ?? 0;
    if (!result.nextPageToken || oldest <= since) break;
    pageToken = result.nextPageToken;
  }

  let stored = 0;
  // Oldest first, so the thread reads in order as it fills.
  for (const message of collected.reverse()) {
    if (!message.isVisible || message.createTime <= since) continue;
    const sender = tiktokSender(message.senderRole);
    if (!sender) continue;
    const isNew = await ingest({
      platform: "TIKTOK_SHOP",
      channelId,
      conversationExternalId: conversationId,
      messageId: message.id,
      sender,
      buyer: { id: buyer.imUserId, name: buyer.nickname, avatar: buyer.avatar },
      at: fromUnixSeconds(message.createTime),
      ...tiktokContent(message.type, message.content),
    });
    if (isNew) stored++;
  }
  return stored;
}

// ---------------------------------------------------------------------------
// Sync (manual and scheduled)
// ---------------------------------------------------------------------------

async function syncChannel(channelId: string) {
  const shop = await MarketplaceRepository.findByChannelId(channelId);
  if (!shop) throw new ShopUnavailableError("Marketplace shop not found");
  if (shop.platform === "TIKTOK_SHOP") return syncTiktokShop(channelId);
  if (shop.platform === "TIKTOK") return syncTiktok(shop);
  // Shopee has no public chat list API to read; recover missed pushes.
  const messages = await recoverShopeePushes();
  await MarketplaceRepository.update(shop.id, {
    lastSyncedAt: new Date(),
    lastError: null,
  });
  return { conversations: 0, messages };
}

export async function sync(
  channelId: string
): Promise<Result<{ conversations: number; messages: number }>> {
  try {
    return ok(await syncChannel(channelId));
  } catch (error) {
    const reason =
      error instanceof ShopUnavailableError ? error.message : describe(error);
    return fail(`Sync failed: ${reason}`, 422);
  }
}

// ---------------------------------------------------------------------------
// Sending
// ---------------------------------------------------------------------------

/** Why a reply to this marketplace thread cannot go out, or null. */
export function replyBlocker(
  platform: TMarketplace,
  shop: { status: string } | null,
  conversationExternalId = ""
): string | null {
  if (platform === "SHOPEE") {
    return "Replying to Shopee chats from here is not available yet. Reply in Shopee Seller Centre for now.";
  }
  if (!hasApp(platform)) {
    return `${CRM_PLATFORM_LABELS[platform]}'s app is not connected`;
  }
  const what = platform === "TIKTOK" ? "account" : "shop";
  if (!shop || shop.status === "DISCONNECTED") {
    return `This ${what} is not connected`;
  }
  if (shop.status === "REAUTH_REQUIRED") {
    return `This ${what}'s authorization ended. Reconnect it from Connections.`;
  }
  // Written to because of a comment: one message, until they answer.
  if (conversationExternalId.startsWith(COMMENT_CHAT)) {
    return "TikTok opens replies once they write back.";
  }
  return null;
}

/** Stands in for the ID of a chat that began with our answer to a comment. */
export const COMMENT_CHAT = "comment:";

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

/** Only files this API stored (CRM uploads) are fetched and re-sent. */
async function fetchOwnUpload(url: string, max = MAX_IMAGE_BYTES) {
  if (!Storage.isOwnFile(url)) {
    throw new SendError("Only images uploaded here can be sent");
  }
  try {
    return new Blob([await Storage.read(url, max)]);
  } catch {
    throw new SendError(
      `The image could not be read, or is over ${max / 1024 / 1024} MB`
    );
  }
}

export class SendError extends Error {}

/**
 * Sends a reply in the marketplace conversation and resolves to the stored
 * message id (`tiktok_shop:<id>`). `byAi` labels it ROBOT, as TikTok asks.
 */
export async function send(input: {
  platform: TMarketplace;
  channelId: string;
  conversationExternalId: string;
  text: string;
  image?: { url: string; filename?: string | null } | null;
  byAi?: boolean;
}): Promise<string> {
  if (input.platform === "SHOPEE") {
    throw new Shopee.ShopeeChatApiPendingError();
  }
  const role: TiktokShop.TTiktokSenderRole = input.byAi
    ? "ROBOT"
    : "CUSTOMER_SERVICE";
  const conversationId = input.conversationExternalId;
  const text = input.text.trim();
  if (input.platform === "TIKTOK") {
    return withTiktok(input.channelId, async (account) => {
      const { image } = input;
      // A picture and a text are two messages there.
      const sent = [
        image &&
          (await Tiktok.sendImage(
            account,
            conversationId,
            await fetchOwnUpload(image.url, Tiktok.MAX_IMAGE_BYTES),
            image.filename || "image.jpg"
          )),
        text && (await Tiktok.sendText(account, conversationId, text)),
      ].find(Boolean);
      if (!sent) throw new SendError("Nothing to send");
      return externalMessageId("TIKTOK", sent);
    });
  }

  return withTiktokShop(input.channelId, async (shop) => {
    // The docs suggest marking the buyer's messages read before replying.
    await TiktokShop.markRead(shop, conversationId).catch(() => undefined);
    let firstId: string | null = null;
    if (input.image) {
      const blob = await fetchOwnUpload(input.image.url);
      const uploaded = await TiktokShop.uploadImage(
        shop,
        blob,
        input.image.filename || "image.jpg"
      );
      firstId = await TiktokShop.sendImage(
        shop,
        conversationId,
        uploaded,
        role
      );
    }
    // Each message type goes on its own: the text follows the image.
    if (text) {
      const textId = await TiktokShop.sendText(
        shop,
        conversationId,
        text,
        role
      );
      firstId ??= textId;
    }
    if (!firstId) throw new SendError("Nothing to send");
    return externalMessageId("TIKTOK_SHOP", firstId);
  });
}

/** A readable reason for a failed send, for the bubble and the toast. */
export function sendFailure(error: unknown): string {
  if (error instanceof SendError || error instanceof ShopUnavailableError) {
    return error.message;
  }
  if (error instanceof Shopee.ShopeeChatApiPendingError) return error.message;
  return describe(error);
}

/**
 * A buyer's image or video kept as a marketplace link, fetched with the
 * shop's token (Indonesian shops require it).
 */
export async function downloadMedia(channelId: string, url: string) {
  return withTiktokShop(channelId, (shop) =>
    TiktokShop.downloadImage(shop, url)
  );
}

// ---------------------------------------------------------------------------
// Background jobs
// ---------------------------------------------------------------------------

const REFRESH_TICK_MS = 10 * 60_000;
const SYNC_TICK_MS = 10 * 60_000;
let refreshTimer: ReturnType<typeof setInterval> | null = null;
let syncTimer: ReturnType<typeof setInterval> | null = null;
let syncing = false;

async function refreshDueTokens() {
  if (!canKeepSecrets()) return;
  const horizon = new Date(
    Date.now() + Math.max(...Object.values(REFRESH_MARGIN_MS))
  );
  for (const { channelId } of await MarketplaceRepository.listExpiringTokens(
    horizon
  )) {
    // liveShop refreshes only the ones inside their platform's margin.
    await liveShop(channelId).catch(() => undefined);
  }
}

/** Polls every active shop, since webhooks alone may miss messages. */
async function reconcile() {
  if (syncing || !canKeepSecrets()) return;
  syncing = true;
  try {
    const shops = await MarketplaceRepository.listByStatus(["ACTIVE"]);
    let shopeeDone = false;
    for (const shop of shops) {
      if (shop.platform === "SHOPEE") {
        // Lost pushes are per app, not per shop: once is enough.
        if (shopeeDone || !hasApp("SHOPEE")) continue;
        shopeeDone = true;
      } else if (!hasApp(shop.platform as TMarketplace)) {
        continue;
      }
      try {
        await syncChannel(shop.channelId);
      } catch (error) {
        const reason =
          error instanceof ShopUnavailableError
            ? error.message
            : describe(error);
        await MarketplaceRepository.update(shop.id, {
          lastError: `Sync failed: ${reason}`.slice(0, 500),
        }).catch(() => undefined);
      }
    }
  } catch (error) {
    log.error("Marketplace reconcile failed", {
      reason: error instanceof Error ? error.message : String(error),
    });
  } finally {
    syncing = false;
  }
}

/** Starts the token refresh and reconciliation loops (no-ops until a shop is connected). */
export function scheduleMarketplaceJobs() {
  void refreshDueTokens().catch(() => undefined);
  refreshTimer = setInterval(
    () => void refreshDueTokens().catch(() => undefined),
    REFRESH_TICK_MS
  );
  refreshTimer.unref();
  syncTimer = setInterval(() => void reconcile(), SYNC_TICK_MS);
  syncTimer.unref();
}

export function stopMarketplaceJobs() {
  if (refreshTimer) clearInterval(refreshTimer);
  if (syncTimer) clearInterval(syncTimer);
  refreshTimer = null;
  syncTimer = null;
}

import { createHmac, timingSafeEqual } from "node:crypto";
import type { TPost } from "@palaloe/contracts";
import { isOn, keysOf } from "$pkg/connections";

/**
 * A TikTok account itself: its direct messages, and the comments under its
 * videos. This is TikTok's API for Business; the shop's buyer chat is another
 * one ($pkg/tiktok-shop), with an app and a sign-in of its own.
 *
 * Paths and fields: business-api.tiktok.com/portal/docs, "Business Messaging"
 * and "Accounts". What TikTok allows, and we cannot get around:
 *  - nobody is written to first, save for whoever left a comment TikTok itself
 *    found eager to buy, and only by accounts in Indonesia, Vietnam and Thailand;
 *  - a text or a picture, never both in one message;
 *  - nothing at all for accounts in the EEA, Switzerland and the UK.
 */

const API = "https://business-api.tiktok.com/open_api/v1.3";
const AUTHORIZE_URL = "https://www.tiktok.com/v2/auth/authorize/";
const REQUEST_TIMEOUT_MS = 15_000;
const UPLOAD_TIMEOUT_MS = 60_000;

const SCOPES = [
  "user.info.basic",
  "user.info.username",
  "user.info.profile",
  "user.account.type",
  "message.list.read",
  "message.list.send",
  "message.list.manage",
  "comment.list",
  "comment.list.manage",
  "video.list",
];

export class TiktokApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: number
  ) {
    super(message);
    this.name = "TiktokApiError";
  }
}

/** 40105: the access token ran out; refresh and retry. */
export const isExpiredToken = (error: unknown) =>
  error instanceof TiktokApiError && error.code === 40105;

export const isTiktokConfigured = () => isOn("tiktok");

export type TTiktokApp = { appId: string; appSecret: string };
function credentials(): TTiktokApp {
  const keys = keysOf("tiktok");
  if (!keys) throw new Error("TikTok is not connected");
  return keys;
}

type TJson = Record<string, unknown>;
const text = (value: unknown) =>
  typeof value === "string" && value ? value : null;
const list = (value: unknown) => (Array.isArray(value) ? value : []) as TJson[];

async function request(
  path: string,
  {
    token,
    query,
    body,
    form,
  }: { token?: string; query?: TJson; body?: TJson; form?: FormData }
): Promise<TJson> {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value === undefined) continue;
    search.set(key, typeof value === "string" ? value : JSON.stringify(value));
  }
  const res = await fetch(`${API}${path}${query ? `?${search}` : ""}`, {
    method: query ? "GET" : "POST",
    headers: {
      ...(token ? { "Access-Token": token } : {}),
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: form ?? (body ? JSON.stringify(body) : undefined),
    signal: AbortSignal.timeout(form ? UPLOAD_TIMEOUT_MS : REQUEST_TIMEOUT_MS),
  });
  const json = (await res.json().catch(() => null)) as TJson | null;
  const code = Number(json?.code);
  // A refusal comes with HTTP 200 as well.
  if (!res.ok || code !== 0) {
    throw new TiktokApiError(
      text(json?.message) ?? `TikTok answered HTTP ${res.status}`,
      res.status,
      Number.isFinite(code) ? code : undefined
    );
  }
  return (json?.data ?? {}) as TJson;
}

// --- The app ------------------------------------------------------------------

/** What TikTok tells about, each asked for on its own. */
type TSubscription = "DIRECT_MESSAGE" | "COMMENT";
const asApp = ({ appId, appSecret }: TTiktokApp, event: TSubscription) => ({
  app_id: appId,
  secret: appSecret,
  event_type: event,
});

/** Where an app's events go; null: nowhere yet. Fails when the keys are wrong. */
export async function callback(
  app: TTiktokApp,
  event: TSubscription = "DIRECT_MESSAGE"
): Promise<string | null> {
  const data = await request("/business/webhook/list/", {
    query: asApp(app, event),
  });
  return text(data.callback_url);
}

/** For every account that signed in to the app, now and later. */
export async function listen(url: string, event: TSubscription) {
  await request("/business/webhook/update/", {
    body: { ...asApp(credentials(), event), callback_url: url },
  });
}

const MAX_AGE_SECONDS = 300;
/** "t=1700000000,s=<hex>": an HMAC over the time and the body. */
export function verifyWebhookSignature(
  raw: string,
  signature: string | undefined
): boolean {
  const parts = Object.fromEntries(
    (signature ?? "").split(",").map((part) => part.trim().split("="))
  ) as { t?: string; s?: string };
  const age = Date.now() / 1000 - Number(parts.t);
  if (!parts.s || !(Math.abs(age) < MAX_AGE_SECONDS)) return false;
  const expected = createHmac("sha256", credentials().appSecret)
    .update(`${parts.t}.${raw}`)
    .digest();
  const given = Buffer.from(parts.s, "hex");
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/**
 * What is in an event: JSON in a string. The IDs in it are numbers too long for
 * JavaScript, which would quietly round them into someone else's.
 */
export function contentOf(event: TJson): TJson {
  if (typeof event.content !== "string") return {};
  const whole = event.content.replace(
    /"(comment_id|video_id|parent_comment_id)"\s*:\s*(\d+)/g,
    '"$1":"$2"'
  );
  try {
    const parsed = JSON.parse(whole) as unknown;
    return parsed && typeof parsed === "object" ? (parsed as TJson) : {};
  } catch {
    return {};
  }
}

// --- Signing in ---------------------------------------------------------------

export function authorizationUrl(redirectUrl: string, state: string) {
  const query = new URLSearchParams({
    client_key: credentials().appId,
    scope: SCOPES.join(","),
    response_type: "code",
    redirect_uri: redirectUrl,
    state,
  });
  return `${AUTHORIZE_URL}?${query}`;
}

export type TTiktokTokens = {
  /** The account, as this app knows it. */
  accountId: string;
  accessToken: string;
  refreshToken: string;
  accessTokenExpiresAt: Date;
  refreshTokenExpiresAt: Date | null;
};

async function tokens(path: string, body: TJson): Promise<TTiktokTokens> {
  const { appId, appSecret } = credentials();
  const data = await request(path, {
    body: { client_id: appId, client_secret: appSecret, ...body },
  });
  const accessToken = text(data.access_token);
  const refreshToken = text(data.refresh_token);
  if (!accessToken || !refreshToken) {
    throw new TiktokApiError("TikTok returned no tokens", 502);
  }
  const after = (seconds: unknown) =>
    Number(seconds) > 0 ? new Date(Date.now() + Number(seconds) * 1000) : null;
  return {
    accountId: text(data.open_id) ?? "",
    accessToken,
    refreshToken,
    accessTokenExpiresAt: after(data.expires_in) ?? (after(86_400) as Date),
    refreshTokenExpiresAt: after(data.refresh_token_expires_in),
  };
}

export const getAccessToken = (code: string, redirectUrl: string) =>
  tokens("/tt_user/oauth2/token/", {
    grant_type: "authorization_code",
    auth_code: code,
    redirect_uri: redirectUrl,
  });

export const refreshAccessToken = (refreshToken: string) =>
  tokens("/tt_user/oauth2/refresh_token/", {
    grant_type: "refresh_token",
    refresh_token: refreshToken,
  });

/** An account of ours, with a token that works now. */
export type TTiktokAccount = { id: string; accessToken: string };

const as = ({ id, accessToken }: TTiktokAccount) => ({
  token: accessToken,
  me: { business_id: id },
});

export async function profile(account: TTiktokAccount) {
  const { token, me } = as(account);
  const data = await request("/business/get/", {
    token,
    query: { ...me, fields: ["username", "display_name", "profile_image"] },
  });
  return { username: text(data.username), name: text(data.display_name) };
}

// --- Messages -----------------------------------------------------------------

async function send(account: TTiktokAccount, message: TJson) {
  const { token, me } = as(account);
  const data = await request("/business/message/send/", {
    token,
    body: { ...me, ...message },
  });
  return text((data.message as TJson | undefined)?.message_id) ?? "";
}

const inChat = (conversationId: string) => ({
  recipient_type: "CONVERSATION",
  recipient: conversationId,
});

export const sendText = (
  account: TTiktokAccount,
  conversationId: string,
  body: string
) =>
  send(account, {
    ...inChat(conversationId),
    message_type: "TEXT",
    text: { body },
  });

/** TikTok takes JPG and PNG, up to 3 MB. */
export const MAX_IMAGE_BYTES = 3 * 1024 * 1024;

export async function sendImage(
  account: TTiktokAccount,
  conversationId: string,
  image: Blob,
  filename: string
) {
  const { token, me } = as(account);
  const form = new FormData();
  form.set("business_id", me.business_id);
  form.set("media_type", "IMAGE");
  form.set("file", image, filename);
  const { media_id } = await request("/business/message/media/upload/", {
    token,
    form,
  });
  return send(account, {
    ...inChat(conversationId),
    message_type: "IMAGE",
    image: { media_id },
  });
}

/** Seen, on their side. */
export const markRead = (account: TTiktokAccount, conversationId: string) =>
  send(account, {
    ...inChat(conversationId),
    message_type: "SENDER_ACTION",
    sender_action: "MARK_READ",
  });

/** A picture or video they sent, which TikTok keeps for thirty days. */
export async function download(
  account: TTiktokAccount,
  about: {
    conversationId: string;
    messageId: string;
    mediaId: string;
    isVideo: boolean;
  }
): Promise<Response> {
  const { token, me } = as(account);
  const data = await request("/business/message/media/download/", {
    token,
    body: {
      ...me,
      conversation_id: about.conversationId,
      message_id: about.messageId,
      media_id: about.mediaId,
      media_type: about.isVideo ? "VIDEO" : "IMAGE",
    },
  });
  const res = await fetch(text(data.download_url) ?? "", {
    headers: { "x-user": token },
    signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
  });
  if (!res.ok) {
    throw new TiktokApiError(`TikTok answered HTTP ${res.status}`, res.status);
  }
  return res;
}

/** The latest chats: who we answered, and who still waits for that. */
export async function conversations(account: TTiktokAccount) {
  const { token, me } = as(account);
  const both = await Promise.all(
    ["SINGLE", "STRANGER"].map((conversation_type) =>
      request("/business/message/conversation/list/", {
        token,
        query: { ...me, conversation_type, limit: 50 },
      })
    )
  );
  return both
    .flatMap((data) => list(data.conversations))
    .map((one) => ({
      id: text(one.conversation_id) ?? "",
      updatedAt: Number(one.update_time) || 0,
    }))
    .filter(({ id }) => id)
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

/** Its last twenty messages, the oldest first, shaped as in an event. */
export async function messages(
  account: TTiktokAccount,
  conversationId: string
): Promise<TJson[]> {
  const { token, me } = as(account);
  const data = await request("/business/message/content/list/", {
    token,
    query: { ...me, conversation_id: conversationId },
  });
  return list(data.messages)
    .map((one) => ({
      ...one,
      from: one.sender,
      to: one.recipient,
      type: text(one.message_type)?.toLowerCase(),
    }))
    .sort((a: TJson, b: TJson) => Number(a.timestamp) - Number(b.timestamp));
}

// --- Comments -----------------------------------------------------------------

/**
 * Lets the account write to whoever leaves a comment TikTok finds eager to buy.
 * Only then does it tell which ones those are.
 */
export async function allowCommentMessages(account: TTiktokAccount) {
  const { token, me } = as(account);
  await request("/business/message/direct_reply/update/", {
    token,
    body: {
      ...me,
      direct_reply_type: "COMMENT_TO_MESSAGE",
      operation_status: "ENABLE",
    },
  });
}

/** One each, within 48 hours. */
export const answerComment = (
  account: TTiktokAccount,
  commentId: string,
  body: string
) =>
  send(account, {
    direct_reply: {
      reply_type: "COMMENT_REPLY",
      comment_reply: { comment_id: commentId },
    },
    message_type: "TEXT",
    text: { body },
  });

export async function replyToComment(
  account: TTiktokAccount,
  comment: { id: string; postId: string },
  body: string
) {
  const { token, me } = as(account);
  await request("/business/comment/reply/create/", {
    token,
    body: {
      ...me,
      video_id: comment.postId,
      comment_id: comment.id,
      text: body,
    },
  });
}

/** Who wrote it and what: the event itself says neither for sure. */
export async function comment(
  account: TTiktokAccount,
  { id, postId }: { id: string; postId: string }
) {
  const { token, me } = as(account);
  const data = await request("/business/comment/list/", {
    token,
    query: { ...me, video_id: postId, comment_ids: [id] },
  });
  const row = list(data.comments).find((one) => one.comment_id === id);
  return row
    ? {
        text: text(row.text) ?? "",
        isOurs: row.owner === true,
        authorId: text(row.unique_identifier),
        username: text(row.username),
        name: text(row.display_name),
        picture: text(row.profile_image),
      }
    : null;
}

/** Its latest videos, or a single one of them. */
export async function posts(
  account: TTiktokAccount,
  id?: string
): Promise<Omit<TPost, "channelId">[]> {
  const { token, me } = as(account);
  const data = await request("/business/video/list/", {
    token,
    query: {
      ...me,
      fields: ["item_id", "caption", "thumbnail_url", "share_url"],
      ...(id ? { filters: { video_ids: [id] } } : { max_count: 20 }),
    },
  });
  return list(data.videos).map((row) => ({
    id: text(row.item_id) ?? "",
    url: text(row.share_url) ?? "",
    caption: (text(row.caption) ?? "").slice(0, 200),
    picture: text(row.thumbnail_url),
  }));
}

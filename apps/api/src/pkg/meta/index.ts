import { createHmac, timingSafeEqual } from "node:crypto";
import type { TNative, TPost } from "@palaloe/contracts";
import { env } from "$pkg/config";
import { accountOf, metaSecrets, metaVerifyToken } from "$pkg/connections";
import { sentId, storedId } from "./instagram-id";

/**
 * Meta's messaging APIs for Palaloe inbox, over plain fetch:
 *
 * - WhatsApp Cloud API: `POST graph.facebook.com/{version}/{phone-number-id}/messages`
 * - Instagram API: `POST {host}/{version}/{ig-id}/messages`. With Unified login, which
 *   new apps have, the host is graph.facebook.com; with Instagram Login, which older ones
 *   may be on, graph.instagram.com. Everything after it is the same.
 *
 * There can be several numbers and accounts, so every call says which one it is
 * `from`. One that is not connected throws a named error instead of reaching
 * Meta with an empty token. What it takes to connect one is in ./setup.
 */

const FACEBOOK_GRAPH = "https://graph.facebook.com";
export const INSTAGRAM_GRAPH = "https://graph.instagram.com";
const REQUEST_TIMEOUT_MS = 15_000;
/** A header sample can be a 16 MB video. */
const UPLOAD_TIMEOUT_MS = 120_000;

export class MetaApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: number,
    readonly subcode?: number
  ) {
    super(message);
    this.name = "MetaApiError";
  }
}

/** Whether WhatsApp templates can be submitted from this number, and synced. */
export const hasTemplates = (from: string) =>
  Boolean(accountOf("whatsapp", from)?.accountId);

/** `from`: which of our numbers, by its phone number ID. */
export function whatsappCredentials(from: string) {
  const keys = accountOf("whatsapp", from);
  if (!keys) throw new Error("This WhatsApp number is not connected");
  return { phoneNumberId: keys.phoneNumberId, token: keys.accessToken };
}

/** `from`: which of our accounts, by its professional account ID. */
function instagramCredentials(from: string) {
  const keys = accountOf("instagram", from);
  if (!keys) throw new Error("This Instagram account is not connected");
  return {
    accountId: keys.accountId,
    token: keys.accessToken,
    login: keys.login,
    /** Where that token is taken. */
    at: (path: string) => instagramUrl(keys.login, path),
  };
}

export const instagramUrl = (login: "unified" | undefined, path: string) =>
  `${login ? FACEBOOK_GRAPH : INSTAGRAM_GRAPH}/${env.META_GRAPH_API_VERSION}/${path}`;

export async function graphRequest(
  url: string,
  token: string,
  init: { method: "GET" | "POST" | "DELETE"; body?: unknown }
): Promise<Record<string, unknown>> {
  const isForm = init.body instanceof FormData;
  const res = await fetch(url, {
    method: init.method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init.body && !isForm ? { "Content-Type": "application/json" } : {}),
    },
    body: isForm
      ? (init.body as FormData)
      : init.body
        ? JSON.stringify(init.body)
        : undefined,
    signal: AbortSignal.timeout(
      isForm ? UPLOAD_TIMEOUT_MS : REQUEST_TIMEOUT_MS
    ),
  });
  const json = (await res.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;
  if (!res.ok) {
    const error = (json?.error ?? {}) as {
      message?: string;
      error_user_msg?: string;
      code?: number;
      error_subcode?: number;
    };
    // error_user_msg is the readable reason (a template's rejected wording),
    // message the generic one ("Invalid parameter").
    throw new MetaApiError(
      error.error_user_msg ||
        error.message ||
        `Meta answered HTTP ${res.status}`,
      res.status,
      error.code,
      error.error_subcode
    );
  }
  return json ?? {};
}

// ---------------------------------------------------------------------------
// WhatsApp
// ---------------------------------------------------------------------------

/**
 * Who a WhatsApp message goes to. The phone number when WhatsApp shared it,
 * else the business-scoped user ID (BSUID), which every webhook carries.
 */
export type TWhatsappRecipient = {
  phone?: string | null;
  userId?: string | null;
};

export function whatsappAddress(recipient: TWhatsappRecipient) {
  if (recipient.phone) return { to: `+${recipient.phone.replace(/^\+/, "")}` };
  if (recipient.userId) return { recipient: recipient.userId };
  throw new Error("A WhatsApp recipient needs a phone number or a user ID");
}

function whatsappMessagesUrl(phoneNumberId: string) {
  return `${FACEBOOK_GRAPH}/${env.META_GRAPH_API_VERSION}/${phoneNumberId}/messages`;
}

function firstMessageId(json: Record<string, unknown>): string | null {
  const messages = json.messages as { id?: string }[] | undefined;
  return messages?.[0]?.id ?? null;
}

/** Sends a text message; resolves to its `wamid`. */
export async function whatsappSendText(
  from: string,
  recipient: TWhatsappRecipient,
  body: string,
  replyToMessageId?: string | null
): Promise<string | null> {
  const { phoneNumberId, token } = whatsappCredentials(from);
  const json = await graphRequest(whatsappMessagesUrl(phoneNumberId), token, {
    method: "POST",
    body: {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      ...whatsappAddress(recipient),
      ...(replyToMessageId
        ? { context: { message_id: replyToMessageId } }
        : {}),
      type: "text",
      text: { preview_url: true, body },
    },
  });
  return firstMessageId(json);
}

export type TWhatsappMediaType = "image" | "document" | "video" | "audio";

/** Hands Meta a file to send; resolves to the media ID it goes by. */
export async function whatsappUploadMedia(
  from: string,
  file: Blob,
  mimeType: string
): Promise<string> {
  const { phoneNumberId, token } = whatsappCredentials(from);
  const form = new FormData();
  form.set("messaging_product", "whatsapp");
  form.set("type", mimeType);
  form.set("file", new Blob([file], { type: mimeType }), "file");
  const json = await graphRequest(
    graphUrl(`${encodeURIComponent(phoneNumberId)}/media`),
    token,
    { method: "POST", body: form }
  );
  if (typeof json.id !== "string") {
    throw new MetaApiError("Meta did not take the file", 502);
  }
  return json.id;
}

/** Sends an attachment, uploaded or by public link; resolves to its `wamid`. */
export async function whatsappSendMedia(
  from: string,
  recipient: TWhatsappRecipient,
  type: TWhatsappMediaType,
  file: { id: string } | { link: string },
  options: {
    caption?: string | null;
    filename?: string | null;
    replyToMessageId?: string | null;
    /** Plays as a voice message. */
    isVoice?: boolean;
  } = {}
): Promise<string | null> {
  const { phoneNumberId, token } = whatsappCredentials(from);
  const media: Record<string, string | boolean> = { ...file };
  if (options.isVoice) media.voice = true;
  // Audio carries no caption; only documents carry a file name.
  if (options.caption && type !== "audio") media.caption = options.caption;
  if (options.filename && type === "document")
    media.filename = options.filename;
  const json = await graphRequest(whatsappMessagesUrl(phoneNumberId), token, {
    method: "POST",
    body: {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      ...whatsappAddress(recipient),
      ...(options.replyToMessageId
        ? { context: { message_id: options.replyToMessageId } }
        : {}),
      type,
      [type]: media,
    },
  });
  return firstMessageId(json);
}

/** Contacts, a place, or answers to tap under a text. Meta has no polls. */
export async function whatsappSendNative(
  from: string,
  recipient: TWhatsappRecipient,
  native: Exclude<TNative, { type: "poll" }>,
  text: string,
  replyToMessageId?: string | null
): Promise<string | null> {
  const { phoneNumberId, token } = whatsappCredentials(from);
  const json = await graphRequest(whatsappMessagesUrl(phoneNumberId), token, {
    method: "POST",
    body: {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      ...whatsappAddress(recipient),
      ...(replyToMessageId
        ? { context: { message_id: replyToMessageId } }
        : {}),
      ...nativeBody(native, text),
    },
  });
  return firstMessageId(json);
}

function nativeBody(
  native: Exclude<TNative, { type: "poll" }>,
  text: string
): Record<string, unknown> {
  if (native.type === "contact") {
    return {
      type: "contacts",
      contacts: native.people.map(({ name, phone }) => ({
        name: { formatted_name: name, first_name: name },
        phones: [{ phone: `+${phone}`, wa_id: phone, type: "CELL" }],
      })),
    };
  }
  if (native.type === "location") {
    const { type: _, ...location } = native;
    return { type: "location", location };
  }
  return {
    type: "interactive",
    interactive: {
      type: "button",
      body: { text },
      action: {
        buttons: native.options.map((title, i) => ({
          type: "reply",
          reply: { id: `option-${i + 1}`, title },
        })),
      },
    },
  };
}

/**
 * "typing…" on the customer's phone, until the reply or for 25 seconds. It
 * marks what they wrote as read as well.
 */
export async function whatsappTyping(
  from: string,
  messageId: string
): Promise<void> {
  const { phoneNumberId, token } = whatsappCredentials(from);
  await graphRequest(whatsappMessagesUrl(phoneNumberId), token, {
    method: "POST",
    body: {
      messaging_product: "whatsapp",
      status: "read",
      message_id: messageId,
      typing_indicator: { type: "text" },
    },
  });
}

/** Blue ticks on `messageId` and every earlier message in the chat. */
export async function whatsappMarkRead(
  from: string,
  messageId: string
): Promise<void> {
  const { phoneNumberId, token } = whatsappCredentials(from);
  await graphRequest(whatsappMessagesUrl(phoneNumberId), token, {
    method: "POST",
    body: {
      messaging_product: "whatsapp",
      status: "read",
      message_id: messageId,
    },
  });
}

/** Reacts to a received message; an empty emoji removes the reaction. */
export async function whatsappSendReaction(
  from: string,
  recipient: TWhatsappRecipient,
  messageId: string,
  emoji: string
): Promise<void> {
  const { phoneNumberId, token } = whatsappCredentials(from);
  await graphRequest(whatsappMessagesUrl(phoneNumberId), token, {
    method: "POST",
    body: {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      ...whatsappAddress(recipient),
      type: "reaction",
      reaction: { message_id: messageId, emoji },
    },
  });
}

/**
 * Downloads a received attachment. Meta hands out a URL for the media ID that
 * expires after five minutes and needs the token, so it is resolved per call.
 */
export async function whatsappDownloadMedia(
  from: string,
  mediaId: string
): Promise<{
  body: ReadableStream<Uint8Array> | null;
  mimeType: string;
  size: number | null;
}> {
  const { token } = whatsappCredentials(from);
  const info = await graphRequest(
    `${FACEBOOK_GRAPH}/${env.META_GRAPH_API_VERSION}/${encodeURIComponent(mediaId)}`,
    token,
    { method: "GET" }
  );
  const url = typeof info.url === "string" ? info.url : null;
  if (!url) throw new MetaApiError("Meta returned no media URL", 502);
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) {
    throw new MetaApiError(
      `Media download answered HTTP ${res.status}`,
      res.status
    );
  }
  return {
    body: res.body,
    mimeType:
      (typeof info.mime_type === "string" && info.mime_type) ||
      res.headers.get("content-type") ||
      "application/octet-stream",
    size: typeof info.file_size === "number" ? info.file_size : null,
  };
}

/** Where Instagram keeps what was sent; its links are open for a while. */
const INSTAGRAM_FILES = /(^|\.)(fbsbx\.com|fbcdn\.net|cdninstagram\.com)$/;

export async function instagramFile(url: string): Promise<Response> {
  if (!INSTAGRAM_FILES.test(new URL(url).hostname)) {
    throw new Error("Not a file of Instagram's");
  }
  const res = await fetch(url, { signal: AbortSignal.timeout(60_000) });
  if (!res.ok) {
    throw new MetaApiError(`The file answered HTTP ${res.status}`, res.status);
  }
  return res;
}

// ---------------------------------------------------------------------------
// WhatsApp templates (WhatsApp Business Management API)
// ---------------------------------------------------------------------------

function whatsappAccount(from: string) {
  const { token } = whatsappCredentials(from);
  const accountId = accountOf("whatsapp", from)?.accountId;
  if (!accountId) {
    throw new Error("WhatsApp templates need the WhatsApp account's ID");
  }
  return { accountId, token };
}

export const graphUrl = (path: string) =>
  `${FACEBOOK_GRAPH}/${env.META_GRAPH_API_VERSION}/${path}`;

/** A template component as Meta's API spells it (HEADER, BODY, …). */
export type TWhatsappTemplateComponent = Record<string, unknown>;

/** Sends a template for review: `POST /{waba-id}/message_templates`. */
export async function whatsappCreateTemplate(
  from: string,
  template: {
    name: string;
    language: string;
    category: string;
    components: TWhatsappTemplateComponent[];
  }
): Promise<{ id: string | null; status: string | null }> {
  const { accountId, token } = whatsappAccount(from);
  const json = await graphRequest(
    graphUrl(`${encodeURIComponent(accountId)}/message_templates`),
    token,
    { method: "POST", body: template }
  );
  return {
    id: typeof json.id === "string" ? json.id : null,
    status: typeof json.status === "string" ? json.status : null,
  };
}

/** Replaces a rejected or paused template's components; Meta reviews it again. */
export async function whatsappEditTemplate(
  from: string,
  templateId: string,
  components: TWhatsappTemplateComponent[]
): Promise<void> {
  const { token } = whatsappAccount(from);
  await graphRequest(graphUrl(encodeURIComponent(templateId)), token, {
    method: "POST",
    body: { components },
  });
}

/** A template's review status and the components Meta holds for it. */
export async function whatsappGetTemplate(
  from: string,
  templateId: string
): Promise<{
  status: string | null;
  rejectedReason: string | null;
  components: TWhatsappTemplateComponent[];
}> {
  const { token } = whatsappAccount(from);
  const json = await graphRequest(
    `${graphUrl(encodeURIComponent(templateId))}?fields=name,status,rejected_reason,components`,
    token,
    { method: "GET" }
  );
  const reason =
    typeof json.rejected_reason === "string" ? json.rejected_reason : null;
  return {
    status: typeof json.status === "string" ? json.status : null,
    // Meta answers "NONE" for a template that was never rejected.
    rejectedReason: reason && reason !== "NONE" ? reason : null,
    components: Array.isArray(json.components)
      ? (json.components as TWhatsappTemplateComponent[])
      : [],
  };
}

/** Deletes one language of a template (`hsm_id` + `name`), not every language. */
export async function whatsappDeleteTemplate(
  from: string,
  name: string,
  templateId: string
): Promise<void> {
  const { accountId, token } = whatsappAccount(from);
  const query = new URLSearchParams({ hsm_id: templateId, name });
  await graphRequest(
    `${graphUrl(`${encodeURIComponent(accountId)}/message_templates`)}?${query}`,
    token,
    { method: "DELETE" }
  );
}

/** Sends an approved template; resolves to its `wamid`. */
export async function whatsappSendTemplate(
  from: string,
  recipient: TWhatsappRecipient,
  template: {
    name: string;
    language: string;
    components: TWhatsappTemplateComponent[];
  }
): Promise<string | null> {
  const { phoneNumberId, token } = whatsappCredentials(from);
  const json = await graphRequest(whatsappMessagesUrl(phoneNumberId), token, {
    method: "POST",
    body: {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      ...whatsappAddress(recipient),
      type: "template",
      template: {
        name: template.name,
        language: { code: template.language },
        ...(template.components.length > 0
          ? { components: template.components }
          : {}),
      },
    },
  });
  return firstMessageId(json);
}

export type TWhatsappQualityRating = "GREEN" | "YELLOW" | "RED" | "UNKNOWN";

/** The number's quality rating; UNKNOWN when Meta does not say or cannot be asked. */
export async function whatsappQualityRating(
  from: string
): Promise<TWhatsappQualityRating> {
  try {
    const { phoneNumberId, token } = whatsappCredentials(from);
    const json = await graphRequest(
      `${graphUrl(encodeURIComponent(phoneNumberId))}?fields=quality_rating`,
      token,
      { method: "GET" }
    );
    const rating = String(json.quality_rating ?? "").toUpperCase();
    return rating === "GREEN" || rating === "YELLOW" || rating === "RED"
      ? rating
      : "UNKNOWN";
  } catch {
    return "UNKNOWN";
  }
}

/** File types Meta's Resumable Upload API takes. */
export const META_UPLOAD_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "video/mp4",
  "application/pdf",
] as const;
export type TMetaUploadMimeType = (typeof META_UPLOAD_MIME_TYPES)[number];

export const canUploadSamples = (from: string) =>
  Boolean(accountOf("whatsapp", from)?.appId);

/**
 * Uploads a sample file through the Resumable Upload API and resolves to its
 * handle, which a media header's `example.header_handle` needs for review.
 * The token travels in the Authorization header, never in the URL.
 */
export async function metaUploadSample(
  from: string,
  bytes: Uint8Array,
  mimeType: TMetaUploadMimeType,
  fileName: string
): Promise<string> {
  const { token } = whatsappCredentials(from);
  const appId = accountOf("whatsapp", from)?.appId;
  if (!appId) throw new Error("Meta uploads need the Meta app's ID");
  const query = new URLSearchParams({
    file_name: fileName,
    file_length: String(bytes.byteLength),
    file_type: mimeType,
  });
  const session = await graphRequest(
    `${graphUrl(`${encodeURIComponent(appId)}/uploads`)}?${query}`,
    token,
    { method: "POST" }
  );
  const sessionId = typeof session.id === "string" ? session.id : null;
  if (!sessionId?.startsWith("upload:")) {
    throw new MetaApiError("Meta did not open an upload session", 502);
  }

  const res = await fetch(graphUrl(sessionId), {
    method: "POST",
    headers: { Authorization: `OAuth ${token}`, file_offset: "0" },
    body: bytes,
    signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
  });
  const json = (await res.json().catch(() => null)) as {
    h?: unknown;
    error?: { message?: string; code?: number };
  } | null;
  if (!res.ok || typeof json?.h !== "string") {
    throw new MetaApiError(
      json?.error?.message ?? `Meta answered HTTP ${res.status}`,
      res.ok ? 502 : res.status,
      json?.error?.code
    );
  }
  return json.h;
}

// ---------------------------------------------------------------------------
// Instagram
// ---------------------------------------------------------------------------

const NO_SUCH_MESSAGE = 2_534_002;

/**
 * Does something about a message, by the ID Meta is known to take for it. Nothing
 * says that it stays that one, so when it knows no such message the other is tried.
 */
async function byEitherId<T>(
  ids: [string, string],
  ask: (id: string) => Promise<T>
): Promise<T> {
  try {
    return await ask(ids[0]);
  } catch (error) {
    const isUnknown =
      error instanceof MetaApiError &&
      (error.subcode === NO_SUCH_MESSAGE ||
        /message id is invalid/i.test(error.message));
    if (!isUnknown || ids[0] === ids[1]) throw error;
    return ask(ids[1]);
  }
}

const answeredId = (json: Record<string, unknown>) =>
  typeof json.message_id === "string" ? storedId(json.message_id) : null;

/** Sends a DM to an Instagram-scoped user ID; resolves to its `mid`. */
export async function instagramSendText(
  from: string,
  igsid: string,
  text: string,
  replyToMessageId?: string | null
): Promise<string | null> {
  const { accountId, token, at } = instagramCredentials(from);
  const send = (quoted?: string) =>
    graphRequest(at(`${accountId}/messages`), token, {
      method: "POST",
      body: {
        recipient: { id: igsid },
        message: { text },
        ...(quoted ? { reply_to: { mid: quoted } } : {}),
      },
    });
  return answeredId(
    replyToMessageId
      ? await byEitherId([replyToMessageId, sentId(replyToMessageId)], send)
      : await send()
  );
}

/** Writes to whoever commented: once for each comment, within a week. */
export async function instagramAnswerComment(
  from: string,
  commentId: string,
  text: string
): Promise<{ igsid: string | null; messageId: string | null }> {
  const { accountId, token, at } = instagramCredentials(from);
  const json = await graphRequest(at(`${accountId}/messages`), token, {
    method: "POST",
    body: { recipient: { comment_id: commentId }, message: { text } },
  });
  return {
    igsid: typeof json.recipient_id === "string" ? json.recipient_id : null,
    messageId: answeredId(json),
  };
}

/** Under the comment, for everyone to read. */
export async function instagramReplyToComment(
  from: string,
  commentId: string,
  message: string
): Promise<void> {
  const { token, at } = instagramCredentials(from);
  await graphRequest(at(`${encodeURIComponent(commentId)}/replies`), token, {
    method: "POST",
    body: { message },
  });
}

/** The latest posts, or the one with that ID. */
export async function instagramPosts(
  from: string,
  id?: string
): Promise<Omit<TPost, "channelId">[]> {
  const { accountId, token, at } = instagramCredentials(from);
  const query = new URLSearchParams({
    fields: "id,caption,media_type,media_url,thumbnail_url,permalink",
    ...(id ? {} : { limit: "24" }),
  });
  const json = await graphRequest(
    at(`${id ? encodeURIComponent(id) : `${accountId}/media`}?${query}`),
    token,
    { method: "GET" }
  );
  const rows = (id ? [json] : (json.data ?? [])) as Record<string, unknown>[];
  const text = (value: unknown) => (typeof value === "string" ? value : "");
  return rows.map((row) => ({
    id: text(row.id),
    url: text(row.permalink),
    caption: text(row.caption).slice(0, 200),
    // A video's own address is the video.
    picture:
      text(row.thumbnail_url) ||
      (row.media_type === "VIDEO" ? "" : text(row.media_url)) ||
      null,
  }));
}

export type TInstagramAttachmentType = "image" | "video" | "audio" | "file";

/** Sends one attachment by public URL; Instagram attachments have no caption. */
export async function instagramSendAttachment(
  from: string,
  igsid: string,
  type: TInstagramAttachmentType,
  url: string
): Promise<string | null> {
  const { accountId, token, at } = instagramCredentials(from);
  const json = await graphRequest(at(`${accountId}/messages`), token, {
    method: "POST",
    body: {
      recipient: { id: igsid },
      message: { attachment: { type, payload: { url } } },
    },
  });
  return answeredId(json);
}

/**
 * Name and username of someone who messaged the account, and who of us two follows
 * the other (User Profile API, `GET {host}/{version}/{igsid}`). Only allowed once
 * they have sent us a message; the picture's address stops working within days.
 */
export async function instagramUserProfile(
  from: string,
  igsid: string
): Promise<{
  name: string | null;
  username: string | null;
  picture: string | null;
  /** They follow us, and we follow them. */
  follows: { us: boolean; them: boolean };
}> {
  const { token, at } = instagramCredentials(from);
  const json = await graphRequest(
    at(
      `${encodeURIComponent(igsid)}?fields=name,username,profile_pic,is_user_follow_business,is_business_follow_user`
    ),
    token,
    { method: "GET" }
  );
  return {
    name: typeof json.name === "string" && json.name ? json.name : null,
    username:
      typeof json.username === "string" && json.username ? json.username : null,
    picture:
      typeof json.profile_pic === "string" && json.profile_pic
        ? json.profile_pic
        : null,
    follows: {
      us: json.is_user_follow_business === true,
      them: json.is_business_follow_user === true,
    },
  };
}

/** "typing…" in their Instagram, until the message or for a little while. */
export async function instagramTyping(
  from: string,
  igsid: string
): Promise<void> {
  const { accountId, token, at } = instagramCredentials(from);
  await graphRequest(at(`${accountId}/messages`), token, {
    method: "POST",
    body: { recipient: { id: igsid }, sender_action: "typing_on" },
  });
}

/** Reacts to a message; an empty emoji removes our reaction. */
export async function instagramSendReaction(
  from: string,
  igsid: string,
  stored: string,
  emoji: string
): Promise<void> {
  const { accountId, token, login, at } = instagramCredentials(from);
  const sent = sentId(stored);
  await byEitherId(login ? [sent, stored] : [stored, sent], (id) =>
    graphRequest(at(`${accountId}/messages`), token, {
      method: "POST",
      body: {
        recipient: { id: igsid },
        sender_action: emoji ? "react" : "unreact",
        payload: { message_id: id, ...(emoji ? { reaction: emoji } : {}) },
      },
    })
  );
}

// ---------------------------------------------------------------------------
// Webhooks
// ---------------------------------------------------------------------------

/** Whether anything Meta sends could be checked: there is a secret to do it with. */
export const isMetaWebhookConfigured = () => metaSecrets().length > 0;

function sameString(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

/** The GET handshake: the verify token pasted into the App Dashboard. */
export function isValidVerifyToken(token: string | undefined): boolean {
  const expected = metaVerifyToken();
  return Boolean(expected && token && sameString(token, expected));
}

/**
 * `X-Hub-Signature-256: sha256=<hex>`, an HMAC-SHA256 of the raw body with the
 * app secret. Any secret we hold may have signed it (see metaSecrets).
 */
export function isValidMetaSignature(
  rawBody: string,
  header: string | undefined
): boolean {
  if (!header?.startsWith("sha256=")) return false;
  const received = header.slice("sha256=".length).trim().toLowerCase();
  return metaSecrets().some((secret) =>
    sameString(
      createHmac("sha256", secret).update(rawBody, "utf8").digest("hex"),
      received
    )
  );
}

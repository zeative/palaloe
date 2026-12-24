import { createHmac, timingSafeEqual } from "node:crypto";
import {
  env,
  isInstagramConfigured,
  isWhatsappConfigured,
  isWhatsappTemplatesConfigured,
} from "$pkg/config";

/**
 * Meta's messaging APIs for Palaloe inbox, over plain fetch:
 *
 * - WhatsApp Cloud API: `POST graph.facebook.com/{version}/{phone-number-id}/messages`
 * - Instagram API with Instagram Login: `POST graph.instagram.com/{version}/{ig-id}/messages`
 *
 * Optional like every $pkg integration: a call on an unconfigured channel
 * throws a named error instead of reaching Meta with an empty token. Tokens
 * come from the environment and never leave this file.
 */

const FACEBOOK_GRAPH = "https://graph.facebook.com";
const INSTAGRAM_GRAPH = "https://graph.instagram.com";
const REQUEST_TIMEOUT_MS = 15_000;
/** A header sample can be a 16 MB video. */
const UPLOAD_TIMEOUT_MS = 120_000;

export class MetaApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: number
  ) {
    super(message);
    this.name = "MetaApiError";
  }
}

export {
  isInstagramConfigured,
  isWhatsappConfigured,
  isWhatsappTemplatesConfigured,
};

function whatsappCredentials() {
  if (!isWhatsappConfigured()) {
    throw new Error(
      "WhatsApp is not configured — set WHATSAPP_PHONE_NUMBER_ID and WHATSAPP_ACCESS_TOKEN"
    );
  }
  return {
    phoneNumberId: env.WHATSAPP_PHONE_NUMBER_ID as string,
    token: env.WHATSAPP_ACCESS_TOKEN as string,
  };
}

function instagramCredentials() {
  if (!isInstagramConfigured()) {
    throw new Error(
      "Instagram is not configured — set INSTAGRAM_ACCOUNT_ID and INSTAGRAM_ACCESS_TOKEN"
    );
  }
  return {
    accountId: env.INSTAGRAM_ACCOUNT_ID as string,
    token: env.INSTAGRAM_ACCESS_TOKEN as string,
  };
}

async function graphRequest(
  url: string,
  token: string,
  init: { method: "GET" | "POST" | "DELETE"; body?: unknown }
): Promise<Record<string, unknown>> {
  const res = await fetch(url, {
    method: init.method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init.body ? { "Content-Type": "application/json" } : {}),
    },
    body: init.body ? JSON.stringify(init.body) : undefined,
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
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
    };
    // error_user_msg is the readable reason (a template's rejected wording),
    // message the generic one ("Invalid parameter").
    throw new MetaApiError(
      error.error_user_msg ||
        error.message ||
        `Meta answered HTTP ${res.status}`,
      res.status,
      error.code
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

function whatsappAddress(recipient: TWhatsappRecipient) {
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
  recipient: TWhatsappRecipient,
  body: string,
  replyToMessageId?: string | null
): Promise<string | null> {
  const { phoneNumberId, token } = whatsappCredentials();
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

/** Sends an attachment by public link; resolves to its `wamid`. */
export async function whatsappSendMedia(
  recipient: TWhatsappRecipient,
  type: TWhatsappMediaType,
  link: string,
  options: {
    caption?: string | null;
    filename?: string | null;
    replyToMessageId?: string | null;
  } = {}
): Promise<string | null> {
  const { phoneNumberId, token } = whatsappCredentials();
  const media: Record<string, string> = { link };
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

/** Blue ticks on `messageId` and every earlier message in the chat. */
export async function whatsappMarkRead(messageId: string): Promise<void> {
  const { phoneNumberId, token } = whatsappCredentials();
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
  recipient: TWhatsappRecipient,
  messageId: string,
  emoji: string
): Promise<void> {
  const { phoneNumberId, token } = whatsappCredentials();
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
export async function whatsappDownloadMedia(mediaId: string): Promise<{
  body: ReadableStream<Uint8Array> | null;
  mimeType: string;
  size: number | null;
}> {
  const { token } = whatsappCredentials();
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

// ---------------------------------------------------------------------------
// WhatsApp templates (WhatsApp Business Management API)
// ---------------------------------------------------------------------------

function whatsappAccount() {
  const { token } = whatsappCredentials();
  if (!env.WHATSAPP_BUSINESS_ACCOUNT_ID) {
    throw new Error(
      "WhatsApp templates are not configured — set WHATSAPP_BUSINESS_ACCOUNT_ID"
    );
  }
  return { accountId: env.WHATSAPP_BUSINESS_ACCOUNT_ID, token };
}

const graphUrl = (path: string) =>
  `${FACEBOOK_GRAPH}/${env.META_GRAPH_API_VERSION}/${path}`;

/** A template component as Meta's API spells it (HEADER, BODY, …). */
export type TWhatsappTemplateComponent = Record<string, unknown>;

/** Sends a template for review: `POST /{waba-id}/message_templates`. */
export async function whatsappCreateTemplate(template: {
  name: string;
  language: string;
  category: string;
  components: TWhatsappTemplateComponent[];
}): Promise<{ id: string | null; status: string | null }> {
  const { accountId, token } = whatsappAccount();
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
  templateId: string,
  components: TWhatsappTemplateComponent[]
): Promise<void> {
  const { token } = whatsappAccount();
  await graphRequest(graphUrl(encodeURIComponent(templateId)), token, {
    method: "POST",
    body: { components },
  });
}

/** A template's review status and the components Meta holds for it. */
export async function whatsappGetTemplate(templateId: string): Promise<{
  status: string | null;
  rejectedReason: string | null;
  components: TWhatsappTemplateComponent[];
}> {
  const { token } = whatsappAccount();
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
  name: string,
  templateId: string
): Promise<void> {
  const { accountId, token } = whatsappAccount();
  const query = new URLSearchParams({ hsm_id: templateId, name });
  await graphRequest(
    `${graphUrl(`${encodeURIComponent(accountId)}/message_templates`)}?${query}`,
    token,
    { method: "DELETE" }
  );
}

/** Sends an approved template; resolves to its `wamid`. */
export async function whatsappSendTemplate(
  recipient: TWhatsappRecipient,
  template: {
    name: string;
    language: string;
    components: TWhatsappTemplateComponent[];
  }
): Promise<string | null> {
  const { phoneNumberId, token } = whatsappCredentials();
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
export async function whatsappQualityRating(): Promise<TWhatsappQualityRating> {
  try {
    const { phoneNumberId, token } = whatsappCredentials();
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

export const isMetaUploadConfigured = () =>
  isWhatsappConfigured() && Boolean(env.META_APP_ID);

/**
 * Uploads a sample file through the Resumable Upload API and resolves to its
 * handle, which a media header's `example.header_handle` needs for review.
 * The token travels in the Authorization header, never in the URL.
 */
export async function metaUploadSample(
  bytes: Uint8Array,
  mimeType: TMetaUploadMimeType,
  fileName: string
): Promise<string> {
  const { token } = whatsappCredentials();
  if (!env.META_APP_ID) {
    throw new Error("Meta uploads are not configured — set META_APP_ID");
  }
  const query = new URLSearchParams({
    file_name: fileName,
    file_length: String(bytes.byteLength),
    file_type: mimeType,
  });
  const session = await graphRequest(
    `${graphUrl(`${encodeURIComponent(env.META_APP_ID)}/uploads`)}?${query}`,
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

function instagramMessagesUrl(accountId: string) {
  return `${INSTAGRAM_GRAPH}/${env.META_GRAPH_API_VERSION}/${accountId}/messages`;
}

/** Sends a DM to an Instagram-scoped user ID; resolves to its `mid`. */
export async function instagramSendText(
  igsid: string,
  text: string,
  replyToMessageId?: string | null
): Promise<string | null> {
  const { accountId, token } = instagramCredentials();
  const json = await graphRequest(instagramMessagesUrl(accountId), token, {
    method: "POST",
    body: {
      recipient: { id: igsid },
      message: { text },
      ...(replyToMessageId ? { reply_to: { mid: replyToMessageId } } : {}),
    },
  });
  return typeof json.message_id === "string" ? json.message_id : null;
}

export type TInstagramAttachmentType = "image" | "video" | "audio" | "file";

/** Sends one attachment by public URL; Instagram attachments have no caption. */
export async function instagramSendAttachment(
  igsid: string,
  type: TInstagramAttachmentType,
  url: string
): Promise<string | null> {
  const { accountId, token } = instagramCredentials();
  const json = await graphRequest(instagramMessagesUrl(accountId), token, {
    method: "POST",
    body: {
      recipient: { id: igsid },
      message: { attachment: { type, payload: { url } } },
    },
  });
  return typeof json.message_id === "string" ? json.message_id : null;
}

/**
 * Name and username of someone who messaged the account (User Profile API,
 * `GET graph.instagram.com/{version}/{igsid}`). Only allowed once they have
 * sent us a message; the picture URL expires within days, so it is not kept.
 */
export async function instagramUserProfile(
  igsid: string
): Promise<{ name: string | null; username: string | null }> {
  const { token } = instagramCredentials();
  const json = await graphRequest(
    `${INSTAGRAM_GRAPH}/${env.META_GRAPH_API_VERSION}/${encodeURIComponent(igsid)}?fields=name,username`,
    token,
    { method: "GET" }
  );
  return {
    name: typeof json.name === "string" && json.name ? json.name : null,
    username:
      typeof json.username === "string" && json.username ? json.username : null,
  };
}

/** Reacts to a message; an empty emoji removes our reaction. */
export async function instagramSendReaction(
  igsid: string,
  messageId: string,
  emoji: string
): Promise<void> {
  const { accountId, token } = instagramCredentials();
  await graphRequest(instagramMessagesUrl(accountId), token, {
    method: "POST",
    body: {
      recipient: { id: igsid },
      sender_action: emoji ? "react" : "unreact",
      payload: emoji
        ? { message_id: messageId, reaction: emoji }
        : { message_id: messageId },
    },
  });
}

// ---------------------------------------------------------------------------
// Webhooks
// ---------------------------------------------------------------------------

/** Whether the webhook can be verified at all: a token and a secret exist. */
export function isMetaWebhookConfigured(): boolean {
  return Boolean(
    env.META_WEBHOOK_VERIFY_TOKEN &&
      (env.META_APP_SECRET || env.INSTAGRAM_APP_SECRET)
  );
}

function sameString(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

/** The GET handshake: the verify token typed into the App Dashboard. */
export function isValidVerifyToken(token: string | undefined): boolean {
  if (!env.META_WEBHOOK_VERIFY_TOKEN || !token) return false;
  return sameString(token, env.META_WEBHOOK_VERIFY_TOKEN);
}

/**
 * `X-Hub-Signature-256: sha256=<hex>`, an HMAC-SHA256 of the raw body with the
 * app secret. WhatsApp signs with the Meta app secret; an Instagram Login app
 * may sign with its own Instagram app secret, so either configured secret is
 * accepted.
 */
export function isValidMetaSignature(
  rawBody: string,
  header: string | undefined
): boolean {
  if (!header?.startsWith("sha256=")) return false;
  const received = header.slice("sha256=".length).trim().toLowerCase();
  const secrets = [env.META_APP_SECRET, env.INSTAGRAM_APP_SECRET].filter(
    (secret): secret is string => Boolean(secret)
  );
  return secrets.some((secret) =>
    sameString(
      createHmac("sha256", secret).update(rawBody, "utf8").digest("hex"),
      received
    )
  );
}

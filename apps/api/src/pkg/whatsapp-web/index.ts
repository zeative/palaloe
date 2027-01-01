import { createHmac, timingSafeEqual } from "node:crypto";
import { unlink as removeFile } from "node:fs/promises";
import path from "node:path";
import { connectionBehind, type TNative } from "@palaloe/contracts";
import { accountOf } from "$pkg/connections";
import * as Storage from "$pkg/storage";
import * as Engine from "./engine";

/**
 * WhatsApp for numbers linked by their QR code, through the engine beside us.
 * Calls name a number as its channel does ("web:6281234567890").
 */

export { isAvailable, isRunning, listenForCalls, start, stop } from "./engine";

const TIMEOUT_MS = 30_000;
/** A video goes through the engine on its way out. */
const MEDIA_TIMEOUT_MS = 120_000;
/** Bigger ones are for the phone: a customer decides what they send. */
const MAX_FILE_BYTES = 100 * 1024 * 1024;

export class WhatsappWebError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string
  ) {
    super(message);
    this.name = "WhatsappWebError";
  }
}

/** WhatsApp lets this number answer, and start no new chats for a while. */
export const NO_NEW_CHATS = "WA_REACHOUT_TIMELOCK";
/** Nobody is on WhatsApp under that number. */
export const NOT_THERE = "INVALID_JID";

/** The engine's codes, in words for whoever is answering a customer. */
const IN_WORDS: Record<string, string> = {
  [NO_NEW_CHATS]:
    "WhatsApp keeps this number from starting new chats for now. They have to write first.",
  [NOT_THERE]: "This number is not on WhatsApp",
  DEVICE_NOT_READY: "This number is signed out. Link it again in Connections.",
  DEVICE_NOT_FOUND: "This number is signed out. Link it again in Connections.",
};

type TAnswer = { code?: string; message?: string; results?: unknown };

export async function call<T>(
  method: "GET" | "POST" | "DELETE",
  at: string,
  options: {
    deviceId?: string;
    body?: object | FormData;
    timeout?: number;
  } = {}
): Promise<T> {
  const engine = await Engine.start().catch(() => {
    throw new WhatsappWebError("WhatsApp is starting. Try again.", 503);
  });
  const { body, deviceId } = options;
  const isForm = body instanceof FormData;
  let response: Response;
  try {
    response = await fetch(`${engine.base}${at}`, {
      method,
      headers: {
        Authorization: engine.authorization,
        ...(deviceId ? { "X-Device-Id": deviceId } : {}),
        ...(body && !isForm ? { "Content-Type": "application/json" } : {}),
      },
      body: isForm ? body : body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(options.timeout ?? TIMEOUT_MS),
    });
  } catch {
    throw new WhatsappWebError("WhatsApp did not answer in time", 504);
  }
  const answer = (await response.json().catch(() => ({}))) as TAnswer;
  if (!response.ok) {
    throw new WhatsappWebError(
      IN_WORDS[answer.code ?? ""] ??
        answer.message ??
        `HTTP ${response.status}`,
      response.status,
      answer.code
    );
  }
  return answer.results as T;
}

// --- Numbers ------------------------------------------------------------------

export function deviceOf(from: string): { deviceId: string; phone: string } {
  const behind = connectionBehind({
    type: "WHATSAPP",
    externalChannelId: from,
  });
  const keys = behind && accountOf("whatsapp-web", behind.account);
  if (!keys) throw new WhatsappWebError("This number is not linked", 409);
  return keys;
}

/**
 * Two of our own numbers can be in one chat, and then both see a message under
 * the same ID. With the number in front, each copy is told apart.
 */
export const messageKey = (phone: string, id: string) => `${phone}:${id}`;
const rawId = (key: string) => key.slice(key.indexOf(":") + 1);

const encoded = encodeURIComponent;

type TSent = { message_id?: string };
const keyOf = (phone: string, sent: TSent) =>
  sent.message_id ? messageKey(phone, sent.message_id) : null;

export async function sendText(
  from: string,
  to: string,
  text: string,
  options: { quoted?: string | null } = {}
): Promise<string | null> {
  const { deviceId, phone } = deviceOf(from);
  const sent = await call<TSent>("POST", "/send/message", {
    deviceId,
    body: {
      phone: to,
      message: text,
      ...(options.quoted ? { reply_message_id: rawId(options.quoted) } : {}),
    },
  });
  return keyOf(phone, sent);
}

const MEDIA_ROUTE = {
  image: "image",
  video: "video",
  audio: "audio",
  document: "file",
} as const;

export async function sendMedia(
  from: string,
  to: string,
  media: {
    type: keyof typeof MEDIA_ROUTE;
    url: string;
    filename?: string | null;
    mimeType?: string | null;
  },
  options: { caption: string; quoted?: string | null; isVoice?: boolean }
): Promise<string | null> {
  const { deviceId, phone } = deviceOf(from);
  const route = MEDIA_ROUTE[media.type];
  // The picture a video shows before it plays is made with it. Our image has a
  // small one; elsewhere it has to be installed.
  if (media.type === "video" && !Bun.which("ffmpeg")) {
    throw new WhatsappWebError(
      "Sending a video takes ffmpeg on the server",
      422
    );
  }
  const form = new FormData();
  form.set("phone", to);
  if (options.quoted) form.set("reply_message_id", rawId(options.quoted));
  if (options.isVoice) form.set("ptt", "true");
  // Audio has no caption: the text goes after it.
  const spoken = media.type === "audio";
  if (options.caption && !spoken) form.set("caption", options.caption);
  // One on this server is handed over as it is. A document always is: by its
  // address it would arrive under the bucket's random name.
  const here = Storage.local(media.url);
  if (here || media.type === "document") {
    const bytes = await Storage.read(media.url, MAX_FILE_BYTES).catch(() => {
      throw new WhatsappWebError("The file could not be read", 422);
    });
    const type = media.mimeType || here?.type;
    form.set(
      route,
      new Blob([bytes], { type }),
      media.filename ?? path.basename(media.url)
    );
  } else {
    form.set(`${route}_url`, media.url);
  }
  const sent = await call<TSent>("POST", `/send/${route}`, {
    deviceId,
    body: form,
    timeout: MEDIA_TIMEOUT_MS,
  });
  if (spoken && options.caption) await sendText(from, to, options.caption);
  return keyOf(phone, sent);
}

/** Contacts, a place or a poll. WhatsApp shows buttons only through Meta. */
export async function sendNative(
  from: string,
  to: string,
  native: TNative
): Promise<string | null> {
  const { deviceId, phone } = deviceOf(from);
  const send = async (at: string, body: object) =>
    keyOf(
      phone,
      await call<TSent>("POST", at, { deviceId, body: { phone: to, ...body } })
    );
  if (native.type === "contact") {
    // One card a message, in the order they were picked.
    let last: string | null = null;
    for (const person of native.people) {
      last = await send("/send/contact", {
        contact_name: person.name,
        contact_phone: person.phone,
      });
    }
    return last;
  }
  if (native.type === "location") {
    return send("/send/location", {
      latitude: String(native.latitude),
      longitude: String(native.longitude),
      name: native.name,
      address: native.address,
    });
  }
  if (native.type === "poll") {
    return send("/send/poll", {
      question: native.question,
      options: native.options,
      max_answer: native.isMultiple ? native.options.length : 1,
    });
  }
  throw new WhatsappWebError("Buttons only go out through Meta", 422);
}

/** Changes a text we sent, on the customer's phone too. */
export async function editText(
  from: string,
  to: string,
  message: string,
  text: string
): Promise<void> {
  await call("POST", `/message/${encoded(rawId(message))}/update`, {
    deviceId: deviceOf(from).deviceId,
    body: { phone: to, message: text },
  });
}

/** Takes back what we sent, for everyone. */
export async function takeBack(
  from: string,
  to: string,
  message: string
): Promise<void> {
  await call("POST", `/message/${encoded(rawId(message))}/revoke`, {
    deviceId: deviceOf(from).deviceId,
    body: { phone: to },
  });
}

export async function typing(from: string, to: string): Promise<void> {
  await call("POST", "/send/chat-presence", {
    deviceId: deviceOf(from).deviceId,
    body: { phone: to, action: "start" },
  });
}

export async function react(
  from: string,
  to: string,
  message: string,
  emoji: string
): Promise<void> {
  await call("POST", `/message/${encoded(rawId(message))}/reaction`, {
    deviceId: deviceOf(from).deviceId,
    body: { phone: to, emoji },
  });
}

export async function markRead(
  from: string,
  to: string,
  message: string
): Promise<void> {
  await call("POST", `/message/${encoded(rawId(message))}/read`, {
    deviceId: deviceOf(from).deviceId,
    body: { phone: to },
  });
}

/**
 * A received file, fetched from WhatsApp now, and passed on a piece at a time.
 * Its copy here goes with the last one.
 */
export async function downloadMedia(
  from: string,
  chat: string,
  message: string
): Promise<{
  body: ReadableStream<Uint8Array> | null;
  mimeType: string;
  size: number | null;
}> {
  const query = new URLSearchParams({ phone: chat });
  const { file_path: at } = await call<{ file_path: string }>(
    "GET",
    `/message/${encoded(rawId(message))}/download?${query}`,
    { deviceId: deviceOf(from).deviceId, timeout: MEDIA_TIMEOUT_MS }
  );
  const file = path.resolve(Engine.folder, at);
  if (!file.startsWith(`${Engine.folder}${path.sep}`)) {
    throw new WhatsappWebError("The file is not where it should be", 502);
  }
  const stored = Bun.file(file);
  const drop = () => removeFile(file).catch(() => undefined);
  const { size } = await stored.stat();
  if (size > MAX_FILE_BYTES) {
    await drop();
    throw new WhatsappWebError(
      "This file is too big: open it on the phone",
      422
    );
  }
  const reader = stored.stream().getReader();
  return {
    body: new ReadableStream<Uint8Array>({
      async pull(controller) {
        const { done, value } = await reader.read();
        if (value) controller.enqueue(value);
        if (!done) return;
        await drop();
        controller.close();
      },
      async cancel() {
        await reader.cancel();
        await drop();
      },
    }),
    mimeType: stored.type || "application/octet-stream",
    size,
  };
}

// --- Linking one ----------------------------------------------------------------

export async function addDevice(deviceId: string): Promise<void> {
  await call("POST", "/devices", { body: { device_id: deviceId } });
}

/** A fresh QR code as an image, and how long it can be scanned. */
export async function qrCode(
  deviceId: string
): Promise<{ image: string; seconds: number }> {
  const { qr_link: link, qr_duration: seconds } = await call<{
    qr_link: string;
    qr_duration: number;
  }>("GET", `/devices/${encoded(deviceId)}/login`);
  const engine = await Engine.start();
  // Its address is as the engine sees itself; only the path is of use.
  const png = await fetch(`${engine.base}${new URL(link).pathname}`, {
    headers: { Authorization: engine.authorization },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!png.ok) throw new WhatsappWebError("There is no QR code yet", 502);
  const bytes = Buffer.from(await png.arrayBuffer());
  return {
    image: `data:image/png;base64,${bytes.toString("base64")}`,
    seconds,
  };
}

/** What to type on the phone instead of scanning, "ABCD-1234". */
export async function pairCode(
  deviceId: string,
  phone: string
): Promise<string> {
  const { pair_code: code } = await call<{ pair_code: string }>(
    "POST",
    `/devices/${encoded(deviceId)}/login/code`,
    { body: { phone } }
  );
  return code;
}

/** Whose number it became, or null while nobody has said yes. */
export async function linkedAs(deviceId: string): Promise<string | null> {
  const status = await call<{ is_logged_in: boolean; jid: string }>(
    "GET",
    `/devices/${encoded(deviceId)}/status`
  );
  return status.is_logged_in ? phoneOf(status.jid) : null;
}

/** The names on the accounts, as their phones have them, by device. */
export async function displayNames(): Promise<Map<string, string>> {
  const { data } = await call<{
    data: { id: string; display_name?: string }[];
  }>("GET", "/devices");
  return new Map(
    data.flatMap(({ id, display_name: name }) =>
      name?.trim() ? [[id, name.trim()]] : []
    )
  );
}

/** Signs the number out, and forgets it. */
export async function unlink(deviceId: string): Promise<void> {
  try {
    await call("DELETE", `/devices/${encoded(deviceId)}`);
  } catch (error) {
    if (!(error instanceof WhatsappWebError) || error.status !== 404) {
      throw error;
    }
  }
}

/** Where someone is written to who has no chat with us yet. */
export const addressOf = (phone: string) => `${phone}@s.whatsapp.net`;

/** "6281234567890:12@s.whatsapp.net" is 6281234567890; a hidden number, null. */
export function phoneOf(jid: string | null | undefined): string | null {
  const [, digits] =
    /^(\d{7,15})(?::\d+)?@s\.whatsapp\.net$/.exec(jid ?? "") ?? [];
  return digits ?? null;
}

/** Everyone saved by name on the phone, with their number. */
export async function phoneBook(
  from: string
): Promise<{ phone: string; name: string }[]> {
  const { data } = await call<{
    data: { jid: string; full_name?: string; first_name?: string }[] | null;
  }>("GET", "/user/my/contacts/detailed", {
    deviceId: deviceOf(from).deviceId,
  });
  return (data ?? []).flatMap(({ jid, full_name, first_name }) => {
    const phone = phoneOf(jid);
    const name = (full_name || first_name)?.trim();
    return phone && name ? [{ phone, name }] : [];
  });
}

/** "120363025982934543@g.us" is a group. */
export const isGroup = (chat: string) => chat.endsWith("@g.us");

/** What a group is called; WhatsApp is asked for it. */
export async function groupName(
  from: string,
  group: string
): Promise<string | null> {
  const query = new URLSearchParams({ group_id: group });
  const { name } = await call<{ name?: string }>(
    "GET",
    `/group/info?${query}`,
    { deviceId: deviceOf(from).deviceId, timeout: 5_000 }
  );
  return name?.trim() || null;
}

/**
 * Where a person's or a group's picture is, for a few days. Null when they have
 * none; undefined when they keep it from this number.
 */
export async function pictureUrl(
  from: string,
  chat: string
): Promise<string | null | undefined> {
  const query = new URLSearchParams({ phone: chat });
  try {
    const { url } = await call<{ url?: string }>(
      "GET",
      `/user/avatar?${query}`,
      { deviceId: deviceOf(from).deviceId }
    );
    return url || null;
  } catch (error) {
    const code = error instanceof WhatsappWebError ? error.code : null;
    if (code === "AVATAR_NOT_SET") return null;
    if (code === "AVATAR_HIDDEN") return undefined;
    throw error;
  }
}

// --- What it reports --------------------------------------------------------------

const MAX_AGE_SECONDS = 15 * 60;

/** Signed over its time too, so an old report cannot be sent again. */
export function isGenuine(raw: string, headers: Headers): boolean {
  const time = headers.get("x-webhook-timestamp") ?? "";
  const age = Math.abs(Date.now() / 1000 - Number(time));
  if (!time || !(age <= MAX_AGE_SECONDS)) return false;
  const expected = createHmac("sha256", Engine.webhookSecret)
    .update(`${time}.${raw}`)
    .digest();
  const given = Buffer.from(
    (headers.get("x-webhook-signature-256") ?? "").replace("sha256=", ""),
    "hex"
  );
  return given.length === expected.length && timingSafeEqual(given, expected);
}

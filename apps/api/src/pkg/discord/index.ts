import { accountOf } from "$pkg/connections";
import * as Storage from "$pkg/storage";
import { DiscordError, request, type TJson } from "./rest";

export { listen, type TTrouble, waiting } from "./gateway";
export * as Names from "./names";
export { DiscordError, type TJson } from "./rest";

/**
 * A bot of the owner's on Discord. People write to it directly, or in the channels of
 * the servers it was added to. `bot` is its user ID, which its channel here goes by.
 */

/** What a bot sends without having paid for more. */
export const MAX_FILE = 10 * 1024 * 1024;
export const MAX_TEXT = 2_000;

function tokenOf(bot: string): string {
  const keys = accountOf("discord", bot);
  if (!keys) throw new DiscordError("This bot is not connected", 401);
  return keys.token;
}
/** Async all the way: a bot that is gone is a promise that fails, for whoever waits. */
const ask = async <T = TJson>(
  bot: string,
  method: Parameters<typeof request>[1],
  path: string,
  body?: TJson | FormData
): Promise<T> => request<T>(tokenOf(bot), method, path, body);

// --- Setting it up ----------------------------------------------------------------------

export type TBot = {
  id: string;
  username: string;
  appId: string;
  /** It may read what people write in a server, and not only what is said to it. */
  readsMessages: boolean;
};
const CONTENT = 1 << 18;
const CONTENT_LIMITED = 1 << 19;

export async function whoIs(token: string): Promise<TBot> {
  const me = await request(token, "GET", "/users/@me");
  const app = await request(token, "GET", "/applications/@me");
  const flags = Number(app.flags ?? 0);
  return {
    id: String(me.id),
    username: String(me.username ?? "bot"),
    appId: String(app.id),
    readsMessages: (flags & (CONTENT | CONTENT_LIMITED)) !== 0,
  };
}

/** "Message Content Intent", on the page of the bot. Up to 100 servers it is free. */
export async function letRead(token: string): Promise<void> {
  const app = await request(token, "GET", "/applications/@me");
  await request(token, "PATCH", "/applications/@me", {
    flags: Number(app.flags ?? 0) | CONTENT_LIMITED,
  });
}

/** See and write in channels and threads, with files and reactions. No more. */
const PERMISSIONS =
  (1n << 6n) |
  (1n << 10n) |
  (1n << 11n) |
  (1n << 14n) |
  (1n << 15n) |
  (1n << 16n) |
  (1n << 38n);
export const inviteUrl = (appId: string) =>
  `https://discord.com/oauth2/authorize?${new URLSearchParams({
    client_id: appId,
    scope: "bot",
    permissions: String(PERMISSIONS),
  })}`;

// --- Its messages -------------------------------------------------------------------------

/**
 * Unique among all messages here. Two bots of the owner's in one channel both hear a
 * message, and each has it in a chat of its own.
 */
export const messageKey = (bot: string, id: string) => `discord:${bot}:${id}`;
/** Discord's own, of a message or of one of its files. */
export const idOf = (key: string) =>
  (key.split(":")[2] ?? "").split("#")[0] as string;

const replyTo = (quoted?: string | null) =>
  quoted
    ? {
        message_reference: {
          message_id: idOf(quoted),
          // The answer goes out, also when the question was taken back.
          fail_if_not_exists: false,
        },
      }
    : {};
/** What a customer or a model wrote pings nobody but whom it answers. */
const PINGS = { allowed_mentions: { parse: [], replied_user: true } };

export async function sendText(
  bot: string,
  channel: string,
  text: string,
  quoted?: string | null
): Promise<string> {
  const sent = await ask(bot, "POST", `/channels/${channel}/messages`, {
    content: text,
    ...PINGS,
    ...replyTo(quoted),
  });
  return messageKey(bot, String(sent.id));
}

/** One that is too large goes out as where to get it. */
export async function sendFile(
  bot: string,
  channel: string,
  file: { url: string; filename?: string | null; mimeType?: string | null },
  caption: string,
  quoted?: string | null
): Promise<string> {
  const name = file.filename || file.url.split("/").at(-1) || "file";
  let bytes: Uint8Array<ArrayBuffer>;
  try {
    bytes = await Storage.read(file.url, MAX_FILE);
  } catch (error) {
    if (!/too large/.test(String(error))) throw error;
    let link: string;
    try {
      link = Storage.linkFor(file.url);
    } catch {
      throw new DiscordError("Discord takes files up to 10 MB", 413);
    }
    const text = [caption, `${name}: ${link}`].filter(Boolean).join("\n");
    return sendText(bot, channel, text, quoted);
  }
  const form = new FormData();
  form.append(
    "payload_json",
    JSON.stringify({
      ...(caption ? { content: caption } : {}),
      ...PINGS,
      ...replyTo(quoted),
      attachments: [{ id: 0, filename: name }],
    })
  );
  form.append(
    "files[0]",
    new Blob([bytes], { type: file.mimeType || "application/octet-stream" }),
    name
  );
  const sent = await ask(bot, "POST", `/channels/${channel}/messages`, form);
  return messageKey(bot, String(sent.id));
}

export const editText = (
  bot: string,
  channel: string,
  key: string,
  text: string
) =>
  ask(bot, "PATCH", `/channels/${channel}/messages/${idOf(key)}`, {
    content: text,
    allowed_mentions: { parse: [] },
  });

export const takeBack = (bot: string, channel: string, key: string) =>
  ask(bot, "DELETE", `/channels/${channel}/messages/${idOf(key)}`);

/** Shown for ten seconds, or until something is sent. */
export const typing = (bot: string, channel: string) =>
  ask<void>(bot, "POST", `/channels/${channel}/typing`);

/** What we reacted with before is taken back: here there is one of each. */
export async function react(
  bot: string,
  channel: string,
  key: string,
  emoji: string,
  before: string | null
): Promise<void> {
  const at = (one: string) =>
    `/channels/${channel}/messages/${idOf(key)}/reactions/${encodeURIComponent(one)}/@me`;
  if (before && before !== emoji) {
    await ask(bot, "DELETE", at(before)).catch(() => undefined);
  }
  if (emoji) await ask(bot, "PUT", at(emoji));
}

const PAGE = 100;
const MOST_PAGES = 5;
/** Discord's IDs grow with time, and are too large for a number. */
export const isAfter = (id: string, other: string) =>
  BigInt(id) > BigInt(other);
/**
 * What was written since `after`, the oldest first: missed while nobody listened. When
 * that is very much, the last of it.
 */
export async function since(
  bot: string,
  channel: string,
  after: string
): Promise<TJson[]> {
  const page = async (at: { after: string } | { before: string } | object) => {
    const query = new URLSearchParams({ ...at, limit: String(PAGE) });
    const found = await ask<TJson[]>(
      bot,
      "GET",
      `/channels/${channel}/messages?${query}`
    );
    return found.toSorted((a, b) =>
      isAfter(String(a.id), String(b.id)) ? 1 : -1
    );
  };
  const first = await page({ after });
  if (first.length < PAGE) return first;
  let all: TJson[] = [];
  for (let i = 0; i < MOST_PAGES; i++) {
    const [oldest] = all;
    const found = await page(oldest ? { before: String(oldest.id) } : {});
    const missed = found.filter(({ id }) => isAfter(String(id), after));
    all = [...missed, ...all];
    if (missed.length < PAGE) break;
  }
  return all;
}

/** What someone passed on from elsewhere: its words and files are in there. */
export function passedOn(message: TJson): TJson | null {
  const [first] = Array.isArray(message.message_snapshots)
    ? (message.message_snapshots as TJson[])
    : [];
  return (first?.message as TJson | undefined) ?? null;
}
export const filesIn = (message: TJson): TJson[] =>
  [message, passedOn(message)].flatMap((one) =>
    Array.isArray(one?.attachments) ? (one.attachments as TJson[]) : []
  );

/** Where a file is now: Discord's addresses of them work for a day. */
export async function fileUrl(
  bot: string,
  channel: string,
  mediaId: string
): Promise<string | null> {
  const [, message = "", file = ""] = mediaId.split(":");
  const found = await ask(
    bot,
    "GET",
    `/channels/${channel}/messages/${message}`
  );
  const one = filesIn(found).find(({ id }) => id === file);
  return typeof one?.url === "string" ? one.url : null;
}

export const userOf = (bot: string, id: string) =>
  ask(bot, "GET", `/users/${id}`);
export const channelOf = (bot: string, id: string) =>
  ask(bot, "GET", `/channels/${id}`);

/** On Discord's own servers, and open to anyone. */
export const avatarUrl = (user: string, hash: unknown) =>
  typeof hash === "string" && hash
    ? `https://cdn.discordapp.com/avatars/${user}/${hash}.png?size=128`
    : null;
export const iconUrl = (guild: string, hash: unknown) =>
  typeof hash === "string" && hash
    ? `https://cdn.discordapp.com/icons/${guild}/${hash}.png?size=128`
    : null;

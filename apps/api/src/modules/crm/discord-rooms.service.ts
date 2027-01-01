import {
  type discordThreadSchema,
  holdsPosts,
  type TDiscordPosts,
  type TDiscordRoom,
  type TDiscordTaggable,
  type TDiscordTree,
} from "@palaloe/contracts";
import type { z } from "zod";
import { fail, ok, type Result } from "$lib/result";
import { whyNot } from "$pkg/connections";
import * as Discord from "$pkg/discord";
import { log } from "$pkg/logger";
import * as ChannelRepository from "./channel.repository";
import * as ConversationRepository from "./conversation.repository";
import * as Incoming from "./discord.service";
import * as Outbound from "./outbound";
import { asString, isObject } from "./read";
import * as Sight from "./sight";
import { storeMessage, touchConversation } from "./webhook.service";

/**
 * A bot's servers the way Discord shows them: channels under their categories, threads
 * under their channels, posts in their forums. A channel nobody wrote in yet is there as
 * well; opening it makes it a chat here, and fetches what was said in it.
 */

const { Servers } = Discord;
type TPlace = Discord.Servers.TPlace;
type TServer = Discord.Servers.TServer;
type TChat = Awaited<ReturnType<typeof ConversationRepository.ofRooms>>[number];

const NO_BOT = () => fail("This is no Discord bot", 404);
const NO_ROOM = () => fail("The bot doesn't see this channel", 404);

async function botOf(channelId: string) {
  const channel = await ChannelRepository.findById(channelId);
  return channel?.type === "DISCORD" ? channel : null;
}
/** A place the bot, and whoever asks, may look into; what they may not see is not there. */
function seen(bot: string, room: string) {
  const found = Servers.find(bot, room);
  if (!found || found.place.kind === "category" || found.place.kind === null) {
    return null;
  }
  const path = Servers.pathOf(bot, room);
  if (!path || Sight.isClosed(path)) return null;
  const rights = Servers.rights(bot, found.server, found.place);
  return rights.sees ? { ...found, rights } : null;
}

function roomOf(
  bot: string,
  server: TServer,
  place: TPlace,
  chat?: TChat
): TDiscordRoom {
  const lastId = place.lastId ?? (place.kind === "thread" ? place.id : null);
  return {
    id: place.id,
    name: place.name,
    kind: place.kind as TDiscordRoom["kind"],
    topic: place.topic,
    canWrite: Servers.rights(bot, server, place).canWrite,
    chatId: chat?.id ?? null,
    unread: chat?.unreadCount ?? 0,
    lastAt: lastId && Servers.timeOf(lastId).toISOString(),
  };
}
const byRoom = async (channelId: string, rooms: string[]) =>
  new Map(
    (await ConversationRepository.ofRooms(channelId, rooms)).map((chat) => [
      chat.contact.discordId as string,
      chat,
    ])
  );

/** So many threads of a channel are in the list; a forum's page has the rest. */
const THREADS_SHOWN = 30;

export async function tree(channelId: string): Promise<Result<TDiscordTree>> {
  const channel = await botOf(channelId);
  if (!channel) return NO_BOT();
  const bot = channel.externalChannelId;
  if (!channel.groups) return ok({ isReady: true, servers: [] });
  const servers = Servers.of(bot)
    .filter(({ id }) => !Sight.isClosed([id]))
    .map((server) => ({
      server,
      categories: Servers.arranged(bot, server)
        .filter(({ id, name }) => name === null || !Sight.isClosed([id]))
        .map((category) => ({
          ...category,
          channels: category.channels.filter(
            ({ channel: one }) => !Sight.isClosed([one.id])
          ),
        }))
        .filter(({ channels }) => channels.length > 0),
    }))
    // With all of it closed, there is no server.
    .filter(({ categories }) => categories.length > 0 || !Sight.isLimited());
  const chats = await byRoom(
    channelId,
    servers.flatMap(({ categories }) =>
      categories.flatMap(({ channels }) =>
        channels.flatMap(({ channel: one, threads }) => [
          one.id,
          ...threads.map(({ id }) => id),
        ])
      )
    )
  );
  return ok({
    isReady: Servers.isReady(bot),
    servers: servers
      .map(({ server, categories }) => ({
        id: server.id,
        name: server.name,
        // Ours, once a chat there has it.
        icon:
          categories
            .flatMap(({ channels }) => channels)
            .map(({ channel: one }) => chats.get(one.id)?.contact.avatarUrl)
            .find(Boolean) ?? null,
        emojis: server.emojis,
        categories: categories.map(({ id, name, channels }) => ({
          id,
          name,
          channels: channels.map(({ channel: one, threads }) => ({
            ...roomOf(bot, server, one, chats.get(one.id)),
            tags: one.tags,
            needsTag: one.needsTag,
            threads: threads
              .slice(0, THREADS_SHOWN)
              .map((thread) =>
                roomOf(bot, server, thread, chats.get(thread.id))
              ),
          })),
        })),
      }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  });
}

// --- Opening one ----------------------------------------------------------------------------

const HISTORY = 50;
/** Looked at again so soon, it is as it was: the gateway told of the rest. */
const FRESH_MS = 60_000;
const readAt = new Map<string, number>();
const READ_KEPT = 5_000;
export const forgetReads = () => readAt.clear();

type TConversation = NonNullable<
  Awaited<ReturnType<typeof ConversationRepository.findByPlace>>
>;

/**
 * Puts what Discord has of a chat and we have not in it, such as what was said before
 * the bot was connected here. Best effort: without it the chat is what it was.
 */
async function readUp(bot: string, chat: TConversation, guildId?: string) {
  const { id, externalId: place, clearedAt } = chat;
  if (Date.now() - (readAt.get(id) ?? 0) < FRESH_MS) return;
  if (readAt.size > READ_KEPT) readAt.clear();
  readAt.set(id, Date.now());
  try {
    const found = await Discord.latest(bot, place, HISTORY);
    const known = await ConversationRepository.knownOf(
      found.map((one) => Discord.messageKey(bot, String(one.id)))
    );
    for (const message of found) {
      if (known.has(Discord.messageKey(bot, String(message.id)))) continue;
      const at = Servers.timeOf(String(message.id));
      if (clearedAt && at <= clearedAt) continue;
      await Incoming.receive(
        bot,
        { ...message, ...(guildId ? { guild_id: guildId } : {}) },
        chat
      );
    }
  } catch (error) {
    if (!(error instanceof Discord.DiscordError)) throw error;
    // It may see the channel and not what was said before.
    log.warn("A Discord channel could not be read", { reason: error.message });
  }
}

/** The chat with a place, made when there is none, with what was said there. */
async function chatAt(
  channel: { id: string; externalChannelId: string },
  { server, place }: { server: TServer; place: TPlace }
): Promise<TConversation> {
  const bot = channel.externalChannelId;
  let chat = await Incoming.chatOf(channel.id, place.id);
  if (!chat) {
    const isThread = place.kind === "thread";
    const contactId = await Incoming.groupOf({
      id: place.id,
      name: place.name,
      guildId: server.id,
      parentId: isThread ? place.parentId : null,
      lastId: place.lastId,
    });
    const made = await touchConversation({
      channelId: channel.id,
      platform: "DISCORD",
      contactId,
      externalId: place.id,
      within: Incoming.withinOf(bot, channel.id, place.id, true),
      at: Servers.timeOf(place.lastId ?? place.id),
      // Looking at it is nobody writing.
      sender: "AGENT",
    });
    chat = made.conversation;
    if (made.created && isThread && place.parentId) {
      await Incoming.likeItsChannel(channel.id, chat.id, place.parentId);
    }
  }
  await readUp(bot, chat, server.id);
  return chat;
}

/** Of a channel, a thread, a post, or of a private chat that is here. */
export async function open(
  channelId: string,
  room: string
): Promise<Result<{ id: string }>> {
  const channel = await botOf(channelId);
  if (!channel) return NO_BOT();
  const bot = channel.externalChannelId;
  const known = await ConversationRepository.findByPlace(channelId, room);
  const found = channel.groups ? seen(bot, room) : null;
  if (!found) {
    // A private chat, or a channel the bot was shut out of: what is here stays.
    if (!known || !(await Sight.reaches("chat", known.id))) return NO_ROOM();
    if (!whyNot(channel)) {
      const isPrivate = !Discord.Names.rooms.get(room)?.guildId;
      if (isPrivate) await readUp(bot, known);
    }
    return ok({ id: known.id });
  }
  if (holdsPosts(found.place.kind as TDiscordRoom["kind"])) return NO_ROOM();
  return ok({ id: (await chatAt(channel, found)).id });
}

// --- Forums and threads ---------------------------------------------------------------------

const POSTS = 25;
const BEGINS = 220;
/** What a post begins with never changes much; the list is asked for often. */
const begins = new Map<string, { author: string | null; text: string }>();
const BEGINS_KEPT = 2_000;
const keepBeginning = (
  id: string,
  one: { author: string | null; text: string }
) => {
  if (begins.size > BEGINS_KEPT) begins.clear();
  begins.set(id, one);
  return one;
};

async function beginningOf(bot: string, botName: string, place: TPlace) {
  const known = begins.get(place.id);
  if (known) return known;
  try {
    // The first message of a post has the number of the post.
    const message = await Discord.messageOf(bot, place.id, place.id);
    const author = isObject(message.author)
      ? Incoming.learnPerson(message.author).name
      : null;
    const { text, cards } = Incoming.worded(message, bot, botName);
    const title = cards?.type === "cards" ? cards.cards[0]?.title : null;
    return keepBeginning(place.id, {
      author,
      text: (text || title || "").slice(0, BEGINS),
    });
  } catch (error) {
    if (!(error instanceof Discord.DiscordError)) throw error;
    const nothing = { author: null, text: "" };
    // Whoever began it took that back: it is not asked for again.
    return error.status === 404 ? keepBeginning(place.id, nothing) : nothing;
  }
}

/** Each is a question to Discord, so the first ones only, and a few at a time. */
const LOOKED_AT = 40;
const AT_ONCE = 5;
async function beginnings(bot: string, botName: string, places: TPlace[]) {
  const all: Awaited<ReturnType<typeof beginningOf>>[] = [];
  for (let i = 0; i < Math.min(places.length, LOOKED_AT); i += AT_ONCE) {
    const some = places.slice(i, i + AT_ONCE);
    all.push(
      ...(await Promise.all(
        some.map((place) => beginningOf(bot, botName, place))
      ))
    );
  }
  return all;
}

/** Those that are going on, then the ones that went to sleep. */
export async function posts(
  channelId: string,
  room: string,
  before: string | null
): Promise<Result<TDiscordPosts>> {
  const channel = await botOf(channelId);
  if (!channel) return NO_BOT();
  const bot = channel.externalChannelId;
  const found = seen(bot, room);
  if (!found || !holdsPosts(found.place.kind as TDiscordRoom["kind"])) {
    return NO_ROOM();
  }
  const { server } = found;
  const latestOf = ({ lastId, id }: TPlace) => BigInt(lastId ?? id);
  const awake = before
    ? []
    : [...server.places.values()]
        .filter(({ kind, parentId }) => kind === "thread" && parentId === room)
        .sort(
          (a, b) =>
            Number(b.isPinned) - Number(a.isPinned) ||
            (latestOf(a) > latestOf(b) ? -1 : 1)
        );
  let asleep: TPlace[] = [];
  let next: string | null = null;
  try {
    const { threads, hasMore } = await Discord.asleep(bot, room, before, POSTS);
    asleep = threads.map(Servers.placeOf);
    const last = threads.at(-1)?.thread_metadata;
    next = hasMore && isObject(last) ? asString(last.archive_timestamp) : null;
  } catch (error) {
    if (!(error instanceof Discord.DiscordError)) throw error;
    log.warn("The older posts could not be read", { reason: error.message });
  }
  const all = [...awake, ...asleep];
  const [chats, starts] = await Promise.all([
    byRoom(
      channelId,
      all.map(({ id }) => id)
    ),
    beginnings(bot, channel.name, all),
  ]);
  return ok({
    posts: all.map((place, i) => ({
      ...roomOf(bot, server, place, chats.get(place.id)),
      tags: place.tagIds,
      author: starts[i]?.author ?? null,
      text: starts[i]?.text ?? "",
      replies: place.replies,
      isPinned: place.isPinned,
      isClosed: place.isArchived || place.isLocked,
    })),
    before: next,
  });
}

/** The message a post begins with is whoever's wrote it here, and not just the bot's. */
async function keepFirst(
  bot: string,
  conversationId: string,
  id: string,
  { content = "", mentions }: z.output<typeof discordThreadSchema>,
  senderUserId: string
) {
  const externalMessageId = Discord.messageKey(bot, id);
  const stored = await storeMessage({
    conversationId,
    sender: "AGENT",
    senderUserId,
    content,
    externalMessageId,
    deliveryStatus: "SENT",
    createdAt: Servers.timeOf(id),
    ...(mentions?.length ? { discord: { mentions } } : {}),
  });
  if (stored) return;
  // The gateway was quicker.
  const there =
    await ConversationRepository.findMessageByExternalId(externalMessageId);
  if (there) {
    await ConversationRepository.updateMessage(there.id, { senderUserId });
  }
}

/** A new post in a forum, or a thread on a message that is here. */
export async function start(
  channelId: string,
  room: string,
  data: z.output<typeof discordThreadSchema>,
  userId: string
): Promise<Result<{ id: string }>> {
  const channel = await botOf(channelId);
  if (!channel) return NO_BOT();
  const trouble = whyNot(channel);
  if (trouble) return fail(trouble, 422);
  const bot = channel.externalChannelId;
  const found = seen(bot, room);
  if (!found) return NO_ROOM();
  const isPost = holdsPosts(found.place.kind as TDiscordRoom["kind"]);
  if (isPost && !data.content) {
    return fail("Write a message", 422, [
      { field: "content", message: "Write a message" },
    ]);
  }
  if (isPost && found.place.needsTag && !data.tags?.length) {
    return fail("Posts here need a tag", 422, [
      { field: "tags", message: "Posts here need a tag" },
    ]);
  }
  const message = data.messageId
    ? await ConversationRepository.findMessage(data.messageId)
    : null;
  const at = await Incoming.chatOf(channelId, room);
  const key = message?.externalMessageId;
  if (!isPost && (!key || message.conversationId !== at?.id)) {
    return fail("Message not found", 404);
  }
  try {
    const made = await Discord.startThread(
      bot,
      room,
      data,
      isPost ? undefined : (key as string)
    );
    // The gateway tells of it as well, in a moment.
    const place = Servers.placeOf(made);
    found.server.places.set(place.id, place);
    const chat = await chatAt(channel, { server: found.server, place });
    if (isPost && isObject(made.message)) {
      await keepFirst(bot, chat.id, String(made.message.id), data, userId);
    }
    return ok({ id: chat.id });
  } catch (error) {
    if (!(error instanceof Discord.DiscordError)) throw error;
    return fail(Outbound.failure(error), 422);
  }
}

// --- Whom to tag -----------------------------------------------------------------------------

const PEOPLE = 10;

export async function people(
  channelId: string,
  room: string,
  query: string
): Promise<Result<TDiscordTaggable[]>> {
  const channel = await botOf(channelId);
  if (!channel) return NO_BOT();
  const bot = channel.externalChannelId;
  const found = seen(bot, room);
  if (!found) return ok([]);
  const { server, rights } = found;
  const asked = query.toLowerCase();
  const isLike = (name: string) => name.toLowerCase().includes(asked);
  let members: TDiscordTaggable[] = [];
  if (query) {
    try {
      const there = await Discord.peopleNamed(bot, server.id, query, PEOPLE);
      members = there.flatMap((member) => {
        if (!isObject(member.user)) return [];
        const { id, name, username } = Incoming.learnPerson(
          member.user,
          member
        );
        return {
          kind: "person" as const,
          id,
          name,
          handle: username,
          isBot: member.user.bot === true,
          colour: null,
        };
      });
    } catch (error) {
      if (!(error instanceof Discord.DiscordError)) throw error;
      log.warn("People could not be looked up", { reason: error.message });
    }
  }
  const roles = [...server.roles.values()]
    .filter(
      (role) =>
        role.id !== server.id &&
        (role.isMentionable || rights.canTagEveryone) &&
        // A program's own role has its name, and tagging the program is what is meant.
        !role.isOfBot &&
        isLike(role.name)
    )
    .sort((a, b) => b.position - a.position)
    .slice(0, PEOPLE)
    .map(({ id, name, colour }) => ({
      kind: "role" as const,
      id,
      name,
      handle: null,
      isBot: false,
      colour,
    }));
  const everyone = (rights.canTagEveryone ? ["everyone", "here"] : [])
    .filter(isLike)
    .map((id) => ({
      kind: "everyone" as const,
      id,
      name: id,
      handle: null,
      isBot: false,
      colour: null,
    }));
  return ok([...members, ...roles, ...everyone]);
}

/** One of a server's own emojis, by way of us: a browser asks Discord nothing. */
export async function emoji(id: string): Promise<Response | null> {
  if (!/^\d{1,20}$/.test(id)) return null;
  try {
    const found = await fetch(Discord.emojiUrl(id), {
      signal: AbortSignal.timeout(15_000),
    });
    const type = found.headers.get("content-type") ?? "";
    if (!found.ok || !type.startsWith("image/")) return null;
    return new Response(found.body, {
      headers: {
        "Content-Type": type,
        "Cache-Control": "private, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return null;
  }
}

import { apiUrl } from "@palaloe/contracts";
import * as Connections from "$modules/connections/service";
import { accountsOf, stateOf } from "$pkg/connections";
import * as Discord from "$pkg/discord";
import { log } from "$pkg/logger";
import { isUniqueViolation, prisma } from "$pkg/prisma";
import * as AiReply from "./ai-reply";
import * as Automations from "./automation.engine";
import * as ChannelRepository from "./channel.repository";
import * as ContactRepository from "./contact.repository";
import * as ConversationRepository from "./conversation.repository";
import * as Pictures from "./pictures.service";
import { asArray, asString, isObject } from "./read";
import * as Realtime from "./realtime";
import {
  announceMessage,
  applyReaction,
  MAX_CONTENT,
  quoteOf,
  storeMessage,
  touchConversation,
} from "./webhook.service";

/**
 * What happens where a Discord bot of the owner's is. Someone who writes to it is a
 * customer in a chat of their own. A channel of a server is a group: many people write
 * in it, and the AI answers who calls it. A thread is one as well, and starts out the
 * way the channel it is in is.
 */

type TJson = Discord.TJson;
const { people, rooms, guilds, roles, roleKey, authorKey } = Discord.Names;

// --- Every bot that is connected -------------------------------------------------------

type TLive = { token: string; stop: () => void };
const live = new Map<string, TLive>();

const TROUBLE: Record<Discord.TTrouble, string> = {
  token: "Discord no longer takes this token. Paste a new one.",
  content:
    "Discord doesn't let this bot read messages. Switch on Message Content Intent on its Bot page, then connect it again.",
  large: "This bot is in more servers than one connection takes",
  other: "Discord closed the connection and doesn't take it back",
};
const AWAY = "Discord can't be reached. Palaloe keeps trying.";
/** By then every server has said what is in it. */
const GUILDS_MS = 15_000;

/** Listens to each bot that is connected, and to no other. */
export function watchAll(): void {
  const accounts = accountsOf("discord");
  for (const [bot, one] of live) {
    if (
      accounts.some((it) => it.account === bot && it.keys.token === one.token)
    )
      continue;
    one.stop();
    live.delete(bot);
  }
  for (const { id, account: bot, keys } of accounts) {
    if (live.has(bot)) continue;
    const say = (problem: string | null, isStopped = problem !== null) =>
      Connections.noteProblem(id, problem, isStopped).catch((error) =>
        log.error("A problem was not kept", { error })
      );
    // One after another: an edit is not to be looked at before its message.
    let tail = Promise.resolve();
    const then = (what: string, run: () => Promise<unknown>) => {
      tail = tail.then(run).then(
        () => undefined,
        (error) =>
          log.error("An event of Discord was not kept", { what, error })
      );
    };
    // What was missed is asked for once each server has said what is in it, from
    // where each chat was left: before anything new came in.
    let left: TLeft[] | null = null;
    let unheard = new Set<string>();
    let go: ReturnType<typeof setTimeout> | null = null;
    const ask = () => {
      if (go) clearTimeout(go);
      go = null;
      then("missed messages", async () => {
        const from = left ?? [];
        left = null;
        await catchUp(bot, from);
      });
    };
    const one: TLive = {
      token: keys.token,
      stop: Discord.listen(keys.token, {
        event: (type, data) => {
          if (type === "READY") {
            unheard = new Set(
              asArray(data.guilds).flatMap((guild) =>
                isObject(guild) ? String(guild.id) : []
              )
            );
          }
          then(type, () => handle(bot, type, data));
          if (type !== "GUILD_CREATE" && type !== "GUILD_DELETE") return;
          unheard.delete(String(data.id));
          if (go && unheard.size === 0) ask();
        },
        ready: (isNew) => {
          if (stateOf(id)?.problem) void say(null);
          if (!isNew) return;
          then("where it was left", async () => {
            left ??= await lastHeard(bot);
          });
          if (go) clearTimeout(go);
          go = setTimeout(ask, GUILDS_MS);
          go.unref?.();
          if (unheard.size === 0) ask();
        },
        trouble: (trouble) => {
          log.warn("A Discord bot has a problem", { trouble });
          // Connected again, with the same token as well, it starts anew.
          if (live.get(bot) === one) live.delete(bot);
          void say(TROUBLE[trouble]);
        },
        away: () => {
          log.warn("Discord has not been reached for a while");
          void say(AWAY, false);
        },
      }).stop,
    };
    live.set(bot, one);
  }
}

export function stopWatching(): void {
  for (const { stop } of live.values()) stop();
  live.clear();
}

export async function handle(
  bot: string,
  type: string,
  data: TJson
): Promise<void> {
  switch (type) {
    case "GUILD_CREATE":
    case "GUILD_UPDATE":
      return learnGuild(bot, data);
    case "CHANNEL_CREATE":
    case "THREAD_CREATE":
      learnRoom(data);
      return;
    case "CHANNEL_UPDATE":
    case "THREAD_UPDATE":
      return rename(learnRoom(data));
    case "CHANNEL_DELETE":
    case "THREAD_DELETE":
      rooms.delete(String(data.id));
      return;
    case "MESSAGE_CREATE":
      return receive(bot, data);
    case "MESSAGE_UPDATE":
      return handleEdit(bot, data);
    case "MESSAGE_DELETE":
      return handleDelete(bot, [String(data.id)]);
    case "MESSAGE_DELETE_BULK":
      return handleDelete(bot, asArray(data.ids).map(String));
    case "MESSAGE_REACTION_ADD":
    case "MESSAGE_REACTION_REMOVE":
      return handleReaction(bot, data, type.endsWith("ADD"));
  }
}

// --- Who and where ------------------------------------------------------------------------

async function learnGuild(bot: string, data: TJson) {
  const id = String(data.id);
  // Discord is down for this server, and says so in place of what it is.
  if (data.unavailable === true || !asString(data.name)) return;
  const ours = asArray(data.roles).find(
    (role) => isObject(role) && isObject(role.tags) && role.tags.bot_id === bot
  );
  if (isObject(ours)) roles.set(roleKey(bot, id), String(ours.id));
  const before = guilds.get(id)?.name;
  guilds.set(id, {
    id,
    name: asString(data.name) as string,
    icon: Discord.iconUrl(id, data.icon),
  });
  const inside = [...asArray(data.channels), ...asArray(data.threads)].flatMap(
    (room) => (isObject(room) ? learnRoom({ guild_id: id, ...room }).id : [])
  );
  // One may have got another name while nobody listened, and the server's stands
  // behind each. Without its channels in there, only that one can be new.
  if (inside.length === 0 && before === data.name) return;
  const known = await prisma.crmContact.findMany({
    where: {
      category: "DISCORD",
      isGroup: true,
      ...(inside.length > 0 ? { discordId: { in: inside } } : {}),
    },
    select: { name: true, discordId: true },
  });
  for (const { name, discordId } of known) {
    const room = discordId ? rooms.get(discordId) : undefined;
    if (room?.guildId === id && titleOf(room) !== name) await rename(room);
  }
}

function learnRoom(data: TJson) {
  const id = String(data.id);
  const isThread = [10, 11, 12].includes(Number(data.type));
  const room = {
    id,
    name: asString(data.name) ?? "channel",
    guildId: asString(data.guild_id),
    parentId: isThread ? asString(data.parent_id) : null,
    lastId: asString(data.last_message_id),
  };
  rooms.set(id, room);
  return room;
}

async function roomOf(bot: string, id: string) {
  return rooms.get(id) ?? learnRoom(await Discord.channelOf(bot, id));
}

const titleOf = (room: Discord.Names.TRoom) => {
  const guild = room.guildId ? guilds.get(room.guildId)?.name : null;
  const name = room.parentId ? room.name : `#${room.name}`;
  return (guild ? `${name} · ${guild}` : name).slice(0, 200);
};

async function rename(room: Discord.Names.TRoom) {
  const contact = await ContactRepository.findByDiscordId(room.id);
  const name = titleOf(room);
  if (!contact || contact.name === name) return;
  await ContactRepository.update(contact.id, { name });
  Realtime.publish("DISCORD", "contact_updated", {
    contactId: contact.id,
    changes: { name },
  });
}

function learnPerson(user: TJson, member?: unknown) {
  const id = String(user.id);
  const nick = isObject(member) ? asString(member.nick) : null;
  const username = asString(user.username) ?? id;
  people.set(id, {
    username,
    name: nick ?? asString(user.global_name) ?? username,
    avatar: Discord.avatarUrl(id, user.avatar),
  });
  return { id, ...(people.get(id) as Discord.Names.TPerson) };
}

/** Finds or makes one, whoever is quicker. */
async function contactOf(
  discordId: string,
  make: Omit<Parameters<typeof ContactRepository.create>[0], "category">
) {
  const known = await ContactRepository.findByDiscordId(discordId);
  if (known) return known;
  try {
    return await ContactRepository.create({
      ...make,
      category: "DISCORD",
      discordId,
    });
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    const raced = await ContactRepository.findByDiscordId(discordId);
    if (!raced) throw error;
    return raced;
  }
}

async function customerOf(person: ReturnType<typeof learnPerson>) {
  const { id, username, name, avatar } = person;
  const contact = await contactOf(id, { name, discordUsername: username });
  if ("discordUsername" in contact && contact.discordUsername !== username) {
    await ContactRepository.update(contact.id, { discordUsername: username });
  }
  Pictures.wantOfContact(contact.id, async () => avatar);
  return contact.id;
}

async function groupOf(room: Discord.Names.TRoom) {
  const { id } = await contactOf(room.id, {
    name: titleOf(room),
    isGroup: true,
  });
  const guild = room.guildId ? guilds.get(room.guildId) : undefined;
  if (guild) Pictures.wantOfContact(id, async () => guild.icon);
  return id;
}

// --- Messages -------------------------------------------------------------------------------

/** Written by someone, and an answer to something. The others are Discord's own. */
const WRITTEN = [0, 19];
const VOICE_MESSAGE = 1 << 13;
/** Not one of those that are caught up on after a while without a connection. */
const CALL_AGE_MS = 15 * 60_000;

const timeOf = (stamp: string) =>
  new Date(Number(stamp) * 1000).toLocaleString("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Jakarta",
  });

const roleOf = (message: TJson, bot: string) =>
  roles.get(roleKey(bot, asString(message.guild_id) ?? ""));

/** With names for the IDs that Discord has in it. */
export function readable(message: TJson, bot: string, botName: string): string {
  const mentioned = new Map(
    asArray(message.mentions).flatMap((user) =>
      isObject(user)
        ? [
            [
              String(user.id),
              asString(user.global_name) ??
                asString(user.username) ??
                "someone",
            ] as const,
          ]
        : []
    )
  );
  const text = [message, Discord.passedOn(message)]
    .map((one) => asString(one?.content))
    .filter(Boolean)
    .join("\n");
  const sticker = asArray(message.sticker_items).find(isObject);
  const poll = isObject(message.poll) ? message.poll.question : null;
  return [
    text
      .replace(/<@!?(\d+)>/g, (_, id: string) =>
        id === bot
          ? `@${botName}`
          : `@${mentioned.get(id) ?? people.get(id)?.name ?? "someone"}`
      )
      .replace(/<@&(\d+)>/g, (_, id: string) =>
        id === roleOf(message, bot) ? `@${botName}` : "@role"
      )
      .replace(
        /<#(\d+)>/g,
        (_, id: string) => `#${rooms.get(id)?.name ?? "channel"}`
      )
      .replace(/<a?:(\w+):\d+>/g, ":$1:")
      .replace(/<\/([^:>]+):\d+>/g, "/$1")
      .replace(/<t:(\d{1,12})(?::\w)?>/g, (_, stamp: string) => timeOf(stamp)),
    sticker ? `[Sticker: ${asString(sticker.name) ?? "?"}]` : "",
    isObject(poll) ? `[Poll: ${asString(poll.text) ?? "?"}]` : "",
  ]
    .filter(Boolean)
    .join("\n")
    .trim();
}

type TFile = { id: string; name: string; type: string; mime: string | null };
const filesOf = (message: TJson): TFile[] =>
  Discord.filesIn(message).map((file) => {
    const mime = asString(file.content_type)?.split(";")[0] ?? null;
    const isVoice = [message, Discord.passedOn(message)].some(
      (one) => (Number(one?.flags ?? 0) & VOICE_MESSAGE) !== 0
    );
    const kind = /^(image|video|audio)\//.exec(mime ?? "")?.[1];
    return {
      id: String(file.id),
      name: asString(file.filename) ?? "file",
      type: isVoice ? "audio" : (kind ?? "document"),
      mime,
    };
  });

/** Whether they called the bot: by its name or its role, not by answering a person. */
function isTagged(message: TJson, bot: string): boolean {
  const said = asString(message.content) ?? "";
  if (said.includes(`<@${bot}>`) || said.includes(`<@!${bot}>`)) return true;
  const role = roleOf(message, bot);
  return Boolean(role && said.includes(`<@&${role}>`));
}

export async function receive(bot: string, message: TJson): Promise<void> {
  const { author } = message;
  // Other bots, and what we said ourselves: that is here already.
  if (!isObject(author) || author.bot === true || message.webhook_id) return;
  if (!WRITTEN.includes(Number(message.type ?? 0))) return;
  const key = Discord.messageKey(bot, String(message.id));
  if (await ConversationRepository.findMessageByExternalId(key)) return;
  const channel = await ChannelRepository.findByExternalId(bot);
  if (!channel) return;

  const person = learnPerson(author, message.member);
  const place = String(message.channel_id);
  const inGuild = asString(message.guild_id) !== null;
  if (inGuild && !channel.groups) return;
  const files = filesOf(message);
  const text = readable(message, bot, channel.name).slice(0, MAX_CONTENT);
  if (!text && files.length === 0) return;

  const at = new Date(asString(message.timestamp) ?? Date.now());
  const room = inGuild ? await roomOf(bot, place) : null;
  const { conversation, created } = await touchConversation({
    channelId: channel.id,
    platform: "DISCORD",
    contactId: room ? await groupOf(room) : await customerOf(person),
    externalId: place,
    refreshExternalId: true,
    at,
    sender: "USER",
  });
  if (created && room?.parentId) {
    await likeItsChannel(channel.id, conversation.id, room.parentId);
  }

  const reference = message.message_reference;
  // Type 1 is one that was passed on, and answers nothing.
  const quoted =
    isObject(reference) && Number(reference.type ?? 0) === 0
      ? asString(reference.message_id)
      : null;
  const quote = await quoteOf(
    conversation.id,
    quoted && Discord.messageKey(bot, quoted)
  );
  let first: string | null = null;
  for (const [i, file] of (files.length > 0 ? files : [null]).entries()) {
    const stored = await storeMessage({
      conversationId: conversation.id,
      sender: "USER",
      content: i === 0 ? text : "",
      externalMessageId: i === 0 ? key : `${key}#${i + 1}`,
      // In the order they were attached.
      createdAt: new Date(at.getTime() + i),
      ...(room
        ? { authorId: authorKey(person.id), authorName: person.name }
        : {}),
      ...(file
        ? {
            mediaType: file.type,
            mediaId: `discord:${String(message.id)}:${file.id}`,
            mediaFilename: file.type === "document" ? file.name : null,
            mediaMimeType: file.mime,
          }
        : {}),
      ...(i === 0 ? quote : {}),
    });
    if (!stored) continue;
    first ??= stored.id;
    const row = file
      ? await ConversationRepository.updateMessage(stored.id, {
          mediaUrl: apiUrl.crm.messageMedia(stored.id),
        })
      : stored;
    await announceMessage(
      "DISCORD",
      conversation.id,
      row,
      created && first === stored.id
    );
  }
  if (!first) return;
  if (!room) {
    await Automations.onMessage({
      ...conversation,
      text,
      at,
      isFirst: created,
    });
    return;
  }
  if (channel.answersGroups && Date.now() - at.getTime() < CALL_AGE_MS) {
    AiReply.heardInGroup(conversation.id, {
      id: first,
      author: authorKey(person.id),
      isCall:
        isTagged(message, bot) ||
        quote.quotedSender === "AI" ||
        (await AiReply.isCalled(text, channel.callWords)),
    });
  }
}

/** A new thread is one the AI answers in when it does in the channel it is in. */
async function likeItsChannel(
  channelId: string,
  conversationId: string,
  parentId: string
) {
  const parent = await ContactRepository.findByDiscordId(parentId);
  const chat =
    parent &&
    (await ConversationRepository.findByChannelAndContact(
      channelId,
      parent.id
    ));
  if (!chat) return;
  await ConversationRepository.update(conversationId, {
    answersHere: chat.answersHere,
    status: chat.status === "AI_HANDLED" ? "AI_HANDLED" : "AGENT_HANDLED",
  });
}

/** How many files one message can have. */
const MOST_FILES = 10;
/** A message and its files, which are messages of their own here. */
const partsOf = (bot: string, id: string) => {
  const key = Discord.messageKey(bot, id);
  return [
    key,
    ...Array.from({ length: MOST_FILES - 1 }, (_, i) => `${key}#${i + 2}`),
  ];
};

async function handleEdit(bot: string, message: TJson) {
  // Discord says so as well when it has made a picture of a link.
  if (!asString(message.edited_timestamp) || !isObject(message.author)) return;
  const target = await ConversationRepository.findMessageByExternalId(
    Discord.messageKey(bot, String(message.id))
  );
  if (target?.sender !== "USER") return;
  const chat = await ConversationRepository.findForSending(
    target.conversationId
  );
  if (!chat) return;
  const content = readable(message, bot, chat.channel.name).slice(
    0,
    MAX_CONTENT
  );
  if (content === target.content) return;
  const updates = { content, editedAt: new Date() };
  await ConversationRepository.updateMessage(target.id, updates);
  Realtime.publish("DISCORD", "message_updated", {
    conversationId: target.conversationId,
    messageId: target.id,
    updates,
  });
}

/** By whoever wrote it, or by someone who looks after the server. */
async function handleDelete(bot: string, ids: string[]) {
  for (const id of ids) {
    for (const row of await ConversationRepository.findByExternalIds(
      partsOf(bot, id)
    )) {
      if (row.isDeleted) continue;
      const updates = { isDeleted: true };
      await ConversationRepository.updateMessage(row.id, updates);
      Realtime.publish("DISCORD", "message_updated", {
        conversationId: row.conversationId,
        messageId: row.id,
        updates,
      });
    }
  }
}

/** Discord lets someone react more than once; here the last one counts. */
async function handleReaction(bot: string, data: TJson, isAdded: boolean) {
  const user = String(data.user_id);
  if (user === bot || !isObject(data.emoji)) return;
  const name = asString(data.emoji.name) ?? "";
  const emoji = data.emoji.id ? `:${name}:` : name;
  const key = Discord.messageKey(bot, String(data.message_id));
  const who = authorKey(user);
  if (!isAdded) {
    const target = await ConversationRepository.findMessageByExternalId(key);
    const theirs = asArray(target?.reactions).find(
      (one) => isObject(one) && one.senderId === who
    );
    if (!isObject(theirs) || theirs.emoji !== emoji) return;
  }
  const member = isObject(data.member) ? data.member : {};
  if (isObject(member.user)) learnPerson(member.user, member);
  await applyReaction(
    "DISCORD",
    key,
    who,
    isAdded ? emoji : "",
    people.get(user)?.name
  );
}

// --- After a while without a connection --------------------------------------------------

type TLeft = Awaited<
  ReturnType<typeof ConversationRepository.lastHeard>
>[number];

/** Those with the newest messages. Of a server, only the ones with something new are asked. */
const MOST_DIRECT = 50;
const MOST_ROOMS = 200;

async function lastHeard(bot: string): Promise<TLeft[]> {
  const channel = await ChannelRepository.findByExternalId(bot);
  if (!channel) return [];
  return [
    ...(await ConversationRepository.lastHeard(channel.id, false, MOST_DIRECT)),
    ...(channel.groups
      ? await ConversationRepository.lastHeard(channel.id, true, MOST_ROOMS)
      : []),
  ];
}

async function catchUp(bot: string, left: TLeft[]) {
  for (const { externalId: place, isGroup, key } of left) {
    const after = Discord.idOf(key);
    const lastId = isGroup ? rooms.get(place)?.lastId : null;
    if (lastId && !Discord.isAfter(lastId, after)) continue;
    try {
      const missed = await Discord.since(bot, place, after);
      const guildId = isGroup ? (await roomOf(bot, place)).guildId : null;
      for (const message of missed) {
        await receive(bot, {
          ...message,
          ...(guildId ? { guild_id: guildId } : {}),
        });
      }
    } catch (error) {
      if (!(error instanceof Discord.DiscordError)) throw error;
      // The channel is gone, or the bot may not see it any more.
      log.warn("What was missed on Discord could not be read", {
        reason: error.message,
      });
    }
  }
}

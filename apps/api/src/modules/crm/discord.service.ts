import {
  apiUrl,
  dmsOf,
  type TCrmDiscord,
  type TDiscordMention,
} from "@palaloe/contracts";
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
import * as Sight from "./sight";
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
const { Cards, Servers } = Discord;
const { people, rooms, guilds, roles, roleKey, authorKey } = Discord.Names;

// --- Every bot that is connected -------------------------------------------------------

type TLive = { token: string; stop: () => void; done: () => Promise<void> };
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
    if (!accounts.some(({ account }) => account === bot)) Servers.forget(bot);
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
      done: () => tail,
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

/** When all that came in so far was dealt with. */
export async function settled(): Promise<void> {
  await Promise.all([...live.values()].map(({ done }) => done()));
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
  if (Servers.hear(bot, type, data, Discord.iconUrl)) sayServersChanged(bot);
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

/** Several things change at once as a server tells of itself: that is said once. */
const SETTLE_MS = 400;
const changing = new Map<string, ReturnType<typeof setTimeout>>();
function sayServersChanged(bot: string) {
  if (changing.has(bot)) return;
  const timer = setTimeout(async () => {
    changing.delete(bot);
    const channel = await ChannelRepository.findByExternalId(bot).catch(
      () => null
    );
    if (channel) {
      await keepPlaces(bot, channel.id).catch((error) =>
        log.error("Where chats are was not kept", { error })
      );
      Realtime.publish("DISCORD", "servers_changed", { channelId: channel.id });
    }
  }, SETTLE_MS);
  timer.unref?.();
  changing.set(bot, timer);
}

// --- Who and where ------------------------------------------------------------------------

/**
 * What a chat is in, for whoever some of it is closed to. Written down with the chat:
 * Discord tells of its channels only while the bot is connected.
 */
export const withinOf = (
  bot: string,
  channelId: string,
  place: string,
  isRoom: boolean
): string[] =>
  isRoom
    ? (Servers.pathOf(bot, place, rooms.get(place)?.parentId) ?? [
        Sight.NOWHERE,
      ])
    : [dmsOf(channelId)];

const ASKED_AT_ONCE = 50;
/** A channel was moved to another category, or is only now known. */
async function keepPlaces(bot: string, channelId: string) {
  const chats = await prisma.crmConversation.findMany({
    where: { channelId, contact: { isGroup: true } },
    select: { id: true, externalId: true, within: true },
  });
  let asked = 0;
  for (const { id, externalId, within } of chats) {
    // A thread that went to sleep long ago: only Discord knows where it is.
    const isLost =
      within[0] === Sight.NOWHERE &&
      !Servers.find(bot, externalId) &&
      !rooms.get(externalId);
    if (isLost && asked++ < ASKED_AT_ONCE) {
      await roomOf(bot, externalId).catch(() => null);
    }
    const now = Servers.pathOf(
      bot,
      externalId,
      rooms.get(externalId)?.parentId ??
        // A thread that went to sleep is where it was.
        (within.length > 2 ? within.at(-2) : null)
    );
    if (!now || now.join() === within.join()) continue;
    await prisma.crmConversation.update({
      where: { id },
      data: { within: now },
    });
  }
}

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

export async function roomOf(bot: string, id: string) {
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

export function learnPerson(user: TJson, member?: unknown) {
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

export async function groupOf(room: Discord.Names.TRoom) {
  const { id } = await contactOf(room.id, {
    name: titleOf(room),
    isGroup: true,
  });
  const guild = room.guildId ? guilds.get(room.guildId) : undefined;
  if (guild) Pictures.wantOfContact(id, async () => guild.icon);
  return id;
}

// --- Messages -------------------------------------------------------------------------------

/** Written by someone, an answer to something, and what a program says to a command. */
const WRITTEN = [0, 19, 20, 23];
/** How a thread begins: the message it was started on, which is in another channel. */
const STARTER = 21;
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

/** With names for the IDs that Discord has in it, and what those names stand for. */
export function worded(message: TJson, bot: string, botName: string) {
  const mentions = new Map<string, TDiscordMention>();
  const named = (
    kind: TDiscordMention["kind"],
    id: string,
    name: string,
    more: { isAnimated?: boolean } = {}
  ) => {
    const text =
      kind === "emoji" ? `:${name}:` : `${kind === "room" ? "#" : "@"}${name}`;
    mentions.set(`${kind}:${id}`, { kind, id, text, ...more });
    return text;
  };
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
  const roleName = (id: string) =>
    Servers.of(bot)
      .map(({ roles: there }) => there.get(id)?.name)
      .find(Boolean) ?? "role";
  const plain = (said: string) =>
    said
      .replace(/<@!?(\d+)>/g, (_, id: string) =>
        named(
          "person",
          id,
          id === bot
            ? botName
            : (mentioned.get(id) ?? people.get(id)?.name ?? "someone")
        )
      )
      .replace(/<@&(\d+)>/g, (_, id: string) =>
        named("role", id, id === roleOf(message, bot) ? botName : roleName(id))
      )
      .replace(/<#(\d+)>/g, (_, id: string) =>
        named("room", id, rooms.get(id)?.name ?? "channel")
      )
      .replace(/<(a?):(\w+):(\d+)>/g, (_, animated, name, id) =>
        named("emoji", id, name, animated ? { isAnimated: true } : {})
      )
      .replace(/<\/([^:>]+):\d+>/g, "/$1")
      .replace(/<t:(\d{1,12})(?::\w)?>/g, (_, stamp: string) => timeOf(stamp));
  const text = [message, Discord.passedOn(message)]
    .flatMap((one) => (one ? [asString(one.content), Cards.wordsIn(one)] : []))
    .filter(Boolean)
    .join("\n");
  const sticker = asArray(message.sticker_items).find(isObject);
  const poll = isObject(message.poll) ? message.poll.question : null;
  const said = [
    plain(text),
    sticker ? `[Sticker: ${asString(sticker.name) ?? "?"}]` : "",
    isObject(poll) ? `[Poll: ${asString(poll.text) ?? "?"}]` : "",
  ]
    .filter(Boolean)
    .join("\n")
    .trim();
  if (message.mention_everyone === true) {
    for (const id of ["everyone", "here"]) {
      if (said.includes(`@${id}`)) named("everyone", id, id);
    }
  }
  const cards = Cards.cardsIn(message, plain);
  return { text: said, cards, mentions: [...mentions.values()] };
}
export const readable = (message: TJson, bot: string, botName: string) =>
  worded(message, bot, botName).text;

type TFile = { id: string; name: string; type: string; mime: string | null };
const filesOf = (message: TJson): TFile[] =>
  [...Discord.filesIn(message), ...Cards.picturesIn(message)].map((file) => {
    const mime = asString(file.content_type)?.split(";")[0] ?? null;
    const isVoice = [message, Discord.passedOn(message)].some(
      (one) => (Number(one?.flags ?? 0) & VOICE_MESSAGE) !== 0
    );
    const kind = /^(image|video|audio)\//.exec(mime ?? "")?.[1];
    return {
      id: String(file.id),
      name: asString(file.filename) ?? "file",
      type: file.isPicture ? "image" : isVoice ? "audio" : (kind ?? "document"),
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

/** It is on its way out from here, and not yet kept: what is fetched leaves it alone. */
const JUST_SENT_MS = 15_000;

type TConversation = NonNullable<
  Awaited<ReturnType<typeof ConversationRepository.findByPlace>>
>;

/**
 * A message as it comes in. With `into` it is one of before, fetched as someone opens
 * that chat: it is put there, and nothing follows from it.
 */
export async function receive(
  bot: string,
  given: TJson,
  into?: TConversation
): Promise<void> {
  const isPast = into !== undefined;
  const start = given.referenced_message;
  // Shown where a thread begins, and nothing anyone says now: it was heard, and maybe
  // answered, where it was written.
  const isStart = Number(given.type) === STARTER;
  if (isStart && !isPast) return;
  const message =
    isStart && isObject(start)
      ? {
          ...start,
          id: given.id,
          channel_id: given.channel_id,
          guild_id: given.guild_id,
          message_reference: undefined,
          type: 0,
        }
      : given;
  const { author } = message;
  if (!isObject(author)) return;
  if (!WRITTEN.includes(Number(message.type ?? 0))) return;
  // What we send ourselves is kept as it goes out.
  if (Discord.isOurOwn(message)) return;
  const key = Discord.messageKey(bot, String(message.id));
  if (await ConversationRepository.findMessageByExternalId(key)) return;
  const at = new Date(asString(message.timestamp) ?? Date.now());
  /** Our bot, but another program had it say this: the team sees it like its own. */
  const isOurs = author.id === bot;
  if (isOurs && isPast && Date.now() - at.getTime() < JUST_SENT_MS) return;
  const isBot = !isOurs && (author.bot === true || Boolean(message.webhook_id));
  const channel = await ChannelRepository.findByExternalId(bot);
  if (!channel) return;

  const person = learnPerson(author, message.member);
  const place = String(message.channel_id);
  const inGuild = asString(message.guild_id) !== null;
  if (inGuild && !channel.groups) return;
  const files = filesOf(message);
  const { text: said, cards, mentions } = worded(message, bot, channel.name);
  const text = said.slice(0, MAX_CONTENT);
  if (!text && !cards && files.length === 0) return;

  const room = inGuild ? await roomOf(bot, place) : null;
  const sender = isOurs ? ("AGENT" as const) : ("USER" as const);
  let conversation = into;
  let created = false;
  if (!conversation) {
    // Other programs are not customers: they are shown where a chat is, and begin none.
    if (isBot && !(room && (await chatOf(channel.id, room.id)))) return;
    const contactId = room
      ? await groupOf(room)
      : isOurs
        ? await customerAt(bot, channel.id, place)
        : await customerOf(person);
    if (!contactId) return;
    ({ conversation, created } = await touchConversation({
      channelId: channel.id,
      platform: "DISCORD",
      contactId,
      externalId: place,
      refreshExternalId: true,
      within: withinOf(bot, channel.id, place, room !== null),
      at,
      // A program opens nothing again that had ended.
      sender: isBot ? "AGENT" : sender,
    }));
    if (created && room?.parentId) {
      await likeItsChannel(channel.id, conversation.id, room.parentId);
    }
  }
  const extras: TCrmDiscord = {
    ...(mentions.length > 0 ? { mentions } : {}),
    ...(isBot ? { isBot } : {}),
  };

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
  // People in a channel are not answered by a program that reports there.
  const isNews = !isBot && !(isOurs && room);
  for (const [i, file] of (files.length > 0 ? files : [null]).entries()) {
    const row = {
      conversationId: conversation.id,
      sender,
      content: i === 0 ? text : "",
      externalMessageId: i === 0 ? key : `${key}#${i + 1}`,
      // In the order they were attached.
      createdAt: new Date(at.getTime() + i),
      ...(isOurs
        ? { authorName: channel.name, deliveryStatus: "SENT" as const }
        : room
          ? { authorId: authorKey(person.id), authorName: person.name }
          : {}),
      ...(i === 0 && cards ? { native: cards } : {}),
      ...(i === 0 && Object.keys(extras).length > 0 ? { discord: extras } : {}),
      ...(file
        ? {
            mediaType: file.type,
            mediaId: `discord:${String(message.id)}:${file.id}`,
            mediaFilename: file.type === "document" ? file.name : null,
            mediaMimeType: file.mime,
          }
        : {}),
      ...(i === 0 ? quote : {}),
    };
    const stored = await storeMessage(row, { isNews, isPast });
    if (!stored) continue;
    first ??= stored.id;
    const shown = file
      ? await ConversationRepository.updateMessage(stored.id, {
          mediaUrl: apiUrl.crm.messageMedia(stored.id),
        })
      : stored;
    if (isPast) continue;
    await announceMessage(
      "DISCORD",
      conversation.id,
      shown,
      created && first === stored.id,
      isBot
    );
  }
  if (!first || isPast || isOurs || isBot) return;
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

/** The chat with a channel of a server, when there is one. */
export async function chatOf(channelId: string, roomId: string) {
  const contact = await ContactRepository.findByDiscordId(roomId);
  return (
    contact &&
    (await ConversationRepository.findByChannelAndContact(
      channelId,
      contact.id
    ))
  );
}

/** Whom a private chat is with, when it is us who wrote in it. */
async function customerAt(bot: string, channelId: string, place: string) {
  const known = await ConversationRepository.findByPlace(channelId, place);
  if (known) return known.contactId;
  const { recipients } = await Discord.channelOf(bot, place);
  const other = asArray(recipients).find(isObject);
  return other ? customerOf(learnPerson(other)) : null;
}

/** A new thread is one the AI answers in when it does in the channel it is in. */
export async function likeItsChannel(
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

/** A program may answer a command for this long after it was asked. */
const ANSWERS_MS = 15 * 60_000;

async function handleEdit(bot: string, message: TJson) {
  if (!isObject(message.author)) return;
  const id = String(message.id);
  const target = await ConversationRepository.findMessageByExternalId(
    Discord.messageKey(bot, id)
  );
  if (!target) {
    // "… is thinking" says nothing yet; what it thought of comes as a change.
    const age = Date.now() - Discord.Servers.timeOf(id).getTime();
    if (message.author.bot === true && age < ANSWERS_MS) {
      await receive(bot, message);
    }
    return;
  }
  // Discord says so as well when it has made a picture of a link.
  const isChanged = asString(message.edited_timestamp) !== null;
  const isOutside =
    target.sender === "AGENT" && !target.senderUserId && !target.isAutomatic;
  if (!isChanged || !(target.sender === "USER" || isOutside)) return;
  const chat = await ConversationRepository.findForSending(
    target.conversationId
  );
  if (!chat) return;
  const { text, cards, mentions } = worded(message, bot, chat.channel.name);
  const content = text.slice(0, MAX_CONTENT);
  const before = target.discord as TCrmDiscord | null;
  if (
    content === target.content &&
    JSON.stringify(cards) === JSON.stringify(target.native)
  ) {
    return;
  }
  const updates = {
    content,
    editedAt: new Date(),
    discord: { ...before, mentions },
    ...(cards ? { native: cards } : {}),
  };
  const row = await ConversationRepository.updateMessage(target.id, updates);
  const { editedAt, discord, native } = row;
  Realtime.publish("DISCORD", "message_updated", {
    conversationId: target.conversationId,
    messageId: target.id,
    updates: { content, editedAt, discord, native },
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

import type { TDiscordRoomKind } from "@palaloe/contracts";
import type { TJson } from "./rest";

/**
 * What is in each server a bot is in, kept as Discord tells of it: its channels in
 * their order, what the bot may do in them, its roles and its emojis. Nothing of it is
 * stored: Discord tells it all again when the connection begins anew.
 */

const isObject = (value: unknown): value is TJson =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const objects = (value: unknown): TJson[] =>
  Array.isArray(value) ? value.filter(isObject) : [];
const text = (value: unknown) =>
  typeof value === "string" && value !== "" ? value : null;
const bits = (value: unknown): bigint => {
  try {
    return BigInt(String(value ?? 0));
  } catch {
    return 0n;
  }
};

const KINDS: Record<number, TDiscordRoomKind | "category"> = {
  0: "text",
  2: "voice",
  4: "category",
  5: "announcement",
  10: "thread",
  11: "thread",
  12: "thread",
  13: "stage",
  15: "forum",
  16: "media",
};
/** Its name is not told, as the bot may not see it. */
const HIDDEN = 1 << 17;
const PINNED = 1 << 1;
const NEEDS_TAG = 1 << 4;

export type TPlace = {
  id: string;
  /** Null for one we know nothing of. */
  kind: TDiscordRoomKind | "category" | null;
  name: string;
  /** Of a channel its category, of a thread its channel. */
  parentId: string | null;
  position: number;
  topic: string | null;
  lastId: string | null;
  overwrites: { id: string; allow: bigint; deny: bigint }[];
  isHidden: boolean;
  /** A forum's tags, or which of them a post has. */
  tags: { id: string; name: string; emoji: string | null }[];
  tagIds: string[];
  needsTag: boolean;
  ownerId: string | null;
  replies: number;
  isPinned: boolean;
  isArchived: boolean;
  isLocked: boolean;
};
export type TRole = {
  id: string;
  name: string;
  position: number;
  permissions: bigint | null;
  colour: string | null;
  /** It is the one Discord made for a program: nobody else has it. */
  isOfBot: boolean;
  isMentionable: boolean;
};
export type TServer = {
  id: string;
  name: string;
  icon: string | null;
  ownerId: string | null;
  /** The roles the bot itself has. */
  mine: string[];
  roles: Map<string, TRole>;
  places: Map<string, TPlace>;
  emojis: { id: string; name: string; isAnimated: boolean }[];
};

const servers = new Map<string, Map<string, TServer>>();
/** Servers that have not yet said what is in them, by bot. */
const unheard = new Map<string, Set<string>>();

export const of = (bot: string): TServer[] => [
  ...(servers.get(bot)?.values() ?? []),
];
export const isReady = (bot: string) => unheard.get(bot)?.size === 0;
export const forget = (bot: string) => {
  servers.delete(bot);
  unheard.delete(bot);
};
/** Where a channel or a thread is. */
export function find(bot: string, id: string) {
  for (const server of servers.get(bot)?.values() ?? []) {
    const place = server.places.get(id);
    if (place) return { server, place };
  }
  return null;
}

/**
 * What a channel or a thread is in, from the server down to itself. `parentId` for a
 * thread that went to sleep, which is in no list any more. Null when nobody can say.
 */
export function pathOf(
  bot: string,
  id: string,
  parentId: string | null = null
): string[] | null {
  const own = find(bot, id);
  const upper = own ? own.place.parentId : parentId;
  const server = (own ?? (parentId ? find(bot, parentId) : null))?.server;
  if (!server) return null;
  const path = [id];
  for (
    let at = upper;
    at && !path.includes(at);
    at = server.places.get(at)?.parentId ?? null
  ) {
    path.unshift(at);
  }
  return [server.id, ...path];
}

const hex = (colour: unknown) =>
  typeof colour === "number" && colour > 0
    ? `#${colour.toString(16).padStart(6, "0")}`
    : null;

export function placeOf(data: TJson): TPlace {
  const flags = Number(data.flags ?? 0);
  const thread = isObject(data.thread_metadata) ? data.thread_metadata : {};
  return {
    id: String(data.id),
    kind: KINDS[Number(data.type)] ?? null,
    name: text(data.name) ?? "channel",
    parentId: text(data.parent_id),
    position: Number(data.position ?? 0),
    topic: text(data.topic),
    lastId: text(data.last_message_id),
    overwrites: objects(data.permission_overwrites).map((one) => ({
      id: String(one.id),
      allow: bits(one.allow),
      deny: bits(one.deny),
    })),
    isHidden: (flags & HIDDEN) !== 0,
    tags: objects(data.available_tags).map((tag) => ({
      id: String(tag.id),
      name: text(tag.name) ?? "",
      emoji: tag.emoji_id ? null : text(tag.emoji_name),
    })),
    tagIds: Array.isArray(data.applied_tags)
      ? data.applied_tags.map(String)
      : [],
    needsTag: (flags & NEEDS_TAG) !== 0,
    ownerId: text(data.owner_id),
    // The first message of a post is not a reply to it.
    replies: Number(data.message_count ?? 0),
    isPinned: (flags & PINNED) !== 0,
    isArchived: thread.archived === true,
    isLocked: thread.locked === true,
  };
}

const roleOf = (role: TJson): TRole => ({
  id: String(role.id),
  name: text(role.name) ?? "role",
  position: Number(role.position ?? 0),
  permissions: role.permissions === undefined ? null : bits(role.permissions),
  colour:
    hex(role.color) ??
    hex(isObject(role.colors) ? role.colors.primary_color : null),
  isOfBot: role.managed === true || isObject(role.tags),
  isMentionable: role.mentionable === true,
});
const emojisOf = (list: unknown) =>
  objects(list)
    .filter((one) => one.available !== false && one.id)
    .map((one) => ({
      id: String(one.id),
      name: text(one.name) ?? "emoji",
      isAnimated: one.animated === true,
    }));

/** Takes in one event. Resolves to whether the list of channels looks different now. */
export function hear(
  bot: string,
  type: string,
  data: TJson,
  iconOf: (guild: string, hash: unknown) => string | null
): boolean {
  const mine = servers.get(bot) ?? new Map<string, TServer>();
  servers.set(bot, mine);
  const server = mine.get(String(data.guild_id ?? data.id));
  switch (type) {
    case "READY": {
      const ids = objects(data.guilds).map(({ id }) => String(id));
      unheard.set(bot, new Set(ids));
      for (const id of mine.keys()) if (!ids.includes(id)) mine.delete(id);
      return true;
    }
    case "GUILD_CREATE": {
      const id = String(data.id);
      unheard.get(bot)?.delete(id);
      if (data.unavailable === true || !text(data.name)) return true;
      const me = objects(data.members).find(
        ({ user }) => isObject(user) && user.id === bot
      );
      mine.set(id, {
        id,
        name: text(data.name) as string,
        icon: iconOf(id, data.icon),
        ownerId: text(data.owner_id),
        mine: Array.isArray(me?.roles) ? me.roles.map(String) : [],
        roles: new Map(
          objects(data.roles).map((role) => [String(role.id), roleOf(role)])
        ),
        places: new Map(
          [...objects(data.channels), ...objects(data.threads)].map((one) => [
            String(one.id),
            placeOf(one),
          ])
        ),
        emojis: emojisOf(data.emojis),
      });
      return true;
    }
    case "GUILD_DELETE":
      unheard.get(bot)?.delete(String(data.id));
      // Out for a while is not gone.
      return data.unavailable === true ? false : mine.delete(String(data.id));
  }
  if (!server) return false;
  switch (type) {
    case "GUILD_UPDATE":
      server.name = text(data.name) ?? server.name;
      server.icon = iconOf(server.id, data.icon);
      return true;
    case "GUILD_EMOJIS_UPDATE":
      server.emojis = emojisOf(data.emojis);
      return true;
    case "GUILD_ROLE_CREATE":
    case "GUILD_ROLE_UPDATE":
      if (!isObject(data.role)) return false;
      server.roles.set(String(data.role.id), roleOf(data.role));
      return true;
    case "GUILD_ROLE_DELETE":
      return server.roles.delete(String(data.role_id));
    case "GUILD_MEMBER_UPDATE":
      if (!isObject(data.user) || data.user.id !== bot) return false;
      server.mine = Array.isArray(data.roles) ? data.roles.map(String) : [];
      return true;
    case "CHANNEL_CREATE":
    case "CHANNEL_UPDATE":
    case "THREAD_CREATE":
    case "THREAD_UPDATE": {
      const place = placeOf(data);
      place.lastId ??= server.places.get(place.id)?.lastId ?? null;
      // One that went to sleep leaves the list, as it does on Discord.
      if (place.isArchived) return server.places.delete(place.id);
      server.places.set(place.id, place);
      return true;
    }
    case "CHANNEL_DELETE":
    case "THREAD_DELETE": {
      const id = String(data.id);
      for (const { id: thread, kind, parentId } of server.places.values()) {
        if (kind === "thread" && parentId === id) server.places.delete(thread);
      }
      return server.places.delete(id);
    }
    case "THREAD_LIST_SYNC":
      for (const thread of objects(data.threads)) {
        server.places.set(String(thread.id), placeOf(thread));
      }
      return true;
    case "MESSAGE_CREATE": {
      const place = server.places.get(String(data.channel_id));
      if (!place) return false;
      place.lastId = String(data.id);
      if (place.kind === "thread") place.replies++;
      return false;
    }
  }
  return false;
}

// --- What the bot may do ------------------------------------------------------------------

const MAY = {
  administer: 1n << 3n,
  see: 1n << 10n,
  write: 1n << 11n,
  tagEveryone: 1n << 17n,
  connect: 1n << 20n,
  writeInThreads: 1n << 38n,
} as const;
const ALL = ~0n;

/** https://docs.discord.com/developers/topics/permissions#permission-overwrites */
function mayIn(bot: string, server: TServer, place: TPlace): bigint {
  const everyone = server.roles.get(server.id);
  // Discord always says so; a server that does not is taken as open.
  if (!everyone || everyone.permissions === null) return ALL;
  if (server.ownerId === bot) return ALL;
  let may = everyone.permissions;
  for (const id of server.mine) may |= server.roles.get(id)?.permissions ?? 0n;
  if (may & MAY.administer) return ALL;
  const apply = (ids: string[]) => {
    const those = place.overwrites.filter(({ id }) => ids.includes(id));
    for (const { deny } of those) may &= ~deny;
    for (const { allow } of those) may |= allow;
  };
  apply([server.id]);
  apply(server.mine);
  apply([bot]);
  return may;
}

/** What the bot may do in a channel; in a thread, by the channel it is in. */
export function rights(bot: string, server: TServer, place: TPlace) {
  const isThread = place.kind === "thread";
  const channel = isThread
    ? (server.places.get(place.parentId ?? "") ?? place)
    : place;
  const may = mayIn(bot, server, channel);
  const isSpoken = channel.kind === "voice" || channel.kind === "stage";
  const sees =
    !channel.isHidden &&
    (may & MAY.see) !== 0n &&
    (!isSpoken || (may & MAY.connect) !== 0n);
  const canWrite =
    sees &&
    !place.isLocked &&
    (may & (isThread ? MAY.writeInThreads : MAY.write)) !== 0n;
  return {
    sees,
    canWrite,
    canTagEveryone: canWrite && (may & MAY.tagEveryone) !== 0n,
  };
}

/** Channels have no time of their own, but Discord's numbers do. */
export const timeOf = (snowflake: string): Date =>
  new Date(Number((BigInt(snowflake) >> 22n) + 1_420_070_400_000n));

/** The categories in their order, with the channels the bot sees in theirs. */
export function arranged(bot: string, server: TServer) {
  const seen = [...server.places.values()].filter(
    (place) =>
      place.kind !== null &&
      place.kind !== "category" &&
      rights(bot, server, place).sees
  );
  // Places to talk come after places to write, whatever their number says.
  const isSpoken = ({ kind }: TPlace) => kind === "voice" || kind === "stage";
  const inOrder = (a: TPlace, b: TPlace) =>
    Number(isSpoken(a)) - Number(isSpoken(b)) ||
    a.position - b.position ||
    (BigInt(a.id) < BigInt(b.id) ? -1 : 1);
  const channels = seen.filter(({ kind }) => kind !== "thread").sort(inOrder);
  const threads = seen.filter(({ kind }) => kind === "thread");
  const categories = [...server.places.values()]
    .filter(({ kind }) => kind === "category")
    .sort(inOrder);
  const inside = (id: string | null) =>
    channels.filter(({ parentId }) =>
      id === null
        ? !parentId || !categories.some((one) => one.id === parentId)
        : parentId === id
    );
  return [
    { id: server.id, name: null, channels: inside(null) },
    ...categories.map(({ id, name }) => ({ id, name, channels: inside(id) })),
  ]
    .filter((one) => one.channels.length > 0)
    .map((one) => ({
      ...one,
      channels: one.channels.map((channel) => ({
        channel,
        threads: threads
          .filter(({ parentId }) => parentId === channel.id)
          .sort((a, b) =>
            BigInt(a.lastId ?? a.id) > BigInt(b.lastId ?? b.id) ? -1 : 1
          ),
      })),
    }));
}

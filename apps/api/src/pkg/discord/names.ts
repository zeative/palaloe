/**
 * What Discord told us of people, rooms and servers, for as long as this runs. A
 * message names them by their IDs only.
 */

export type TPerson = {
  username: string;
  /** As they call themselves. */
  name: string;
  avatar: string | null;
};
export type TGuild = {
  id: string;
  name: string;
  icon: string | null;
};
export type TRoom = {
  id: string;
  name: string;
  guildId: string | null;
  /** Of a thread: the channel it is in. */
  parentId: string | null;
  /** The last message there when Discord told us of it. */
  lastId: string | null;
};

/** The one that was not heard of the longest goes first. */
class Known<T> {
  private readonly all = new Map<string, T>();
  constructor(private readonly most: number) {}
  get = (id: string) => this.all.get(id);
  set(id: string, one: T) {
    this.all.delete(id);
    this.all.set(id, one);
    const [oldest] = this.all.keys();
    if (this.all.size > this.most && oldest) this.all.delete(oldest);
  }
  delete = (id: string) => this.all.delete(id);
}

export const people = new Known<TPerson>(20_000);
export const rooms = new Known<TRoom>(20_000);
export const guilds = new Known<TGuild>(2_000);
/** The role Discord made for a bot in a server, by both: some tag that one. */
export const roles = new Known<string>(2_000);
export const roleKey = (bot: string, guild: string) => `${bot}:${guild}`;

/** Someone in a group is told from the others by "discord:123". */
const PREFIX = "discord:";
export const authorKey = (id: string) => `${PREFIX}${id}`;
export const authorOf = (key: string | null | undefined) =>
  key?.startsWith(PREFIX) ? key.slice(PREFIX.length) : null;
/** Unique on Discord, unlike what they call themselves. */
export const usernameOf = (key: string | null | undefined) => {
  const id = authorOf(key);
  return (id && people.get(id)?.username) || null;
};

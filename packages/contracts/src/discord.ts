import { z } from "zod";

/**
 * Discord as the inbox has it: servers with their channels, forums and threads, and
 * who can be tagged there.
 */

/** Discord's own numbers, of people, channels and messages alike. */
const snowflake = z.string().regex(/^\d{1,20}$/);

/** What a message takes there, and a post its title. */
export const DISCORD_TITLE_MAX = 100;
const MENTIONS_MAX = 50;

/**
 * Something in a text that is more than its letters. What people read stands in the text
 * ("@Sari", "#general", ":kopi:"), and here is what it means to Discord.
 */
export const discordMentionSchema = z.strictObject({
  kind: z.enum(["person", "role", "everyone", "room", "emoji"]),
  id: z.union([snowflake, z.enum(["everyone", "here"])]),
  text: z.string().min(2).max(120),
  isAnimated: z.boolean().optional(),
});
export type TDiscordMention = z.output<typeof discordMentionSchema>;
export const discordMentionsSchema = z
  .array(discordMentionSchema)
  .max(MENTIONS_MAX);

/** What only Discord has in a message. */
export type TCrmDiscord = {
  mentions?: TDiscordMention[];
  /** A program wrote it, and not ours. */
  isBot?: boolean;
};

const isWordy = (letter: string | undefined) =>
  !!letter && /[\p{L}\p{N}_]/u.test(letter);

/** A text in pieces: what is plain, and what is tagged. */
export function partsOfText(
  text: string,
  mentions: readonly TDiscordMention[] = []
): (string | TDiscordMention)[] {
  // "@Sari Dewi" before "@Sari".
  const known = mentions.toSorted((a, b) => b.text.length - a.text.length);
  const parts: (string | TDiscordMention)[] = [];
  let plain = "";
  for (let at = 0; at < text.length; ) {
    const one = known.find((it) => {
      if (!text.startsWith(it.text, at)) return false;
      const end = at + it.text.length;
      // "@Sari" is not in "@Sarinah".
      return !(isWordy(text[end - 1]) && isWordy(text[end]));
    });
    if (!one) {
      plain += text[at++];
      continue;
    }
    if (plain) parts.push(plain);
    plain = "";
    parts.push(one);
    at += one.text.length;
  }
  if (plain) parts.push(plain);
  return parts;
}

/** The way Discord wants it. */
export const mentionCode = ({ kind, id, text, isAnimated }: TDiscordMention) =>
  kind === "person"
    ? `<@${id}>`
    : kind === "role"
      ? `<@&${id}>`
      : kind === "room"
        ? `<#${id}>`
        : kind === "emoji"
          ? `<${isAnimated ? "a" : ""}:${text.replaceAll(":", "")}:${id}>`
          : `@${id}`;
export const encodeMentions = (
  text: string,
  mentions?: readonly TDiscordMention[]
) =>
  partsOfText(text, mentions)
    .map((part) => (typeof part === "string" ? part : mentionCode(part)))
    .join("");

// --- Where people write -------------------------------------------------------------------

export type TDiscordRoomKind =
  | "text"
  | "announcement"
  | "voice"
  | "stage"
  /** These two hold posts, and no messages of their own. */
  | "forum"
  | "media"
  /** One in a channel, or a post in a forum. */
  | "thread";
export const holdsPosts = (kind: TDiscordRoomKind) =>
  kind === "forum" || kind === "media";

export type TDiscordTag = {
  id: string;
  name: string;
  /** One of the ordinary ones; those of a server are left out. */
  emoji: string | null;
};

export type TDiscordRoom = {
  id: string;
  name: string;
  kind: TDiscordRoomKind;
  topic: string | null;
  /** Whether the bot may write there: in a forum, begin a post. */
  canWrite: boolean;
  /** Its chat here, once someone wrote in it or opened it. */
  chatId: string | null;
  unread: number;
  /** When something was last said there, as far as Discord told. */
  lastAt: string | null;
};
export type TDiscordChannel = TDiscordRoom & {
  /** Those that are going on, the latest first. */
  threads: TDiscordRoom[];
  /** What a post there can be given, and whether it needs one. */
  tags: TDiscordTag[];
  needsTag: boolean;
};
export type TDiscordServer = {
  id: string;
  name: string;
  icon: string | null;
  /** In the order they have on Discord. The first may have no name: it is in none. */
  categories: {
    id: string;
    name: string | null;
    channels: TDiscordChannel[];
  }[];
  emojis: { id: string; name: string; isAnimated: boolean }[];
};
export type TDiscordTree = {
  /** False while Discord is still telling what there is. */
  isReady: boolean;
  servers: TDiscordServer[];
};

/** A post in a forum, as its page lists it. */
export type TDiscordPost = TDiscordRoom & {
  tags: string[];
  author: string | null;
  /** How it begins. */
  text: string;
  replies: number;
  isPinned: boolean;
  isClosed: boolean;
};
export type TDiscordPosts = {
  posts: TDiscordPost[];
  /** Asks for the older ones; null when there are none. */
  before: string | null;
};

/** Someone or something that can be tagged, as the list under "@" shows it. */
export type TDiscordTaggable = {
  kind: "person" | "role" | "everyone";
  id: string;
  name: string;
  /** Their username, which nobody else has. */
  handle: string | null;
  isBot: boolean;
  /** Of a role. */
  colour: string | null;
};

/** A post in a forum, or a thread on a message. */
export const discordThreadSchema = z.strictObject({
  name: z.string().trim().min(1, "Give it a title").max(DISCORD_TITLE_MAX),
  /** The message here it is about; a post has a text of its own instead. */
  messageId: z.string().min(1).max(64).optional(),
  content: z.string().trim().max(2000).optional(),
  mentions: discordMentionsSchema.optional(),
  tags: z.array(snowflake).max(5).optional(),
});
export type TDiscordThreadRequest = z.input<typeof discordThreadSchema>;

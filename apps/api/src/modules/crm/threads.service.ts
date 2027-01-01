import type { CrmChannel } from "$generated/prisma/client/client";
import * as Connections from "$modules/connections/service";
import { accountsOf } from "$pkg/connections";
import { log } from "$pkg/logger";
import { MetaApiError } from "$pkg/meta";
import { isUniqueViolation } from "$pkg/prisma";
import * as Threads from "$pkg/threads";
import * as Automations from "./automation.engine";
import * as ChannelRepository from "./channel.repository";
import * as ContactRepository from "./contact.repository";
import * as ConversationRepository from "./conversation.repository";
import * as Pictures from "./pictures.service";
import { QUOTE_PREVIEW } from "./text-of";
import { keyOf } from "./threads-id";
import {
  announceMessage,
  quoteOf,
  storeMessage,
  touchConversation,
} from "./webhook.service";

/**
 * Threads in the inbox: what people reply under our posts, and where they name us. One
 * chat for each person, like everywhere else, though all of it is public; each message
 * says what it answers, and leads to where it stands.
 *
 * It is asked for, once a minute. Meta pushes it only to apps it has reviewed.
 */

/** How often, and how far back. Tests go round by hand. */
export const pace = { everyMs: 60_000 };
/** The posts people are still talking under. The others have a turn now and then. */
const NEWEST = 10;
const REPLIES_NEWEST = 5;
const SWEEP_EVERY = 15;
/** Threads shows some of it late. What is here already is not taken twice. */
const OVERLAP_MS = 2 * 60 * 60_000;
/** What was said before it was connected, to have something to go on from. */
const BEFORE_MS = 3 * 24 * 60 * 60_000;
/** An answer that comes later than this is for a person to think about. */
const AI_WITHIN_MS = 6 * 60 * 60_000;
const JUST_NOW_MS = 60_000;
const DEAD_TOKEN = 190;

/** On `CrmChannel.readUpTo`. */
type TReadUpTo = {
  /** When it was connected: what is older is no news. */
  from: string;
  upTo: string;
};

type TWatch = { stop: () => void };
const watched = new Map<string, TWatch>();

/** Reads the profiles that are connected now, and no others. */
export function watchAll(): void {
  const now = new Set(accountsOf("threads").map(({ account }) => account));
  for (const [profile, { stop }] of watched) {
    if (now.has(profile)) continue;
    stop();
    watched.delete(profile);
  }
  for (const profile of now) {
    if (!watched.has(profile)) watched.set(profile, watch(profile));
  }
}

export function stopWatching(): void {
  for (const { stop } of watched.values()) stop();
  watched.clear();
}

function watch(profile: string): TWatch {
  let isOn = true;
  let turns = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const turn = async () => {
    if (await round(profile, turns % SWEEP_EVERY === 0)) turns++;
    if (!isOn) return;
    timer = setTimeout(turn, pace.everyMs);
    timer.unref();
  };
  void turn();
  return {
    stop: () => {
      isOn = false;
      if (timer) clearTimeout(timer);
    },
  };
}

/** Looks once. False when Threads could not be read, which the account then says. */
export async function round(profile: string, isWhole = true): Promise<boolean> {
  try {
    await look(profile, isWhole);
    return true;
  } catch (error) {
    await trouble(profile, error);
    return false;
  }
}

async function trouble(profile: string, error: unknown) {
  log.warn("Threads could not be read", { error });
  // Anything else passes, or the next round says it again.
  if (!(error instanceof MetaApiError) || error.code !== DEAD_TOKEN) return;
  await Connections.noteProblem(
    keyOf(profile),
    "Threads no longer takes this token. Paste a new one."
  ).catch((problem) => log.error("A problem was not kept", { error: problem }));
}

/** One round. `isWhole`: under the older posts as well. */
export async function look(profile: string, isWhole = true): Promise<void> {
  const account = accountsOf("threads").find(
    (one) => one.account === profile
  )?.keys;
  const channel =
    account &&
    (await ChannelRepository.findByExternalId(keyOf(account.profileId)));
  if (!account || !channel) return;
  const startedAt = new Date();
  const read = channel.readUpTo as TReadUpTo | null;
  const from = read ? new Date(read.from) : startedAt;
  const since = read
    ? new Date(new Date(read.upTo).getTime() - OVERLAP_MS)
    : new Date(startedAt.getTime() - BEFORE_MS);

  const posts = await Threads.ours(profile);
  const replies = await Threads.ourReplies(profile);
  const found: Threads.TPosted[] = [];
  const underOurs = posts.filter(({ hasReplies }) => hasReplies);
  for (const { id } of isWhole ? underOurs : underOurs.slice(0, NEWEST)) {
    found.push(...(await Threads.under(profile, id, since)));
  }
  // Under what others posted: where they name us, and what they say to us there.
  found.push(...(await mentionsOf(profile, since)));
  const own = new Set(posts.map(({ id }) => id));
  const away = replies.filter(({ rootId }) => rootId && !own.has(rootId));
  const answered = away.filter(({ hasReplies }) => hasReplies);
  for (const { id } of isWhole ? answered : answered.slice(0, REPLIES_NEWEST)) {
    found.push(...(await Threads.repliesTo(profile, id, since)));
  }
  // What we said there from Threads itself belongs in the chat as well.
  found.push(...away.filter(({ at }) => at >= since));

  /** What they can be answering. */
  const around = new Map(
    [...found, ...replies, ...posts].map((one) => [one.id, one] as const)
  );
  const inOrder = [...new Map(found.map((one) => [one.id, one])).values()].sort(
    (a, b) => a.at.getTime() - b.at.getTime()
  );
  const us = `@${account.username}`.toLowerCase();
  for (const one of inOrder) await take(channel, one, { around, from, us });
  const readUpTo: TReadUpTo = {
    from: from.toISOString(),
    upTo: startedAt.toISOString(),
  };
  await ChannelRepository.update(channel.id, { readUpTo });
  // It answers again, whatever was wrong before.
  await Connections.noteProblem(keyOf(profile), null);
}

async function mentionsOf(
  profile: string,
  since: Date
): Promise<Threads.TPosted[]> {
  try {
    return await Threads.mentions(profile, since);
  } catch (error) {
    // A token without that permission still has the replies.
    if (!(error instanceof MetaApiError) || error.code === DEAD_TOKEN) {
      throw error;
    }
    log.info("Threads does not say who mentions us", { code: error.code });
    return [];
  }
}

async function take(
  channel: CrmChannel,
  said: Threads.TPosted,
  {
    around,
    from,
    us,
  }: { around: Map<string, Threads.TPosted>; from: Date; us: string }
) {
  const key = keyOf(said.id);
  // Nobody can be answered whom Threads does not name.
  if (!said.username) return;
  if (await ConversationRepository.findMessageByExternalId(key)) return;
  const parent = said.repliedTo ? around.get(said.repliedTo) : undefined;
  const answers = said.repliedTo ? keyOf(said.repliedTo) : null;
  const before =
    answers && (await ConversationRepository.findMessageByExternalId(answers));
  const isPast = said.at < from;
  if (said.isOurs || `@${said.username}`.toLowerCase() === us) {
    // A post of ours, or something we said to ourselves, is in no chat. One that only
    // just went out may have been sent from here: that is written down in a moment.
    if (!before || Date.now() - said.at.getTime() < JUST_NOW_MS) return;
    await keep(channel, said, {
      chat: { conversation: { id: before.conversationId }, created: false },
      quote: await quoteOf(before.conversationId, answers),
      isOurs: true,
      isPast,
    });
    return;
  }

  // People talk to each other there, too: that is to be seen, and not to be answered.
  const isToUs =
    !said.repliedTo ||
    parent?.isOurs ||
    (before ? before.sender !== "USER" : false) ||
    said.text.toLowerCase().includes(us);
  const contactId = await upsertContact(said.username);
  const { picture } = said;
  if (picture) Pictures.wantOfContact(contactId, async () => picture);
  const chat = await touchConversation({
    channelId: channel.id,
    platform: "THREADS",
    contactId,
    externalId: said.username,
    at: said.at,
    sender: "USER",
  });
  const isStored = await keep(channel, said, {
    chat,
    quote: {
      ...quoted(parent),
      ...(await quoteOf(chat.conversation.id, answers)),
    },
    isOurs: false,
    isPast,
    isQuiet: !isToUs,
  });
  if (!isStored || isPast || !isToUs) return;
  await Automations.onMessage({
    ...chat.conversation,
    text: said.text,
    at: said.at,
    isFirst: chat.created,
    isForPeople: Date.now() - said.at.getTime() > AI_WITHIN_MS,
  });
}

/** What it is under, when that is in no chat of theirs: our post, or another's. */
function quoted(post: Threads.TPosted | undefined) {
  if (!post) return {};
  return {
    quotedContent: (post.text || "Post").slice(0, QUOTE_PREVIEW),
    quotedSender: post.isOurs ? ("AGENT" as const) : ("USER" as const),
    quotedAuthor: post.isOurs ? null : post.username && `@${post.username}`,
  };
}

async function keep(
  channel: CrmChannel,
  said: Threads.TPosted,
  {
    chat: { conversation, created },
    quote,
    isOurs,
    isPast,
    isQuiet = false,
  }: {
    chat: { conversation: { id: string }; created: boolean };
    quote: object;
    isOurs: boolean;
    isPast: boolean;
    isQuiet?: boolean;
  }
): Promise<boolean> {
  const { id, text, at, link, media } = said;
  const stored = await storeMessage(
    {
      conversationId: conversation.id,
      sender: isOurs ? "AGENT" : "USER",
      content: text,
      externalMessageId: keyOf(id),
      link,
      createdAt: at,
      ...(media ? { mediaType: media.type, mediaUrl: media.url } : {}),
      ...(isOurs ? { deliveryStatus: "SENT" as const } : {}),
      ...quote,
    },
    { isPast, isNews: !isQuiet }
  );
  if (!stored) return false;
  await announceMessage(
    channel.type,
    conversation.id,
    stored,
    created,
    isPast || isQuiet
  );
  return true;
}

async function upsertContact(username: string): Promise<string> {
  const known = await ContactRepository.findByThreadsUsername(username);
  if (known) return known.id;
  try {
    const { id } = await ContactRepository.create({
      name: `@${username}`,
      category: "THREADS",
      threadsUsername: username,
    });
    return id;
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    const raced = await ContactRepository.findByThreadsUsername(username);
    if (!raced) throw error;
    return raced.id;
  }
}

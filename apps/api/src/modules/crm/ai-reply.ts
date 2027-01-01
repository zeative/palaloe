import {
  afterCall,
  CRM_AI_LANGUAGE_AUTO,
  isGenuineEmail,
  isPublicPlatform,
  type TCrmEmail,
  type TCrmKnowledgeFile,
  type TCrmMessageSource,
} from "@palaloe/contracts";
import * as Ai from "$pkg/ai";
import { log } from "$pkg/logger";
import { compose, settingsFor } from "./ai-compose";
import type { TReplyVerdict } from "./ai-prompt";
import * as AiSettingsRepository from "./ai-settings.repository";
import * as AiSpent from "./ai-spent";
import { languageOf } from "./call-language";
import * as Comments from "./comments.service";
import * as ConversationRepository from "./conversation.repository";
import {
  replyBlocker,
  type TConversationForSending,
} from "./conversation.service";
import * as Events from "./events.service";
import * as Memory from "./memory.service";
import * as Outbound from "./outbound";
import * as OwnTools from "./own-tools.service";
import {
  addressOf,
  isOfTeam,
  personOf,
  type TWritten,
  writerOf,
} from "./person";
import * as Realtime from "./realtime";
import * as Reply from "./reply";
import * as ReplyCheck from "./reply-check.service";
import { isSample } from "./sample-id";
import { textOf } from "./text-of";
import * as ToolFiles from "./tool-files";
import * as VoiceNotes from "./voice-notes.service";
import { isIndonesian } from "./word-search";

/**
 * The AI's replies in the inbox.
 *
 * A customer message on a thread the AI holds (status AI_HANDLED) starts a
 * short wait; more messages restart it, so a customer typing in bursts gets
 * one answer to all of them. Then the engine reads the chat, looks up the
 * knowledge base, lets the model call its tools, and sends the answer through
 * Meta like any other reply, stored with sender AI.
 *
 * It stands down whenever a person is involved: a thread taken over, closed
 * or escalated, or answered by the team in the meantime, is left alone.
 *
 * In a group people talk to each other. It answers who calls it there: by a tag, by a
 * reply to what it wrote, or by a word the shop chose. And it stays: nothing it cannot
 * do ends it for all.
 *
 * Someone may start over with it, by writing the word for that: it then knows nothing
 * of what was said before.
 *
 * Everything runs in this process; a restart drops pending replies, and the
 * customer's next message starts a new one.
 */

const DEBOUNCE_MS = 5_000;
/** Customer messages after the last reply, read as one question. */
const MAX_PENDING = 10;
const GUARD_MESSAGE_CHARS = 500;
/** How someone is tagged: by their number, or an ID that hides it. */
const TAG = /@\d{6,}/g;
const DEFAULT_ESCALATION_TEXT: Record<string, string> = {
  id: "Baik kak, aku sambungkan ke tim kami ya. Mohon ditunggu sebentar 🙏",
  en: "Sure, I'm passing you to our team. They'll be with you shortly 🙏",
};

const NOT_SENT: Record<string, string> = {
  id: "Filenya nggak bisa aku kirim, maaf ya 🙏",
  en: "I couldn't send the file, sorry 🙏",
};

const STARTED_OVER: Record<string, { one: string; all: string }> = {
  id: {
    one: "Oke, kita mulai dari awal ya 👍",
    all: "Oke, semua chat mulai dari awal 👍",
  },
  en: { one: "Okay, starting over 👍", all: "Okay, all chats start over 👍" },
};

/** Which of the two they would rather read. */
function theirLanguage(
  history: { sender: string; content: string }[],
  phone: string | null
) {
  const said = history
    .filter(({ sender }) => sender === "USER")
    .map(({ content }) => content)
    .join(" ");
  return (isIndonesian(said) ?? languageOf(phone) === "id") ? "id" : "en";
}

const timers = new Map<string, ReturnType<typeof setTimeout>>();
const running = new Map<string, Promise<void>>();
/** In a group: who called, and with which message, until they are answered. */
const callers = new Map<string, Map<string, string>>();
/** Threads that got a new message while their reply was being written. */
const rerun = new Set<string>();
let stopping = false;

/** Answers the thread in a few seconds, unless more messages come first. */
export function schedule(conversationId: string) {
  if (stopping) return;
  const existing = timers.get(conversationId);
  if (existing) clearTimeout(existing);
  const timer = setTimeout(() => {
    timers.delete(conversationId);
    fire(conversationId);
  }, DEBOUNCE_MS);
  timer.unref?.();
  timers.set(conversationId, timer);
}

/** A message in a group: a call for the AI, or more from someone who just called. */
export function heardInGroup(
  conversationId: string,
  { id, author, isCall }: { id: string; author: string; isCall: boolean }
) {
  const waiting = callers.get(conversationId) ?? new Map<string, string>();
  if (!waiting.has(author)) {
    if (!isCall) return;
    waiting.set(author, id);
    callers.set(conversationId, waiting);
  }
  schedule(conversationId);
}

function fire(conversationId: string) {
  if (stopping) return;
  if (running.has(conversationId)) {
    rerun.add(conversationId);
    return;
  }
  const run = replyNow(conversationId)
    .catch((error) =>
      log.error("AI reply failed", {
        conversationId,
        reason: Ai.describeError(error),
      })
    )
    .finally(() => {
      running.delete(conversationId);
      if (rerun.delete(conversationId)) schedule(conversationId);
    });
  running.set(conversationId, run);
}

const GUARD_LOG_DAYS = 90;
let housekeeping: ReturnType<typeof setInterval> | null = null;

/** Keeps the reply-guard log to GUARD_LOG_DAYS, and old comments out. */
export function scheduleAiHousekeeping() {
  const prune = () => {
    const before = new Date(Date.now() - GUARD_LOG_DAYS * 24 * 60 * 60_000);
    void AiSettingsRepository.pruneGuardLogs(before).catch(() => undefined);
    void Comments.forget().catch(() => undefined);
  };
  prune();
  housekeeping = setInterval(prune, 12 * 60 * 60_000);
  housekeeping.unref();
}

/** Lets replies being written finish; pending ones are dropped. */
export async function stopAiReplies() {
  stopping = true;
  if (housekeeping) clearInterval(housekeeping);
  for (const timer of timers.values()) clearTimeout(timer);
  timers.clear();
  callers.clear();
  await Promise.allSettled([...running.values()]);
}

/** What the guard holds back when Active, and why it hands the chat over. */
const SILENCED_VERDICTS = new Set<TReplyVerdict>([
  "off_topic",
  "no_knowledge",
  "no_answer",
]);
const SILENCE_REASON: Record<string, string> = {
  off_topic: "Off-topic question held back by the reply guard",
  no_knowledge: "The knowledge base has no answer to this question",
  no_answer: "The AI could not write an answer",
};

/**
 * Still the AI's to answer, as it stood when the run began: nobody took over
 * and nothing was written since. A reply from the team (or from the phone)
 * wins; a newer message from the customer drops this draft, and the run the
 * webhook queued for it answers everything at once.
 */
async function stillOurs(conversationId: string, lastSeenId: string) {
  const conversation =
    await ConversationRepository.findForSending(conversationId);
  if (conversation?.status !== "AI_HANDLED") return null;
  if (!conversation.channel.chatbotEnabled) return null;
  if (conversation.contact.isGroup) {
    // The others go on talking.
    return conversation.channel.answersGroups ? conversation : null;
  }
  const latest = theirs(
    await ConversationRepository.recentMessages(conversationId, MAX_PENDING)
  ).at(-1);
  if (latest && latest.id !== lastSeenId) return null;
  return conversation;
}

const HOUR_MS = 60 * 60_000;
const DAY_MS = 24 * HOUR_MS;

/**
 * Why the AI has answered enough for now; null while it has not. Every answer costs
 * the shop, sent or not, and a customer can write as often as they like.
 */
export async function tooMany(
  conversation: Pick<TConversationForSending, "id" | "platform" | "contact">,
  /** What they wrote. In a group the limit is each one's own, by who that was. */
  written: TWritten = {}
): Promise<string | null> {
  const {
    team,
    maxRepliesPerChat,
    maxRepliesPerHour,
    maxRepliesPerGroup,
    maxRepliesPerDay,
  } = await AiSettingsRepository.getConfig();
  const { id: conversationId } = conversation;
  const author = conversation.contact.isGroup
    ? (written.authorId ?? null)
    : null;
  const theirs = async (since: Date) =>
    author
      ? (await ConversationRepository.aiAnswersTo(author, since)) +
        AiSpent.since(since, { author })
      : (await ConversationRepository.aiRepliesSince(since, conversationId)) +
        AiSpent.since(since, { conversationId });
  const since = new Date(Date.now() - DAY_MS);
  if (!isOfTeam(team, writerOf(conversation, written))) {
    for (const [most, ms, time] of [
      [maxRepliesPerHour, HOUR_MS, "an hour"],
      [maxRepliesPerChat, DAY_MS, "a day"],
    ] as const) {
      if (most > 0 && (await theirs(new Date(Date.now() - ms))) >= most) {
        return `The AI answered ${author ? "them" : "here"} ${most} times in ${time}, which is its limit`;
      }
    }
    // Everyone in it together: there may be a thousand of them.
    if (
      author &&
      maxRepliesPerGroup > 0 &&
      (await ConversationRepository.aiRepliesSince(since, conversationId)) +
        AiSpent.since(since, { conversationId }) >=
        maxRepliesPerGroup
    ) {
      return `The AI answered in this group ${maxRepliesPerGroup} times in a day, which is its limit`;
    }
  }
  if (
    maxRepliesPerDay > 0 &&
    (await ConversationRepository.aiRepliesSince(since)) +
      AiSpent.since(since) >=
      maxRepliesPerDay
  ) {
    return `The AI gave ${maxRepliesPerDay} answers in a day, which is its limit`;
  }
  return null;
}

type THistory = Awaited<
  ReturnType<typeof ConversationRepository.recentMessages>
>;

/**
 * What the customer is known to have written, and our side of it. An email that may be
 * from someone else is for a person to read: the AI would take it at its word, now or
 * with the next one that is really theirs.
 */
const theirs = (history: THistory): THistory =>
  history.filter(
    ({ sender, email }) =>
      sender !== "USER" ||
      !email ||
      isGenuineEmail(email as unknown as TCrmEmail)
  );

/** Answers the thread now, without waiting for the customer to finish. */
export async function replyNow(conversationId: string): Promise<void> {
  const waiting = callers.get(conversationId);
  callers.delete(conversationId);
  const conversation =
    await ConversationRepository.findForSending(conversationId);
  if (conversation?.status !== "AI_HANDLED") return;
  const { channel, contact } = conversation;
  if (!channel.chatbotEnabled) return;
  if (replyBlocker(conversation)) return;

  const settings = await settingsFor(conversation);
  const recent = theirs(
    await ConversationRepository.recentMessages(
      conversationId,
      settings.historySize + MAX_PENDING
    )
  );
  let since = conversation.aiSince;
  if (!contact.isGroup) {
    const lastReplyAt = recent.findLastIndex((m) => m.sender !== "USER");
    const pending = recent.slice(lastReplyAt + 1).slice(-MAX_PENDING);
    await hear(conversation, settings, known(recent, since, pending), pending);
    return;
  }

  if (!waiting || !channel.answersGroups) return;
  for (const [author, first] of waiting) {
    const from = recent.findIndex(({ id }) => id === first);
    if (from < 0) continue;
    const pending = recent
      .slice(from)
      .filter(({ authorId }) => authorId === author)
      .slice(-MAX_PENDING);
    // What was said after it is not what they asked about.
    const until = recent.findIndex(({ id }) => id === pending.at(-1)?.id);
    // One of them may have started over just now, for all.
    since = await hear(
      conversation,
      settings,
      known(recent.slice(0, until + 1), since, pending),
      pending
    );
  }
}

/**
 * What it may know of a chat where someone started over: what came since, and what is
 * still to be answered. Someone on the team may do that for a chat they never saw.
 */
const known = (history: THistory, since: Date | null, pending: THistory) =>
  history.filter(
    (message) =>
      !since || message.createdAt > since || pending.includes(message)
  );

/** What someone says to it in a group, without how they called it. */
export const withoutCall = (
  text: string,
  words: readonly string[],
  /** What it is tagged by, where that is not a number. */
  name?: string
) => {
  // The tag itself, "@6281234567890", asks nothing.
  const said = (name ? text.replaceAll(`@${name}`, "") : text)
    .replace(TAG, "")
    .trim();
  return afterCall(said, words) ?? said;
};

/** "one": this chat starts over; "all": every one does, which is for the team. */
export function startsOver(
  text: string,
  word: string | null,
  callWords: readonly string[] = [],
  name?: string
): "one" | "all" | null {
  if (!word) return null;
  const said = withoutCall(text, callWords, name)
    .toLowerCase()
    .replace(/\s+/g, " ");
  if (said === word) return "one";
  return [`${word} all`, `${word} semua`].includes(said) ? "all" : null;
}

/** Whether a message in a group is meant for it, by the word it starts with. */
export async function isCalled(text: string, callWords: readonly string[]) {
  if (afterCall(text, callWords) !== null) return true;
  const { resetWord } = await AiSettingsRepository.getConfig();
  return startsOver(text, resetWord, callWords) !== null;
}

/** "Starting over" is said this often to one of them in an hour, and then only done. */
const MOST_SAID = 3;
const saidOver = new Map<string, number[]>();
function maySay(who: string): boolean {
  const now = Date.now();
  for (const [key, times] of saidOver) {
    if (now - (times.at(-1) ?? 0) > HOUR_MS) saidOver.delete(key);
  }
  const times = (saidOver.get(who) ?? []).filter((at) => now - at < HOUR_MS);
  if (times.length >= MOST_SAID) return false;
  saidOver.set(who, [...times, now]);
  return true;
}

/**
 * Answers what is pending, or what of it came after they started over. Resolves to
 * since when it knows of the chat.
 */
async function hear(
  conversation: TConversationForSending,
  settings: Awaited<ReturnType<typeof settingsFor>>,
  history: THistory,
  pending: THistory
): Promise<Date | null> {
  const { resetWord, team } = await AiSettingsRepository.getConfig();
  const { callWords, name } = conversation.channel;
  const wayOf = ({ content }: THistory[number]) =>
    startsOver(content, resetWord, callWords, name);
  const at = pending.findLastIndex((message) => wayOf(message) !== null);
  const said = pending[at];
  if (!said) {
    await answer(conversation, settings, history, pending);
    return conversation.aiSince;
  }
  const isAll =
    wayOf(said) === "all" && isOfTeam(team, writerOf(conversation, said));
  await ConversationRepository.startOver(
    said.createdAt,
    isAll ? undefined : conversation.id
  );
  const rest = pending.slice(at + 1);
  if (rest.length > 0) {
    const later = history.filter(({ createdAt }) => createdAt > said.createdAt);
    await answer(conversation, settings, later, rest);
    return said.createdAt;
  }
  const { contact } = conversation;
  const who = `${conversation.id} ${personOf({ contact, authorId: said.authorId })}`;
  const current = maySay(who)
    ? await stillOurs(conversation.id, said.id)
    : null;
  if (!current) return said.createdAt;
  const words =
    STARTED_OVER[languageFor(settings, history, conversation)] ??
    (STARTED_OVER.en as { one: string; all: string });
  await send(current, isAll ? words.all : words.one, {
    isSplit: false,
    // No model wrote it, so it is not one of the answers a day.
    isAutomatic: true,
    ...(contact.isGroup ? { quoted: said } : {}),
  });
  return said.createdAt;
}

const languageFor = (
  { persona }: Awaited<ReturnType<typeof settingsFor>>,
  history: THistory,
  { contact }: TConversationForSending
) =>
  persona.language === CRM_AI_LANGUAGE_AUTO
    ? theirLanguage(history, contact.noWhatsapp)
    : persona.language;

/** Answers what is pending, the end of this history. */
async function answer(
  conversation: TConversationForSending,
  settings: Awaited<ReturnType<typeof settingsFor>>,
  history: THistory,
  pending: THistory
): Promise<void> {
  const { id: conversationId, channel, platform } = conversation;
  if (!Reply.isAiPlatform(platform)) return;
  // None: answered already, by the team or by an earlier run.
  const lastSeen = pending.at(-1);
  if (!lastSeen) return;
  const { isGroup } = conversation.contact;
  const giveUp = isGroup ? keepQuiet : escalate;

  const author = isGroup ? lastSeen.authorId : null;
  const enough = await tooMany(conversation, lastSeen);
  if (enough) {
    await giveUp(conversation, enough);
    return;
  }

  let writing: ReturnType<typeof setInterval> | null = null;
  Realtime.publish(platform, "ai_typing_start", { conversationId });
  if (
    platform === "WHATSAPP" ||
    platform === "INSTAGRAM" ||
    platform === "FACEBOOK"
  ) {
    const lastInbound =
      await ConversationRepository.latestInboundExternalId(conversationId);
    if (lastInbound && !isSample(conversationId)) {
      Outbound.markRead(conversation, lastInbound);
      // It is read, and now someone is writing.
      Outbound.typing(conversation, lastInbound);
    }
  }

  if (platform === "DISCORD" && !isSample(conversationId)) {
    Outbound.typing(conversation, null);
    // It shows for ten seconds there, and a tool may take longer.
    writing = setInterval(() => Outbound.typing(conversation, null), 8_000);
  }

  let isPaid = false;
  let isSent = false;
  try {
    await VoiceNotes.hear(history);
    const question = pending
      .map((m) => (m.mediaType ? textOf(m) : m.content).trim())
      .map((text) =>
        isGroup ? withoutCall(text, channel.callWords, channel.name) : text
      )
      .filter(Boolean)
      .join("\n");
    const guardMode = channel.replyGuardMode;
    const person = personOf({
      contact: conversation.contact,
      authorId: author,
    });

    isPaid = true;
    const composed = await compose({
      conversation,
      platform,
      settings,
      history: history.slice(-(settings.historySize + pending.length)),
      question,
      person,
      ...(isGroup
        ? {
            asker: {
              name: lastSeen.authorName ?? "Someone",
              phone: addressOf(lastSeen.authorId),
            },
          }
        : {}),
    });

    // Escalating through the tool already puts a person on it.
    const silenced =
      guardMode === "ACTIVE" &&
      SILENCED_VERDICTS.has(composed.verdict) &&
      !composed.escalation;
    if (guardMode !== "OFF") {
      await AiSettingsRepository.addGuardLog({
        channelId: channel.id,
        conversationId,
        platform,
        mode: guardMode,
        verdict:
          composed.searchFailed && composed.verdict === "answer"
            ? "unavailable"
            : composed.verdict,
        silenced,
        topScore: composed.topScore,
        message: question.slice(0, GUARD_MESSAGE_CHARS),
      }).catch(() => undefined);
    }

    const language = languageFor(settings, history, conversation);
    let answer = composed.text;
    if (composed.escalation) {
      answer =
        settings.escalationMessage ??
        (answer || (DEFAULT_ESCALATION_TEXT[language] as string));
    }
    // What the shop wrote for a handover says nothing of a file.
    const files = composed.escalation ? [] : composed.files;
    if (!answer && files.length + composed.found.length === 0) {
      answer = settings.fallbackMessage ?? "";
    }
    const isShops = answer !== composed.text;

    if (!silenced && !composed.escalation && composed.found.length > 0) {
      const own = await ToolFiles.bringAll(composed.found, platform);
      files.push(...own.files);
      // On a marketplace a link elsewhere is against its rules.
      const links = platform === "TIKTOK_SHOP" ? [] : own.links;
      const isShort = own.files.length + links.length < composed.found.length;
      answer = [
        answer,
        ...links,
        // "Here it is" with nothing behind it.
        isShort ? (NOT_SENT[language] ?? NOT_SENT.en) : "",
      ]
        .filter(Boolean)
        .join("\n\n");
    }

    // The company's own say on it. What the shop wrote itself needs none.
    let heldBack: string | null = null;
    if (!silenced && !isShops && (answer || files.length > 0)) {
      const looked = await ReplyCheck.look({
        reply: answer,
        question,
        agent: settings.persona.name,
        sources: composed.sources,
        files: files.map(({ filename, mimeType }) => ({
          name: filename,
          type: mimeType,
        })),
        contactId: conversation.contact.id,
        chat: OwnTools.chatOf(conversation, {
          asker: isGroup ? addressOf(lastSeen.authorId) : null,
        }),
        history,
      });
      if (looked.send) answer = looked.text;
      else heldBack = looked.reason;
    }

    // Make sure nobody stepped in while the model was thinking.
    const current = await stillOurs(conversationId, lastSeen.id);
    if (!current) return;

    if (silenced) {
      // The guard keeps an unsupported answer from going out; a person takes it.
      await giveUp(
        current,
        SILENCE_REASON[composed.verdict] ?? "The AI could not write an answer"
      );
      return;
    }
    if (heldBack !== null) {
      await giveUp(current, heldBack);
      return;
    }
    if (!answer && files.length === 0) {
      // Nothing to say must not mean silence.
      await giveUp(current, "The AI could not write an answer");
      return;
    }

    // The agent's greeting opens a thread the shop has never answered.
    const firstReply = !history.some((m) => m.sender !== "USER");
    // An email opens with its own; two of them would be one too many. An agent
    // that keeps its replies whole greets and answers in one message. Where everyone
    // reads along, it only answers.
    const isOpen = isGroup || isPublicPlatform(platform);
    const welcome =
      firstReply && platform !== "EMAIL" && !isOpen
        ? settings.welcomeMessage
        : null;
    const isSplit =
      settings.persona.splitsReplies && !isPublicPlatform(platform);
    const opening = isSplit ? welcome : null;
    isSent = true;
    if (opening && !(await send(current, opening, { isSplit }))) return;
    const text = opening
      ? answer
      : [welcome, answer].filter(Boolean).join("\n\n");
    const isOut = await send(current, text, {
      sources: composed.sources,
      files,
      isSplit,
      isFollowing: Boolean(opening),
      // Which of them it answers.
      ...(isGroup ? { quoted: lastSeen } : {}),
    });
    if (!isOut) return;
    if (composed.learned) {
      await Memory.learn(person, { ...composed.learned, inGroup: isOpen });
    }
    if (composed.escalation) {
      await escalate(current, composed.escalation.reason);
    }
  } catch (error) {
    // No answer must not mean no reply: the team takes the thread.
    const reason = Ai.describeError(error);
    log.error("AI reply failed", { conversationId, reason });
    const current = await stillOurs(conversationId, lastSeen.id);
    if (current) await giveUp(current, `The AI could not answer: ${reason}`);
  } finally {
    if (writing) clearInterval(writing);
    if (isPaid && !isSent) {
      AiSpent.note({ conversationId, ...(author ? { author } : {}) });
    }
    Realtime.publish(platform, "ai_typing_stop", { conversationId });
  }
}

/** Sends the answer. False when it did not go out: the thread is then escalated. */
async function send(
  conversation: TConversationForSending,
  text: string,
  {
    isSplit,
    isFollowing,
    ...rest
  }: {
    sources?: TCrmMessageSource[];
    files?: TCrmKnowledgeFile[];
    quoted?: Reply.TQuoted;
    isAutomatic?: boolean;
    isSplit: boolean;
    isFollowing?: boolean;
  }
): Promise<boolean> {
  const trouble = await Reply.send(conversation, text, {
    sender: "AI",
    ...rest,
    pace: {
      isSplit,
      isFollowing,
      goesOn: async () =>
        (await ConversationRepository.findForSending(conversation.id))
          ?.status === "AI_HANDLED",
    },
  });
  if (trouble === null) return true;
  // A person has to follow up on a reply that did not arrive.
  const giveUp = conversation.contact.isGroup ? keepQuiet : escalate;
  await giveUp(conversation, `The AI reply was not delivered: ${trouble}`);
  return false;
}

/** In a group: nobody there is anyone's to take over, so it only says nothing. */
async function keepQuiet({ id }: TConversationForSending, reason: string) {
  log.warn("The AI kept quiet in a group", { conversationId: id, reason });
}

/** Hands the thread to the team, with the reason shown in the inbox. */
export async function escalate(
  conversation: TConversationForSending,
  reason: string
) {
  const [last] = await ConversationRepository.recentMessages(
    conversation.id,
    1
  );
  const handover = {
    status: "ESCALATED" as const,
    escalationReason: reason.slice(0, 300),
    escalationResolved: false,
    escalationMessageId: last?.id ?? null,
    escalatedAt: new Date(),
  };
  const { assignedTo } = await ConversationRepository.update(
    conversation.id,
    handover,
    Events.AI
  );
  Realtime.publish(conversation.platform, "conversation_updated", {
    conversationId: conversation.id,
    assignedTo,
    ...handover,
  });
}

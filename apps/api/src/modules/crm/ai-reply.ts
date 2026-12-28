import {
  CRM_AI_LANGUAGE_AUTO,
  isGenuineEmail,
  type TCrmEmail,
  type TCrmKnowledgeFile,
  type TCrmMessageSource,
} from "@palaloe/contracts";
import * as Ai from "$pkg/ai";
import { log } from "$pkg/logger";
import { phoneOf } from "$pkg/whatsapp-web";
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
import * as Outbound from "./outbound";
import * as OwnTools from "./own-tools.service";
import * as Realtime from "./realtime";
import * as Reply from "./reply";
import * as ReplyCheck from "./reply-check.service";
import { isSample } from "./sample-id";
import { textOf } from "./text-of";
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
 * In a group people talk to each other. It answers who calls it there, by a tag or
 * by a reply to what it wrote, and it stays: nothing it cannot do ends it for all.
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

const DAY_MS = 24 * 60 * 60_000;

/**
 * Why the AI has answered enough for now; null while it has not. Every answer costs
 * the shop, sent or not, and a customer can write as often as they like.
 */
export async function tooMany(conversationId: string): Promise<string | null> {
  const { maxRepliesPerChat, maxRepliesPerDay } =
    await AiSettingsRepository.getConfig();
  const since = new Date(Date.now() - DAY_MS);
  if (
    maxRepliesPerChat > 0 &&
    (await ConversationRepository.aiRepliesSince(since, conversationId)) +
      AiSpent.since(since, conversationId) >=
      maxRepliesPerChat
  ) {
    return `The AI answered here ${maxRepliesPerChat} times in a day, which is its limit`;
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
  if (!contact.isGroup) {
    const lastReplyAt = recent.findLastIndex((m) => m.sender !== "USER");
    const pending = recent.slice(lastReplyAt + 1).slice(-MAX_PENDING);
    await answer(conversation, settings, recent, pending);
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
    await answer(conversation, settings, recent.slice(0, until + 1), pending);
  }
}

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

  const enough = await tooMany(conversationId);
  if (enough) {
    await giveUp(conversation, enough);
    return;
  }

  Realtime.publish(platform, "ai_typing_start", { conversationId });
  if (platform === "WHATSAPP" || platform === "INSTAGRAM") {
    const lastInbound =
      await ConversationRepository.latestInboundExternalId(conversationId);
    if (lastInbound && !isSample(conversationId)) {
      Outbound.markRead(conversation, lastInbound);
      // It is read, and now someone is writing.
      Outbound.typing(conversation, lastInbound);
    }
  }

  let isPaid = false;
  let isSent = false;
  try {
    await VoiceNotes.hear(history);
    const question = pending
      .map((m) => (m.mediaType ? textOf(m) : m.content).trim())
      // The tag itself, "@6281234567890", asks nothing.
      .map((text) => (isGroup ? text.replace(TAG, "").trim() : text))
      .filter(Boolean)
      .join("\n");
    const guardMode = channel.replyGuardMode;

    isPaid = true;
    const composed = await compose({
      conversation,
      platform,
      settings,
      history: history.slice(-(settings.historySize + pending.length)),
      question,
      ...(isGroup
        ? {
            asker: {
              name: lastSeen.authorName ?? "Someone",
              phone: phoneOf(lastSeen.authorId),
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

    const { language: chosen } = settings.persona;
    const language =
      chosen === CRM_AI_LANGUAGE_AUTO
        ? theirLanguage(history, conversation.contact.noWhatsapp)
        : chosen;
    let answer = composed.text;
    if (composed.escalation) {
      answer =
        settings.escalationMessage ??
        (answer || (DEFAULT_ESCALATION_TEXT[language] as string));
    }
    // What the shop wrote for a handover says nothing of a file.
    const files = composed.escalation ? [] : composed.files;
    if (!answer && files.length === 0) answer = settings.fallbackMessage ?? "";

    // The company's own say on it. What the shop wrote itself needs none.
    let heldBack: string | null = null;
    if (!silenced && answer && answer === composed.text) {
      const looked = await ReplyCheck.look({
        reply: answer,
        question,
        agent: settings.persona.name,
        sources: composed.sources,
        contactId: conversation.contact.id,
        chat: OwnTools.chatOf(conversation, {
          asker: isGroup ? phoneOf(lastSeen.authorId) : null,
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
    // that keeps its replies whole greets and answers in one message.
    const welcome =
      firstReply && platform !== "EMAIL" && !isGroup
        ? settings.welcomeMessage
        : null;
    const isSplit = settings.persona.splitsReplies;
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
    if (isPaid && !isSent) AiSpent.note(conversationId);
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

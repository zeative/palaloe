import type { TCrmMessageSource } from "@palaloe/contracts";
import { isAiConfigured } from "$pkg/config";
import { log } from "$pkg/logger";
import * as Meta from "$pkg/meta";
import * as OpenAi from "$pkg/openai";
import { compose, settingsFor } from "./ai-compose";
import {
  splitForPlatform,
  type TAiPlatform,
  type TReplyVerdict,
} from "./ai-prompt";
import * as AiSettingsRepository from "./ai-settings.repository";
import * as ConversationRepository from "./conversation.repository";
import {
  replyBlocker,
  type TConversationForSending,
} from "./conversation.service";
import * as MarketplaceService from "./marketplace.service";
import * as Realtime from "./realtime";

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
 * Everything runs in this process; a restart drops pending replies, and the
 * customer's next message starts a new one.
 */

const DEBOUNCE_MS = 5_000;
/** Customer messages after the last reply, read as one question. */
const MAX_PENDING = 10;
const GUARD_MESSAGE_CHARS = 500;
const DEFAULT_ESCALATION_TEXT: Record<string, string> = {
  id: "Baik kak, aku sambungkan ke tim kami ya. Mohon ditunggu sebentar 🙏",
  en: "Sure, I'm passing you to our team. They'll be with you shortly 🙏",
};

const timers = new Map<string, ReturnType<typeof setTimeout>>();
const running = new Map<string, Promise<void>>();
/** Threads that got a new message while their reply was being written. */
const rerun = new Set<string>();
let stopping = false;

/** Answers the thread in a few seconds, unless more messages come first. */
export function schedule(conversationId: string) {
  if (stopping || !isAiConfigured()) return;
  const existing = timers.get(conversationId);
  if (existing) clearTimeout(existing);
  const timer = setTimeout(() => {
    timers.delete(conversationId);
    fire(conversationId);
  }, DEBOUNCE_MS);
  timer.unref?.();
  timers.set(conversationId, timer);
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
        reason: OpenAi.describeError(error),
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

/** Keeps the reply-guard log to GUARD_LOG_DAYS, checked twice a day. */
export function scheduleAiHousekeeping() {
  const prune = () =>
    void AiSettingsRepository.pruneGuardLogs(
      new Date(Date.now() - GUARD_LOG_DAYS * 24 * 60 * 60_000)
    ).catch(() => undefined);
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
  const [latest] = await ConversationRepository.recentMessages(
    conversationId,
    1
  );
  if (latest && latest.id !== lastSeenId) return null;
  return conversation;
}

/** Answers the thread now, without waiting for the customer to finish. */
export async function replyNow(conversationId: string): Promise<void> {
  const conversation =
    await ConversationRepository.findForSending(conversationId);
  if (conversation?.status !== "AI_HANDLED") return;
  const { channel, platform } = conversation;
  if (!channel.chatbotEnabled) return;
  // Shopee forbids chatbot replies, so only these get the AI.
  if (!isAiPlatform(platform)) return;
  if (replyBlocker(conversation)) return;

  const settings = await settingsFor(conversation);
  const history = await ConversationRepository.recentMessages(
    conversationId,
    settings.historySize + MAX_PENDING
  );
  const lastReplyAt = history.findLastIndex((m) => m.sender !== "USER");
  const pending = history.slice(lastReplyAt + 1).slice(-MAX_PENDING);
  // Answered already, by the team or by an earlier run.
  if (pending.length === 0) return;
  const lastSeen = history.at(-1);
  if (!lastSeen) return;

  Realtime.publish(platform, "ai_typing_start", { conversationId });
  if (platform === "WHATSAPP") {
    const lastInbound =
      await ConversationRepository.latestInboundExternalId(conversationId);
    if (lastInbound) Meta.whatsappMarkRead(lastInbound).catch(() => undefined);
  }

  try {
    const question = pending
      .map((m) => m.content.trim())
      .filter(Boolean)
      .join("\n");
    const guardMode = channel.replyGuardMode;

    const composed = await compose({
      conversation,
      platform,
      settings,
      history: history.slice(-(settings.historySize + pending.length)),
      question,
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

    // Make sure nobody stepped in while the model was thinking.
    const current = await stillOurs(conversationId, lastSeen.id);
    if (!current) return;

    const language = settings.persona.language === "en" ? "en" : "id";
    if (silenced) {
      // The guard keeps an unsupported answer from going out; a person takes it.
      await escalate(
        current,
        SILENCE_REASON[composed.verdict] ?? "The AI could not write an answer"
      );
      return;
    }

    let answer = composed.text;
    if (composed.escalation) {
      answer =
        settings.escalationMessage ??
        (answer || (DEFAULT_ESCALATION_TEXT[language] as string));
    }
    if (!answer) answer = settings.fallbackMessage ?? "";
    if (!answer) {
      // Nothing to say must not mean silence.
      await escalate(current, "The AI could not write an answer");
      return;
    }

    // The agent's greeting opens a thread the shop has never answered.
    const firstReply = !history.some((m) => m.sender !== "USER");
    if (firstReply && settings.welcomeMessage) {
      if (!(await send(current, settings.welcomeMessage))) return;
    }
    if (!(await send(current, answer, composed.sources))) return;
    if (composed.escalation) {
      await escalate(current, composed.escalation.reason);
    }
  } catch (error) {
    // No answer must not mean no reply: the team takes the thread.
    const reason = OpenAi.describeError(error);
    log.error("AI reply failed", { conversationId, reason });
    const current = await stillOurs(conversationId, lastSeen.id);
    if (current) await escalate(current, `The AI could not answer: ${reason}`);
  } finally {
    Realtime.publish(platform, "ai_typing_stop", { conversationId });
  }
}

/**
 * Sends the answer through Meta, one stored message per part. False when a
 * part did not go out: the thread is then escalated.
 */
async function send(
  conversation: TConversationForSending,
  text: string,
  sources: TCrmMessageSource[] = []
): Promise<boolean> {
  const { platform } = conversation;
  if (!isAiPlatform(platform)) return false;
  const parts = splitForPlatform(text, platform);
  for (const [i, part] of parts.entries()) {
    const now = new Date();
    const message = await ConversationRepository.createMessage({
      conversationId: conversation.id,
      sender: "AI",
      content: part,
      // One answer, however many messages: its sources close the last one.
      ...(sources.length > 0 && i === parts.length - 1
        ? { aiSources: sources }
        : {}),
      deliveryStatus: "PENDING",
      createdAt: now,
    });
    try {
      const externalId = await deliverPart(conversation, platform, part);
      const sent = await ConversationRepository.updateMessage(message.id, {
        externalMessageId: externalId,
        deliveryStatus: "SENT",
      });
      Realtime.publish(platform, "message_sent", {
        conversationId: conversation.id,
        message: sent,
      });
    } catch (error) {
      const reason =
        platform === "TIKTOK_SHOP"
          ? MarketplaceService.sendFailure(error)
          : error instanceof Meta.MetaApiError
            ? error.message
            : "Could not reach Meta";
      log.error("AI reply not delivered", {
        conversationId: conversation.id,
        platform,
        status: error instanceof Meta.MetaApiError ? error.status : undefined,
        code: error instanceof Meta.MetaApiError ? error.code : undefined,
      });
      const failed = await ConversationRepository.updateMessage(message.id, {
        deliveryStatus: "FAILED",
        deliveryError: reason.slice(0, 500),
      });
      Realtime.publish(platform, "message_sent", {
        conversationId: conversation.id,
        message: failed,
      });
      // A person has to follow up on a reply that did not arrive.
      await escalate(conversation, `The AI reply was not delivered: ${reason}`);
      return false;
    }
    await ConversationRepository.update(conversation.id, {
      lastMessageAt: now,
      // Answered: the team has nothing waiting here, unless it is handed over.
      unreadCount: 0,
    });
  }
  return true;
}

function isAiPlatform(platform: string): platform is TAiPlatform {
  return (
    platform === "WHATSAPP" ||
    platform === "INSTAGRAM" ||
    platform === "TIKTOK_SHOP"
  );
}

/** Sends one part on the thread's platform and returns its message id. */
function deliverPart(
  conversation: TConversationForSending,
  platform: TAiPlatform,
  part: string
): Promise<string | null> {
  const { contact } = conversation;
  if (platform === "WHATSAPP") {
    return Meta.whatsappSendText(
      { phone: contact.noWhatsapp, userId: contact.waUserId },
      part
    );
  }
  if (platform === "INSTAGRAM") {
    return Meta.instagramSendText(contact.instagramId as string, part);
  }
  // Labelled as a bot reply on the marketplace.
  return MarketplaceService.send({
    platform,
    channelId: conversation.channelId,
    conversationExternalId: conversation.externalId,
    text: part,
    byAi: true,
  });
}

/** Hands the thread to the team, with the reason shown in the inbox. */
async function escalate(conversation: TConversationForSending, reason: string) {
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
    handover
  );
  Realtime.publish(conversation.platform, "conversation_updated", {
    conversationId: conversation.id,
    assignedTo,
    ...handover,
  });
}

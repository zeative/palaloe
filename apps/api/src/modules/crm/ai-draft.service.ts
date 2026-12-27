import {
  CRM_AI_LIMITS,
  type TCrmCorrectionRequest,
  type TCrmDraft,
  type TCrmDraftRequest,
} from "@palaloe/contracts";
import { fail, ok, type Result } from "$lib/result";
import * as Ai from "$pkg/ai";
import { log } from "$pkg/logger";
import { compose, settingsFor } from "./ai-compose";
import * as Providers from "./ai-providers.service";
import * as ConversationRepository from "./conversation.repository";
import * as KnowledgeRepository from "./knowledge.repository";
import * as KnowledgeService from "./knowledge.service";
import * as Realtime from "./realtime";
import { isSample } from "./sample-id";
import { textOf } from "./text-of";
import * as VoiceNotes from "./voice-notes.service";

/** Where the team and the AI work together: drafts, and corrections. */

/** Customer messages read as the question a draft answers. */
const QUESTION_MESSAGES = 5;

/**
 * A reply for the agent to edit and send. Allowed on every channel, Shopee
 * included: its rules are against chatbots answering buyers, and here a
 * person decides what goes out.
 */
export async function draft(
  conversationId: string,
  { draft: typed }: TCrmDraftRequest
): Promise<Result<TCrmDraft>> {
  if (!(await Providers.isReady())) return fail(Providers.NOT_READY, 422);
  const conversation =
    await ConversationRepository.findForSending(conversationId);
  if (!conversation) return fail("Conversation not found", 404);
  const { platform } = conversation;
  if (platform === "WEB") {
    return fail("Replies on this channel are not supported", 422);
  }

  const settings = await settingsFor(conversation);
  const history = await ConversationRepository.recentMessages(
    conversationId,
    settings.historySize + QUESTION_MESSAGES
  );
  await VoiceNotes.hear(history);
  const question = history
    .filter((message) => message.sender === "USER" && !message.isDeleted)
    .slice(-QUESTION_MESSAGES)
    .map((message) =>
      (message.mediaType ? textOf(message) : message.content).trim()
    )
    .filter(Boolean)
    .join("\n");
  if (!question && !typed) {
    return fail("There is nothing to answer in this chat yet", 422);
  }

  try {
    const { text, sources } = await compose({
      conversation,
      platform,
      settings,
      history,
      question: question || (typed ?? ""),
      draft: typed ?? "",
    });
    if (!text) return fail("The AI could not write a draft. Try again.", 422);
    return ok({ text, sources });
  } catch (error) {
    const reason = Ai.describeError(error);
    log.error("An AI draft failed", { conversationId, reason });
    return fail(`The AI could not write a draft: ${reason}`, 422);
  }
}

/**
 * Files what the AI should have answered as an FAQ, which it can use from the
 * next question on. Correcting the same reply again updates that FAQ. The
 * message itself stays as it was sent.
 */
export async function correct(
  conversationId: string,
  messageId: string,
  { question, answer }: TCrmCorrectionRequest,
  authorId: string
): Promise<Result<unknown>> {
  const message = await ConversationRepository.findMessage(messageId);
  if (!message || message.conversationId !== conversationId) {
    return fail("Message not found", 404);
  }
  if (message.sender !== "AI") {
    return fail("Only the AI's replies can be corrected", 422);
  }

  const entry = {
    title: question.slice(0, CRM_AI_LIMITS.knowledgeTitle),
    question,
    content: answer,
    isActive: true,
  };
  const existing = message.correctedFaqId
    ? await KnowledgeRepository.findById(message.correctedFaqId)
    : null;
  const saved = existing
    ? await KnowledgeService.update(existing.id, entry)
    : await KnowledgeService.create({ type: "FAQ", ...entry }, authorId, {
        sample: isSample(conversationId),
      });
  if (!saved.ok) return saved;

  const updated = await ConversationRepository.updateMessage(messageId, {
    correctedFaqId: saved.data.id,
  });
  const conversation =
    await ConversationRepository.findForEvent(conversationId);
  if (conversation) {
    Realtime.publish(conversation.platform, "message_updated", {
      conversationId,
      messageId,
      updates: { correctedFaqId: updated.correctedFaqId },
    });
  }
  return ok(updated);
}

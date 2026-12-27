import { fail, ok, type Result } from "$lib/result";
import { describeError } from "$pkg/ai";
import { log } from "$pkg/logger";
import * as Voice from "$pkg/voice";
import * as Providers from "./ai-providers.service";
import * as ConversationRepository from "./conversation.repository";
import * as Conversations from "./conversation.service";
import * as Realtime from "./realtime";

/**
 * What is said in a voice message, as text. Written out once, when the AI has to
 * answer it or someone on the team would rather read than listen, and kept with
 * the message from then on.
 */

/** A voice message of an hour. Longer is a file, and a bill. */
const MOST_BYTES = 16 * 1024 * 1024;
/** The AI hears this many of them before it answers. */
const MOST_AT_ONCE = 5;

const writing = new Map<string, Promise<Result<string>>>();

/** Once at a time: the AI and a colleague may want the same one. */
export function read(messageId: string): Promise<Result<string>> {
  const known = writing.get(messageId);
  if (known) return known;
  const run = write(messageId).finally(() => writing.delete(messageId));
  writing.set(messageId, run);
  return run;
}

async function write(messageId: string): Promise<Result<string>> {
  const message = await ConversationRepository.findMessage(messageId);
  if (message?.mediaType !== "audio" || message.isDeleted) {
    return fail("This is not a voice message", 404);
  }
  if (message.transcript !== null) return ok(message.transcript);
  const to = await Providers.writer();
  if (!to) return fail(Providers.NO_WRITER, 422);
  const media = await Conversations.media(messageId);
  if (!media.ok) return media;
  const { body, size, mimeType } = media.data;
  if (!body || (size ?? 0) > MOST_BYTES) {
    void body?.cancel();
    return fail("This recording is too long to write out", 422);
  }
  let transcript: string;
  try {
    const bytes = await new Response(body).bytes();
    if (bytes.length > MOST_BYTES) {
      return fail("This recording is too long to write out", 422);
    }
    transcript = (await Voice.write(to, { bytes, mimeType })).slice(0, 20_000);
  } catch (error) {
    const reason = describeError(error);
    log.warn("A voice message was not written out", { messageId, reason });
    return fail(reason, 422);
  }
  const { conversationId } = message;
  await ConversationRepository.updateMessage(messageId, { transcript });
  const conversation =
    await ConversationRepository.findForSending(conversationId);
  if (conversation) {
    Realtime.publish(conversation.platform, "message_updated", {
      conversationId,
      messageId,
      updates: { transcript },
    });
  }
  return ok(transcript);
}

type THeard = {
  id: string;
  sender: string;
  mediaType: string | null;
  isDeleted: boolean;
  transcript: string | null;
};

/** Fills in what is said in the customer's voice messages, as far as it can. */
export async function hear(messages: THeard[]): Promise<void> {
  const unheard = messages
    .filter(
      (one) =>
        one.sender === "USER" &&
        one.mediaType === "audio" &&
        one.transcript === null &&
        !one.isDeleted
    )
    .slice(-MOST_AT_ONCE);
  if (unheard.length === 0 || !(await Providers.writer())) return;
  await Promise.all(
    unheard.map(async (one) => {
      const result = await read(one.id);
      if (result.ok) one.transcript = result.data;
    })
  );
}

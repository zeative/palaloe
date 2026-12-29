import {
  AiError,
  chat,
  describeError,
  type TAiConnection,
  type TChatInput,
  type TChatMessage,
  type TChatResult,
  withoutThoughts,
} from "$pkg/ai";
import { log } from "$pkg/logger";

/** What answers: any chat model, whoever runs it. */
export type TBrain = {
  to: TAiConnection;
  model: string;
  /** Asked when the first does not answer: a caller cannot come back later. */
  spare?: { to: TAiConnection; model: string } | null;
};

/** Nobody waits on the phone for longer than this for a first word, or a next one. */
const SILENT_MS = 6_000;
/** The owner wants it to think as long as it likes. */
const THINKING_MS = 20_000;
/** Between one try and the next. */
const WAITS_MS = [250, 700, 1_500];

/** As it is said by whoever did not write it: what came with it means nothing there. */
const plain = (messages: TChatMessage[]): TChatMessage[] =>
  messages.map((message) =>
    message.role === "assistant" ? { ...message, raw: undefined } : message
  );

const isRefused = (error: unknown) =>
  error instanceof AiError && error.status >= 400 && error.status < 500;
const isBusy = (error: unknown) =>
  error instanceof AiError && (error.status === 429 || error.status === 408);

/**
 * An answer, whatever it takes: again when the model is busy or says nothing, and from
 * the spare one. Once words of it were said it is not begun again; what there is of it
 * then is the answer.
 */
export async function ask(
  { spare, ...first }: TBrain,
  input: Omit<TChatInput, "model" | "signal" | "timeoutMs">,
  signal: AbortSignal
): Promise<TChatResult> {
  let { messages } = input;
  let isSpare = false;
  for (let tries = 0; ; tries++) {
    const brain = isSpare && spare ? spare : first;
    const stop = new AbortController();
    const abort = () => stop.abort(signal.reason);
    signal.addEventListener("abort", abort, { once: true });
    let written = "";
    let late: ReturnType<typeof setTimeout> | undefined;
    const most = input.thinking ? SILENT_MS : THINKING_MS;
    const expect = () => {
      clearTimeout(late);
      late = setTimeout(
        () =>
          stop.abort(
            new DOMException("It did not answer in time", "TimeoutError")
          ),
        most
      );
    };
    expect();
    try {
      const result = await chat(brain.to, {
        ...input,
        model: brain.model,
        messages: isSpare ? plain(messages) : messages,
        onText: (piece) => {
          if (stop.signal.aborted) return;
          expect();
          written += piece;
          input.onText?.(piece);
        },
        signal: stop.signal,
      });
      return isSpare ? { ...result, raw: undefined } : result;
    } catch (error) {
      if (signal.aborted) throw error;
      const reason = describeError(
        stop.signal.aborted ? stop.signal.reason : error
      );
      if (written.trim()) {
        log.warn("An answer on a call broke off", { reason });
        return {
          content: written,
          toolCalls: [],
          finishReason: null,
          usage: { promptTokens: 0, completionTokens: 0 },
        };
      }
      const wait = WAITS_MS[tries];
      const isFinal = isRefused(error) && !isBusy(error);
      // Refused for what it thought before: it goes on without that.
      const lighter = withoutThoughts(brain.to, messages);
      const mayForget = isFinal && !isSpare && lighter !== messages;
      if (wait === undefined || (isFinal && !mayForget && !spare)) {
        throw stop.signal.aborted ? stop.signal.reason : error;
      }
      if (mayForget) messages = lighter;
      else if (spare) isSpare = !isSpare;
      log.warn("A model on a call is asked again", { reason, isSpare });
      if (!isFinal) await Bun.sleep(wait);
      if (signal.aborted) throw error;
    } finally {
      clearTimeout(late);
      signal.removeEventListener("abort", abort);
    }
  }
}

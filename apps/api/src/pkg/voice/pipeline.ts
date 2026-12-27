import {
  chat,
  describeError,
  type TAiConnection,
  type TChatMessage,
} from "$pkg/ai";
import { log } from "$pkg/logger";
import { inSamples } from "./pcm";
import { Sentences } from "./sentences";
import { connect } from "./socket";
import {
  HANG_UP,
  type TBrief,
  type THandlers,
  type TService,
  type TVoice,
} from "./types";

/**
 * A phone call with three parts: an ear that writes out what the customer says
 * and knows when they are done, the model that answers in the chat too, and a
 * voice that says its answer sentence by sentence, while it is still writing.
 */

/** What answers: any chat model, whoever runs it. */
export type TBrain = { to: TAiConnection; model: string };

const MAX_ROUNDS = 4;
const MAX_TOKENS = 400;
const THINK_MS = 30_000;
/** Turns kept, besides the instructions. A long call says old things again. */
const MEMORY = 60;
const SAMPLES_IN_MS = 16;

/** One answer: what of it was handed over to be played, and when. */
type TAnswer = {
  stop: AbortController;
  sentences: { text: string; at: number }[];
  /** Handed over so far, in ms. */
  ms: number;
  /** Where it went in the conversation, to be cut to what was heard. */
  kept: Extract<TChatMessage, { role: "assistant" }> | null;
};

export async function talk(
  to: TAiConnection,
  service: TService,
  voice: string,
  brain: TBrain,
  brief: TBrief,
  on: THandlers
): Promise<TVoice> {
  const messages: TChatMessage[] = [
    { role: "system", content: brief.instructions },
  ];
  let answer: TAnswer | null = null;
  let language = brief.language;
  let isOver = false;

  const end = (reason: unknown) => {
    if (isOver) return;
    close();
    on.lost(typeof reason === "string" ? reason : describeError(reason));
  };

  /** Twice, because one hiccup should not end a call. */
  async function say(text: string, now: TAnswer, before: string) {
    const { signal } = now.stop;
    now.sentences.push({ text, at: now.ms });
    for (let tries = 1; !signal.aborted; tries++) {
      let isHeard = false;
      try {
        const sound = service.say(
          to,
          { voice, text, language, before },
          signal
        );
        for await (const pcm of inSamples(sound)) {
          if (signal.aborted) return;
          isHeard = true;
          now.ms += pcm.length / SAMPLES_IN_MS;
          on.speak(pcm);
        }
        return;
      } catch (error) {
        if (signal.aborted) return;
        // Half a sentence is not begun again.
        if (tries > 1 || isHeard) throw error;
        log.warn("A sentence was not said, trying again", {
          reason: describeError(error),
        });
      }
    }
  }

  async function think() {
    const now: TAnswer = {
      stop: new AbortController(),
      sentences: [],
      ms: 0,
      kept: null,
    };
    answer = now;
    const { signal } = now.stop;
    try {
      for (let round = 0; round <= MAX_ROUNDS; round++) {
        const sentences = new Sentences();
        let spoken = Promise.resolve();
        let failure: unknown;
        const add = (texts: string[]) => {
          for (const text of texts) {
            spoken = spoken
              .then(() => {
                if (failure) return;
                const before = now.sentences.at(-1)?.text ?? "";
                return say(text, now, before);
              })
              .catch((error) => {
                failure = error;
              });
          }
        };
        const result = await chat(brain.to, {
          model: brain.model,
          messages,
          tools: round < MAX_ROUNDS ? brief.tools : undefined,
          maxTokens: MAX_TOKENS,
          timeoutMs: THINK_MS,
          onText: (piece) => add(sentences.add(piece)),
          signal,
        });
        add(sentences.rest());
        // What it does comes after what it says it will do.
        await spoken;
        if (signal.aborted) return;
        if (failure) throw failure;

        const { content, toolCalls, raw } = result;
        if (toolCalls.length === 0) {
          const text = content?.trim();
          if (text) {
            now.kept = { role: "assistant", content: text, raw };
            messages.push(now.kept);
            on.said({ who: "us", text });
          }
          return;
        }
        const answers = await Promise.all(
          toolCalls.map(({ function: { name, arguments: args } }) =>
            on.run(name, args)
          )
        );
        if (signal.aborted) return;
        if (content?.trim()) on.said({ who: "us", text: content.trim() });
        // Together: a model refuses a call that nothing came back from.
        messages.push(
          { role: "assistant", content, tool_calls: toolCalls, raw },
          ...toolCalls.map(({ id }, i) => ({
            role: "tool" as const,
            tool_call_id: id,
            content: answers[i] ?? "{}",
          }))
        );
        if (toolCalls.some((call) => call.function.name === HANG_UP)) return;
        now.sentences = [];
        now.ms = 0;
      }
    } catch (error) {
      if (!signal.aborted) end(error);
    }
  }

  /** They speak: it stops, and knows how far it got. */
  function listen() {
    const now = answer;
    if (!now) return;
    answer = null;
    const isWriting = !now.kept;
    now.stop.abort();
    const heardMs = now.ms - on.interrupted();
    const isCut = heardMs < now.ms - 50;
    if (!isWriting && !isCut) return;
    const heard = now.sentences
      .filter(({ at }) => at < heardMs)
      .map(({ text }) => text)
      .join(" ");
    if (now.kept) {
      now.kept.content = heard ? `${heard}…` : "…";
      now.kept.raw = undefined;
    } else if (heard) {
      messages.push({ role: "assistant", content: `${heard}…` });
      on.said({ who: "us", text: `${heard}…` });
    }
  }

  function hear(text: string) {
    listen();
    on.said({ who: "customer", text });
    const last = messages.at(-1);
    if (last?.role === "user") last.content = `${last.content} ${text}`;
    else messages.push({ role: "user", content: text });
    trim(messages);
    void think();
  }

  const ear = service.ear(to, brief.language);
  const socket = await connect(to, ear, {
    greet: (send) => {
      if (ear.greeting) send(ear.greeting);
    },
    isReady: ear.isReady,
    lost: end,
    handle: (event) => {
      const heard = ear.read(event);
      if (!heard) return;
      if ("failed" in heard) return end(heard.failed);
      if ("began" in heard) return listen();
      if (!heard.said.trim()) {
        // A cough stopped it, and they still wait for an answer.
        if (!answer && messages.at(-1)?.role === "user") void think();
        return;
      }
      if (heard.language) language = heard.language.slice(0, 2).toLowerCase();
      hear(heard.said.trim());
    },
  });
  function close() {
    if (isOver) return;
    isOver = true;
    answer?.stop.abort();
    answer = null;
    socket?.close();
  }

  messages.push({ role: "user", content: `(${brief.opening})` });
  void think();
  return { hear: (frame) => socket.send(ear.frame(frame)), close };
}

/** Forgets the oldest, never half of a question and its answer. */
function trim(messages: TChatMessage[]) {
  if (messages.length <= MEMORY + 1) return;
  const from = messages.findIndex(
    ({ role }, i) => i >= messages.length - MEMORY && role === "user"
  );
  if (from > 1) messages.splice(1, from - 1);
}

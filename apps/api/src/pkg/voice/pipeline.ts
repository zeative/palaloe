import type { TCallSettings } from "@palaloe/contracts";
import {
  chat,
  describeError,
  type TAiConnection,
  type TChatMessage,
} from "$pkg/ai";
import { log } from "$pkg/logger";
import { isEcho, isNod, isNoise, isStopping, withoutEcho } from "./overheard";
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
 * and knows when they are done, the model that answers, and a voice that says
 * its answer sentence by sentence, while it is still writing.
 *
 * Silence is what makes a call feel wrong, so nothing waits that need not: the
 * answer is begun when they only seem done, and is kept back until they are. And so
 * does stopping for nothing: a sound over its words only makes it wait, and it goes
 * on from there unless somebody said something.
 */

/** What answers: any chat model, whoever runs it. */
export type TBrain = { to: TAiConnection; model: string };
/** Who hears, and with which of its models. */
export type TEar = { to: TAiConnection; service: TService; model: string };
/** Who speaks, and as whom. */
export type TMouth = {
  to: TAiConnection;
  service: TService;
  voice: string;
  model: string | null;
};

const MAX_ROUNDS = 4;
const MAX_TOKENS = 400;
const THINK_MS = 30_000;
/** Turns kept, besides the instructions. A long call says old things again. */
const MEMORY = 60;
const SAMPLES_IN_MS = 16;
/** Held, and nobody says any more: it goes on. */
const HELD_MS = 1_500;
/** With less than this to say, an "iya" is the answer to what it asked. */
const NEARLY_DONE_MS = 1_200;
/** Its own last words can still come back once it is silent. */
const ECHO_MS = 1_200;

/** One answer: what of it was handed over to be played, and when. */
type TAnswer = {
  stop: AbortController;
  sentences: { text: string; at: number }[];
  /** Handed over so far, in ms. */
  ms: number;
  /** When it was begun, until its first sound is there. */
  from: number | null;
  /** Where it went in the conversation, to be cut to what was heard. */
  kept: Extract<TChatMessage, { role: "assistant" }> | null;
  /** Its sound, while they may still go on. */
  held: Int16Array[] | null;
  /** Once they are done for sure, or it was all for nothing. */
  isDue: Promise<void>;
  release: () => void;
};

/** An answer to what may not be all of the question. */
type TDraft = { text: string; answer: TAnswer; forget: () => void };

/** Commas and capitals come and go while it listens. */
const plain = (text: string) =>
  text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

export async function talk(
  ear: TEar,
  mouth: TMouth,
  brain: TBrain,
  brief: TBrief,
  how: TCallSettings,
  on: THandlers
): Promise<TVoice> {
  const messages: TChatMessage[] = [
    { role: "system", content: brief.instructions },
  ];
  let answer: TAnswer | null = null;
  let draft: TDraft | null = null;
  let language = brief.language;
  let isSure = brief.hears.length === 1;
  let isOver = false;
  /** Runs while it is silent to hear whether they mean it. */
  let held: ReturnType<typeof setTimeout> | null = null;
  /** Said over its words, and answered once it finished its sentence. */
  let later: { text: string; timer: ReturnType<typeof setTimeout> } | null =
    null;
  /** When the last of its words was, or will be, on the line. */
  let quietAt = 0;
  let socket: Awaited<ReturnType<typeof connect>> | null = null;

  const end = (reason: unknown) => {
    if (isOver) return;
    close();
    on.lost(typeof reason === "string" ? reason : describeError(reason));
  };

  function begin(isDraft: boolean): TAnswer {
    const stop = new AbortController();
    let release: () => void = () => undefined;
    const isDue = isDraft
      ? new Promise<void>((resolve) => {
          release = resolve;
          stop.signal.addEventListener("abort", () => resolve());
        })
      : Promise.resolve();
    return {
      stop,
      sentences: [],
      ms: 0,
      from: performance.now(),
      kept: null,
      held: isDraft ? [] : null,
      isDue,
      release,
    };
  }

  function speak(pcm: Int16Array) {
    quietAt = Math.max(quietAt, performance.now()) + pcm.length / SAMPLES_IN_MS;
    on.speak(pcm);
  }

  /** Twice, because one hiccup should not end a call. */
  async function say(text: string, now: TAnswer, before: string) {
    const { signal } = now.stop;
    const written = performance.now();
    now.sentences.push({ text, at: now.ms });
    for (let tries = 1; !signal.aborted; tries++) {
      let isHeard = false;
      try {
        const sound = mouth.service.say(
          mouth.to,
          {
            voice: mouth.voice,
            model: mouth.model,
            text,
            language,
            isSure,
            before,
            speed: how.speed,
            tone: how.tone,
          },
          signal
        );
        for await (const pcm of inSamples(sound)) {
          if (signal.aborted) return;
          isHeard = true;
          if (now.from !== null) {
            on.timed?.({
              think: written - now.from,
              speak: performance.now() - written,
            });
            now.from = null;
          }
          now.ms += pcm.length / SAMPLES_IN_MS;
          if (now.held) now.held.push(pcm);
          else speak(pcm);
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

  async function think(now: TAnswer) {
    const { signal } = now.stop;
    try {
      for (let round = 0; round <= MAX_ROUNDS; round++) {
        const sentences = new Sentences(now.sentences.length === 0);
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
          thinking: how.thinking === "normal" ? undefined : how.thinking,
          goesOn: true,
        });
        add(sentences.rest());
        // What it does comes after what it says it will do.
        await spoken;
        await now.isDue;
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
      await now.isDue;
      if (!signal.aborted) end(error);
    }
  }

  /** Its first words, when the owner wrote them. */
  async function greet(text: string, now: TAnswer) {
    try {
      await say(text, now, "");
      if (now.stop.signal.aborted) return;
      now.kept = { role: "assistant", content: text };
      messages.push(now.kept);
      on.said({ who: "us", text });
    } catch (error) {
      if (!now.stop.signal.aborted) end(error);
    }
  }

  /** It stops for good, and knows how far it got. */
  function listen() {
    release();
    const now = answer;
    if (!now) return;
    answer = null;
    const isWriting = !now.kept;
    now.stop.abort();
    const heardMs = now.ms - on.interrupted();
    quietAt = performance.now();
    const isCut = heardMs < now.ms - 50;
    if (!isWriting && !isCut) return;
    const heard = saidBy(now, heardMs);
    if (now.kept) {
      now.kept.content = heard ? `${heard}…` : "…";
      now.kept.raw = undefined;
    } else if (heard) {
      messages.push({ role: "assistant", content: `${heard}…` });
      on.said({ who: "us", text: `${heard}…` });
    }
  }

  const saidBy = (now: TAnswer, ms: number) =>
    now.sentences
      .filter(({ at }) => at < ms)
      .map(({ text }) => text)
      .join(" ");

  /** What they may have heard of it: an echo comes late, and all of it at once. */
  function saying(): string {
    if (!answer) return "";
    const at = answer.ms - on.left();
    const next = answer.sentences.findIndex((one) => one.at > at);
    return answer.sentences
      .slice(0, next < 0 ? undefined : next + 1)
      .map(({ text }) => text)
      .join(" ");
  }
  /** Something of its own may still be on the line, or just was. */
  const isLoud = () => on.left() > 0 || performance.now() < quietAt + ECHO_MS;

  function hold() {
    if (held) clearTimeout(held);
    else on.hold(true);
    held = setTimeout(release, HELD_MS);
  }
  function release() {
    if (!held) return;
    clearTimeout(held);
    held = null;
    on.hold(false);
  }

  /** Words that are not finished yet. */
  function overhear(text: string) {
    if (!answer || isNod(text)) return;
    if (on.left() > 0) {
      if (isStopping(text, saying(), how.interrupt)) hold();
      // Nothing of it was heard yet: they go on with what they were saying.
    } else if (!answer.kept) listen();
  }

  /** No reason to answer, nor to stop: a noise, a nod, or its own voice. */
  function isPassing(text: string): boolean {
    if (isNoise(text)) return true;
    const left = on.left();
    if (isLoud() && isEcho(text, saying())) return true;
    // Nodding along, or while it thinks about what they asked.
    const isWaiting = left === 0 && answer !== null && !answer.kept;
    return isNod(text) && (left > NEARLY_DONE_MS || isWaiting);
  }

  /** How long it may go on before it answers this, in ms: 0 stops it. */
  function graceFor(text: string): number {
    const left = on.left();
    if (left === 0 || !answer) return 0;
    if (how.interrupt === "never") return left;
    if (isStopping(text, saying(), how.interrupt)) return 0;
    // One word over it: it finishes its sentence, as anyone would.
    const at = answer.ms - left;
    const next = answer.sentences.find((one) => one.at > at);
    return next ? next.at - at : left;
  }

  /** They are done, and it is something to answer. */
  function take(text: string) {
    const all = later ? `${later.text} ${text}` : text;
    if (later) clearTimeout(later.timer);
    later = null;
    const grace = graceFor(all);
    if (grace === 0) return hear(all);
    release();
    later = {
      text: all,
      timer: setTimeout(() => {
        later = null;
        if (!isOver) hear(all);
      }, grace),
    };
  }

  /** Puts what they said in the conversation; answers with how to take it back. */
  function add(text: string): () => void {
    const last = messages.at(-1);
    if (last?.role === "user") {
      const { content } = last;
      last.content = `${content} ${text}`;
      return () => {
        last.content = content;
      };
    }
    const one: TChatMessage = { role: "user", content: text };
    messages.push(one);
    return () => {
      const at = messages.lastIndexOf(one);
      if (at >= 0) messages.splice(at, 1);
    };
  }

  function forgetDraft() {
    const old = draft;
    draft = null;
    old?.answer.stop.abort();
    old?.forget();
  }

  /** They seem done: it thinks already, and says nothing yet. */
  function guess(text: string) {
    if (draft && plain(draft.text) === plain(text)) return;
    const grace = graceFor(text);
    // Its own words go into the conversation first.
    if (later || (grace > 0 && !answer?.kept)) return;
    forgetDraft();
    if (grace === 0) listen();
    const now = begin(true);
    draft = { text, answer: now, forget: add(text) };
    trim(messages);
    void think(now);
  }

  function hear(text: string) {
    const ready = draft;
    if (ready && plain(ready.text) === plain(text)) {
      draft = null;
      const { answer: now } = ready;
      listen();
      answer = now;
      on.said({ who: "customer", text });
      for (const pcm of now.held ?? []) speak(pcm);
      now.held = null;
      now.release();
      return;
    }
    forgetDraft();
    listen();
    on.said({ who: "customer", text });
    add(text);
    trim(messages);
    answer = begin(false);
    void think(answer);
  }

  function close() {
    if (isOver) return;
    isOver = true;
    if (held) clearTimeout(held);
    if (later) clearTimeout(later.timer);
    held = null;
    later = null;
    draft?.answer.stop.abort();
    draft = null;
    answer?.stop.abort();
    answer = null;
    socket?.close();
  }

  // Its first words are on their way while the ear still opens.
  if (brief.opening !== null) {
    messages.push({ role: "user", content: `(${brief.opening})` });
    answer = begin(false);
    if (brief.greeting) void greet(brief.greeting, answer);
    else void think(answer);
  }

  const { isEarly } = how;
  const line = ear.service.ear(ear.to, {
    model: ear.model,
    languages: brief.hears,
    pause: how.pause,
    isEarly,
  });
  try {
    socket = await connect(ear.to, line, {
      greet: (send) => {
        if (line.greeting) send(line.greeting);
      },
      isReady: line.isReady,
      lost: end,
      handle: (event) => {
        const heard = line.read(event);
        if (!heard) return;
        if ("failed" in heard) return end(heard.failed);
        if ("hears" in heard) return overhear(heard.hears);
        if ("maybe" in heard) {
          const text = heard.maybe.trim();
          if (isEarly && !isPassing(text)) guess(text);
          return;
        }
        const said = heard.said.trim();
        if (isPassing(said)) {
          forgetDraft();
          release();
          // A cough stopped it, and they still wait for an answer.
          if (!answer && messages.at(-1)?.role === "user") {
            answer = begin(false);
            void think(answer);
          }
          return;
        }
        if (heard.language) {
          language = heard.language.toLowerCase().split(/[-_]/)[0] ?? language;
          isSure = true;
        }
        take(isLoud() ? withoutEcho(said, saying()) : said);
      },
    });
  } catch (error) {
    // Whoever asked for this call hears of it once.
    if (!isOver) {
      close();
      throw error;
    }
  }
  if (isOver) socket?.close();
  return {
    hear: (frame) => socket?.send(line.frame(frame)),
    close,
  };
}

/** Forgets the oldest, never half of a question and its answer. */
function trim(messages: TChatMessage[]) {
  if (messages.length <= MEMORY + 1) return;
  const from = messages.findIndex(
    ({ role }, i) => i >= messages.length - MEMORY && role === "user"
  );
  if (from > 1) messages.splice(1, from - 1);
}

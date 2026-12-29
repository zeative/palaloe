import type { TCallSettings } from "@palaloe/contracts";
import { describeError, type TChatMessage, withoutThoughts } from "$pkg/ai";
import { log } from "$pkg/logger";
import { ask, type TBrain } from "./brain";
import { listenWith, type TEar } from "./ear";
import { mouthpiece, type TMouth } from "./mouthpiece";
import {
  isAskingToWait,
  isFarewell,
  isHalfANumber,
  isHello,
  isNod,
  isNoise,
  isStopping,
  Listener,
} from "./overheard";
import { Sentences, withoutCues } from "./sentences";
import { HANG_UP, type TBrief, type THandlers, type TVoice } from "./types";

export type { TBrain } from "./brain";
export type { TEar } from "./ear";
export type { TMouth } from "./mouthpiece";

/**
 * A phone call with three parts: an ear that writes out what the customer says
 * and knows when they are done, the model that answers, and a voice that says
 * its answer sentence by sentence, while it is still writing.
 *
 * Silence is what makes a call feel wrong, so nothing waits that need not: the
 * answer is begun when they only seem done, and is kept back until they are. And so
 * does stopping for nothing: a sound over its words only makes it wait, and it goes
 * on from there unless somebody said something.
 *
 * The conversation is only ever added to. A model that thinks refuses one whose past
 * was changed, and it is read from the start each time: that it was cut off is told
 * with what they said next, not by taking its words back.
 */

const MAX_ROUNDS = 4;
const MAX_TOKENS = 400;
/** Turns kept, besides the instructions: more than are said in half an hour. */
const MEMORY = 400;
const SAMPLES_IN_MS = 16;
/** Held, and nobody says any more: it goes on. Past what the ear waits to be sure. */
const HELD_MS: Record<TCallSettings["pause"], number> = {
  short: 1_200,
  normal: 1_900,
  long: 3_400,
};
/** With less than this to say, an "iya" is the answer to what it asked. */
const NEARLY_DONE_MS = 1_200;
/** An "iya" within this of a question is an answer, whatever it says after it. */
const ASKED_MS = 2_500;
/** Lines that cannot be said, one after another, before it gives up. */
const MOST_UNSAID = 3;

/** Of a word this short a piece is missing, and it was heard. */
const WORD_MS = 60;

/** Silent for this long while they wait, it says so; then again, and again. */
const WAIT_MS = [2_000, 3_500, 5_000, 6_000, 6_000];
/** The ear has words of theirs, and never says that they are done. */
const UNFINISHED_MS = 4_000;
/** What it looks up takes longer than this, and it said nothing of it. */
const LOOK_MS = 350;
/** Nobody says anything: it asks whether they are there, and then says goodbye. */
const GONE_MS = [8_000, 10_000];
/** For the rest of a number that they say in parts. */
const REST_MS = 2_200;
/** They asked it to wait. */
const PATIENT_MS = 45_000;
const TICK_MS = 100;

type TSaid = {
  text: string;
  /** Where in the sound of the answer it begins, in ms. */
  at: number;
  /** So many letters of it are said by then. */
  marks: { letters: number; at: number }[];
};

/** One answer: what of it was handed over to be played, and when. */
type TAnswer = {
  stop: AbortController;
  said: TSaid[];
  /** Handed over so far, in ms. */
  ms: number;
  /** When it was begun, until its first sound is there. */
  from: number | null;
  /** All of it is written, and in the conversation. */
  isKept: boolean;
  /** Its sound, while they may still go on. */
  held: Int16Array[] | null;
  /** Once they are done for sure, or it was all for nothing. */
  isDue: Promise<void>;
  release: () => void;
  /** One line after another. */
  line: Promise<void>;
  /** Of its lines: how many are still to come. */
  coming: number;
  /** It looks something up or does something, which is not begun again. */
  isBusy: boolean;
  /** What they said meanwhile. */
  added: string[];
  /** How often it said that it takes a moment. */
  waits: number;
  /** Lines of before it looked something up: those are in the conversation. */
  told: number;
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
  let messages: TChatMessage[] = [
    { role: "system", content: brief.instructions },
  ];
  const { hears, phrases } = brief;
  const voice = mouthpiece(mouth, how, brief.language);
  let answer: TAnswer | null = null;
  let draft: TDraft | null = null;
  let isOver = false;
  /** Its first words are still to be heard: a "halo?" is no answer to them. */
  let isGreeting = brief.opening !== null;
  /** It said goodbye. */
  let isLeaving = false;
  /** Runs while it is silent to hear whether they mean it. */
  let held: ReturnType<typeof setTimeout> | null = null;
  /** Said over its words, and answered once it finished its sentence. */
  let later: {
    text: string;
    timer: ReturnType<typeof setTimeout>;
    /** It waits for the rest of it, as long as that comes. */
    isOpen: boolean;
  } | null = null;
  /** When the last of its words was, or will be, on the line. */
  let quietAt = 0;
  /** When there last were words of theirs, or any voice, and since when it is our turn. */
  let heardAt = performance.now();
  let voiceAt = 0;
  let turnAt = performance.now();
  let isPatient = false;
  /** Where it was cut off, until that is in the conversation for good. */
  let untold = "";
  /** Lines that could not be said, in a row, over all of the call. */
  let unsaid = 0;
  /** Words of theirs the ear is not done with, and what was taken for all of them. */
  let unfinished = "";
  let taken = "";
  /** How often it asked whether they are still there. */
  let asked = 0;
  let hearing: Awaited<ReturnType<typeof listenWith>> | null = null;
  const listener = new Listener((ms) => lately(ms));

  const end = (reason: unknown) => {
    if (isOver) return;
    close();
    on.lost(typeof reason === "string" ? reason : describeError(reason));
  };

  // --- Speaking -------------------------------------------------------------------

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
      said: [],
      ms: 0,
      from: performance.now(),
      isKept: false,
      held: isDraft ? [] : null,
      isDue,
      release,
      line: Promise.resolve(),
      coming: 0,
      isBusy: false,
      added: [],
      waits: 0,
      told: 0,
    };
  }

  function speak(pcm: Int16Array) {
    quietAt = Math.max(quietAt, performance.now()) + pcm.length / SAMPLES_IN_MS;
    on.speak(pcm);
  }
  /** What was kept back is said after all. */
  function letGo(now: TAnswer) {
    const { held: kept } = now;
    now.held = null;
    for (const pcm of kept ?? []) speak(pcm);
  }

  async function say(text: string, now: TAnswer) {
    const { signal } = now.stop;
    const written = performance.now();
    const one: TSaid = { text, at: now.ms, marks: [] };
    const before = now.said.at(-1)?.text ?? "";
    const isNew = now.said.length === 0;
    now.said.push(one);
    const sound = voice.say(text, { isNew, before }, signal, (letters, ms) =>
      one.marks.push({ letters, at: one.at + ms })
    );
    for await (const pcm of sound) {
      if (signal.aborted) return;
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
  }

  /** After what it says already. A line that fails is left out, not the whole call. */
  function add(text: string, now: TAnswer) {
    now.coming++;
    now.line = now.line.then(async () => {
      if (now.stop.signal.aborted || unsaid >= MOST_UNSAID) return;
      try {
        await say(text, now);
        unsaid = 0;
      } catch (error) {
        unsaid++;
        log.warn("A sentence was not said", { reason: describeError(error) });
        if (unsaid >= MOST_UNSAID && !now.stop.signal.aborted) end(error);
      } finally {
        now.coming--;
      }
    });
  }

  // --- Thinking -------------------------------------------------------------------

  const theySay = (text: string) =>
    messages.push({ role: "user", content: text });

  async function think(now: TAnswer) {
    const { signal } = now.stop;
    let isAgain = false;
    try {
      for (let round = 0; round <= MAX_ROUNDS; round++) {
        const sentences = new Sentences(now.said.length === 0);
        const result = await ask(
          brain,
          {
            messages: [...messages],
            tools: round < MAX_ROUNDS ? brief.tools : undefined,
            maxTokens: MAX_TOKENS,
            onText: (piece) => {
              if (signal.aborted) return;
              for (const text of sentences.add(piece)) add(text, now);
            },
            thinking: how.thinking === "normal" ? undefined : how.thinking,
            goesOn: true,
          },
          signal
        );
        if (signal.aborted) return;
        for (const text of sentences.rest()) add(text, now);
        const { toolCalls, raw } = result;
        const content = result.content?.trim() || null;
        const isEnd = toolCalls.some(
          ({ function: { name } }) => name === HANG_UP
        );
        // A "hmm" is no goodbye.
        const isMute = now.said.every(({ text }) =>
          phrases?.wait.includes(text)
        );
        if (isEnd && isMute && !content && phrases) {
          add(phrases.bye, now);
        }
        // What it does comes after what it says it will do.
        await now.line;
        await now.isDue;
        if (signal.aborted) return;

        if (toolCalls.length === 0) {
          if (!content) {
            // It had nothing to say, and they wait for something.
            if (!isAgain && round < MAX_ROUNDS) {
              isAgain = true;
              continue;
            }
            if (phrases) add(phrases.again, now);
            await now.line;
          }
          const text = content ?? phrases?.again;
          if (signal.aborted || !text) return;
          now.isKept = true;
          messages.push({
            role: "assistant",
            content: text,
            raw: content ? raw : undefined,
          });
          tell(text);
          return;
        }

        if (content) tell(content);
        now.isBusy = true;
        turnAt = performance.now();
        // It was to say that it has a look, and did not.
        const slow = setTimeout(() => {
          const words = phrases?.wait[1];
          if (now.said.length > 0 || signal.aborted || !words) return;
          now.waits = 2;
          add(words, now);
        }, LOOK_MS);
        const answers = await Promise.all(
          toolCalls.map(({ function: { name, arguments: args } }) =>
            on.run(name, args)
          )
        );
        clearTimeout(slow);
        now.isBusy = false;
        if (isOver) return;
        // Together: a model refuses a call that nothing came back from.
        messages.push(
          { role: "assistant", content, tool_calls: toolCalls, raw },
          ...toolCalls.map(({ id }, i) => ({
            role: "tool" as const,
            tool_call_id: id,
            content: answers[i] ?? "{}",
          }))
        );
        if (isEnd && now.added.length === 0) {
          isLeaving = true;
          now.isKept = true;
          return;
        }
        if (isEnd) on.stay?.();
        if (now.added.length > 0) theySay(now.added.join(" "));
        now.added = [];
        now.told = now.said.length;
      }
    } catch (error) {
      await now.isDue;
      if (signal.aborted) return;
      log.warn("The AI has no answer on a call", {
        reason: describeError(error),
      });
      if (phrases) add(phrases.sorry, now);
      await now.line;
      const reason = describeError(error);
      setTimeout(() => end(reason), on.left() + 300);
    }
  }

  const tell = (text: string) =>
    on.said({ who: "us", text: withoutCues(text) });

  /** Its first words, when the owner wrote them. */
  async function greet(text: string, now: TAnswer) {
    const sentences = new Sentences();
    for (const one of [...sentences.add(`${text} `), ...sentences.rest()]) {
      add(one, now);
    }
    await now.line;
    if (now.stop.signal.aborted) return;
    now.isKept = true;
    messages.push({ role: "assistant", content: text });
    tell(text);
  }

  // --- What was heard of it ----------------------------------------------------------

  const lengthOf = (pcm: Int16Array[] | null) =>
    (pcm ?? []).reduce((ms, { length }) => ms + length / SAMPLES_IN_MS, 0);
  /** How far into its sound the line is, kept back or not. */
  const playedOf = (now: TAnswer) => now.ms - lengthOf(now.held) - on.left();

  /** Its words up to `ms` into its sound, to the word. */
  function saidBy({ said, ms: all }: TAnswer, ms: number, from = 0): string {
    return said
      .slice(from)
      .filter(({ at }) => at < ms)
      .map(({ text, at, marks }, i) => {
        const to = said[from + i + 1]?.at ?? all;
        if (ms > to - WORD_MS) return text;
        const letters = marks.length
          ? (marks.findLast((mark) => mark.at < ms + WORD_MS)?.letters ?? 0)
          : // Not all of its sound may be there: a letter takes some 60 ms.
            (text.length * (ms - at)) / Math.max(to - at, text.length * 60);
        const heard = text.slice(0, Math.ceil(letters));
        // Half a word is none.
        return /[\s\p{P}]$/u.test(heard) || heard.length === text.length
          ? heard.trim()
          : heard.slice(0, Math.max(0, heard.lastIndexOf(" ")));
      })
      .filter(Boolean)
      .join(" ");
  }

  /** What was cut off last, which may still come back. */
  let gone: { now: TAnswer; ms: number; at: number } | null = null;
  /** What it said in the last so many ms: that may be coming back. */
  function lately(ms: number): string {
    const time = performance.now();
    const isNew = !answer || answer.ms - lengthOf(answer.held) === 0;
    const one = isNew ? gone?.now : answer;
    if (!one) return "";
    const at =
      isNew && gone
        ? gone.ms + (time - gone.at)
        : playedOf(one) + (on.left() > 0 ? 0 : Math.max(0, time - quietAt));
    const before = saidBy(one, at - ms);
    return saidBy(one, at).slice(before.length);
  }

  /** It stops for good. Answers with what to tell the model of it, if anything. */
  function cutOff(): string {
    const now = answer;
    if (!now) {
      letLineGo();
      return "";
    }
    answer = null;
    now.stop.abort();
    // Before it is let go: that takes up again what was said last.
    const heardMs = now.ms - lengthOf(now.held) - on.interrupted();
    letLineGo();
    quietAt = performance.now();
    if (heardMs > 0) gone = { now, ms: heardMs, at: quietAt };
    if (now.isKept) return noteOf(now, heardMs);
    const heard = withoutCues(saidBy(now, heardMs, now.told));
    if (heard) {
      messages.push({ role: "assistant", content: `${heard}…` });
      on.said({ who: "us", text: `${heard}…` });
    }
    return "";
  }

  function noteOf(now: TAnswer, heardMs: number): string {
    if (heardMs >= now.ms - 50) return "";
    const heard = withoutCues(saidBy(now, heardMs, now.told));
    return heard
      ? `(You were cut off after: "${heard}") `
      : "(You were cut off before they heard any of it.) ";
  }

  // --- Whose turn it is ----------------------------------------------------------------

  function hold() {
    if (held) clearTimeout(held);
    else on.hold(true);
    held = setTimeout(letLineGo, HELD_MS[how.pause]);
  }
  function letLineGo() {
    if (!held) return;
    clearTimeout(held);
    held = null;
    on.hold(false);
  }

  /** Runs while an answer waits for the rest of what they say. */
  let doubt: ReturnType<typeof setTimeout> | null = null;
  function keepBack(now: TAnswer) {
    now.held ??= [];
    if (doubt) clearTimeout(doubt);
    doubt = setTimeout(goOn, HELD_MS[how.pause]);
  }
  /** It was nothing: what it had to say is said. */
  function goOn() {
    if (doubt) clearTimeout(doubt);
    doubt = null;
    letLineGo();
    if (answer?.held) letGo(answer);
  }

  /** Words that are not finished yet. */
  function overhear(text: string) {
    if (later?.isOpen && text) {
      clearTimeout(later.timer);
      later.timer = answerIn(later.text, REST_MS);
    }
    if (isLeaving && text && !isFarewell(text, hears)) {
      // "Eh, satu lagi": nobody is hung up on in the middle of a sentence.
      isLeaving = false;
      on.stay?.();
    }
    if (!answer || !text || isNod(text, hears)) return;
    if (isGreeting && isHello(text)) return;
    if (on.left() > 0) {
      if (isStopping(text, how.interrupt, hears)) hold();
      // Nothing of it was heard yet: they go on with what they were saying.
    } else if (!answer.isKept && !answer.isBusy) keepBack(answer);
  }

  /** It asked them something just now, and has more to say. */
  const hasAsked = () => lately(ASKED_MS).includes("?");

  /** No reason to answer, nor to stop: a noise, a nod, or its own voice. */
  function isPassing(text: string): boolean {
    if (!text || isNoise(text)) return true;
    if (isLeaving && isFarewell(text, hears)) return true;
    const left = on.left();
    if (isGreeting && isHello(text) && (left > 0 || answer?.isKept === false)) {
      return true;
    }
    if (!isNod(text, hears)) return false;
    // Nodding along, or while it thinks about what they asked.
    const isWaiting = left === 0 && answer !== null && !answer.isKept;
    return isWaiting || (left > NEARLY_DONE_MS && !hasAsked());
  }

  /** How long it may go on before it answers this, in ms: 0 stops it. */
  function graceFor(text: string): number {
    const left = on.left();
    if (left === 0 || !answer) return 0;
    if (how.interrupt === "never" || isNod(text, hears)) return left;
    if (isStopping(text, how.interrupt, hears)) return 0;
    // One word over it: it finishes its sentence, as anyone would.
    const at = playedOf(answer);
    const next = answer.said.find((one) => one.at > at);
    return next ? next.at - at : left;
  }

  /** What they said was nothing, and may have stopped it all the same. */
  function forgetIt(text: string) {
    forgetDraft();
    goOn();
    if (isGreeting && text && answer?.said.length === 0) {
      // They are there, and wait for its first words.
      isGreeting = false;
      turnAt = performance.now();
    }
    if (answer || isLeaving) return;
    if (messages.at(-1)?.role !== "user") {
      theySay(
        `${untold}(That was only a noise. Go on from where you were cut off.)`
      );
      untold = "";
    }
    void think(next());
  }

  /** They are done, and it is something to answer. */
  function take(text: string) {
    const all = later ? `${later.text} ${text}` : text;
    if (later) clearTimeout(later.timer);
    later = null;
    const isOpen = isHalfANumber(all);
    const grace = Math.max(graceFor(all), isOpen ? REST_MS : 0);
    if (grace === 0) return hear(all);
    letLineGo();
    later = { text: all, isOpen, timer: answerIn(all, grace) };
  }
  const answerIn = (text: string, ms: number) =>
    setTimeout(() => {
      later = null;
      if (!isOver) hear(text);
    }, ms);

  /** Puts what they said in the conversation; answers with how to take it back. */
  function put(text: string, note: string): () => void {
    const last = messages.at(-1);
    if (last?.role === "user") {
      const { content } = last;
      last.content = `${content} ${note}${text}`;
      return () => {
        last.content = content;
      };
    }
    const one: TChatMessage = { role: "user", content: `${note}${text}` };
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
    if (answer?.isBusy) return;
    const grace = graceFor(text);
    // Its own words go into the conversation first.
    if (later || (grace > 0 && !answer?.isKept)) return;
    forgetDraft();
    if (grace === 0) untold = cutOff() || untold;
    const note =
      grace === 0
        ? untold
        : answer
          ? noteOf(answer, playedOf(answer) + grace)
          : "";
    const now = begin(true);
    draft = { text, answer: now, forget: put(text, note) };
    void think(now);
  }

  function hear(text: string) {
    if (doubt) clearTimeout(doubt);
    doubt = null;
    if (isLeaving) on.stay?.();
    isLeaving = false;
    isGreeting = false;
    isPatient = isAskingToWait(text);
    asked = 0;
    // Since they stopped speaking, which the ear needs a moment to be sure of.
    const now = performance.now();
    turnAt = now - voiceAt < 2_500 ? voiceAt : Math.min(now, heardAt);
    on.said({ who: "customer", text });
    if (answer?.isBusy) {
      // What it does is not done twice: it answers both.
      forgetDraft();
      answer.added.push(text);
      if (isStopping(text, how.interrupt, hears)) on.interrupted();
      goOn();
      return;
    }
    const ready = draft;
    if (ready && plain(ready.text) === plain(text)) {
      draft = null;
      untold = "";
      cutOff();
      answer = ready.answer;
      letGo(answer);
      answer.release();
      return;
    }
    forgetDraft();
    const note = cutOff() || untold;
    untold = "";
    put(text, note);
    void think(next());
  }
  function next(): TAnswer {
    remember();
    answer = begin(false);
    return answer;
  }

  /** Forgets the oldest, never half of a question and its answer. */
  function remember() {
    if (messages.length <= MEMORY + 1) return;
    const from = messages.findIndex(
      ({ role }, i) => i >= messages.length - MEMORY && role === "user"
    );
    if (from <= 1) return;
    messages.splice(1, from - 1);
    messages = withoutThoughts(brain.to, messages);
  }

  // --- Silence -------------------------------------------------------------------------

  const clock = setInterval(() => {
    const now = performance.now();
    const left = on.left();
    // Held for a moment, it is quiet later than it was thought to be.
    if (left > 0) quietAt = now + left;
    if (now - Math.max(heardAt, voiceAt) > UNFINISHED_MS) {
      const text = unfinished;
      unfinished = "";
      if (text && !later) {
        taken = plain(text);
        if (isPassing(text)) forgetIt(text);
        else take(text);
        return;
      }
    }
    if (left > 0 || held || later) return;
    if (answer?.isKept) {
      if (!draft && !isLeaving) callOut(now);
    } else if (answer && !answer.held && !isGreeting) takeTime(answer, now);
  }, TICK_MS);

  /** They wait for an answer, and hear that there will be one. */
  function takeTime(one: TAnswer, now: number) {
    const wait = WAIT_MS[one.waits];
    const words = phrases?.wait ?? [];
    const phrase = words[Math.min(one.waits, words.length - 1)];
    if (!wait || !phrase || one.coming > 0) return;
    if (now - Math.max(turnAt, quietAt) < wait) return;
    // Not over a voice, be it theirs or not.
    if (now - voiceAt < 500) return;
    one.waits++;
    add(phrase, one);
  }

  /** It waits for them, and nothing comes. */
  function callOut(now: number) {
    const most = isPatient ? PATIENT_MS : GONE_MS[asked];
    const quiet = now - Math.max(quietAt, heardAt);
    if (!phrases || !most || quiet < most) return;
    // There is a voice, and maybe words soon; a television has none for us.
    if (now - voiceAt < 1_500 && quiet < 3 * most) return;
    isPatient = false;
    asked++;
    const isLast = asked >= GONE_MS.length;
    theySay(
      isLast
        ? `(Still nothing. Say goodbye in a few words, and call ${HANG_UP}.)`
        : "(They have said nothing for a while. Ask in a few words whether they are still there.)"
    );
    turnAt = now;
    const one = next();
    void think(one).then(() => {
      if (!isLast || isLeaving || isOver || one.stop.signal.aborted) return;
      isLeaving = true;
      void on.run(HANG_UP, "{}");
    });
  }
  clock.unref();

  function close() {
    if (isOver) return;
    isOver = true;
    clearInterval(clock);
    if (held) clearTimeout(held);
    if (doubt) clearTimeout(doubt);
    if (later) clearTimeout(later.timer);
    held = null;
    doubt = null;
    later = null;
    draft?.answer.stop.abort();
    draft = null;
    answer?.stop.abort();
    answer = null;
    voice.close();
    hearing?.close();
  }

  voice.open();
  // Its first words are on their way while the ear still opens.
  if (brief.opening !== null) {
    theySay(`(${brief.opening})`);
    answer = begin(false);
    if (brief.greeting) void greet(brief.greeting, answer);
    else void think(answer);
  }

  const { isEarly } = how;
  try {
    hearing = await listenWith(
      ear,
      { languages: hears, pause: how.pause, isEarly },
      {
        voice: () => {
          voiceAt = performance.now();
        },
        lost: end,
        heard(heard) {
          const now = performance.now();
          // That they are done is known a while after their last word.
          if (!("said" in heard) || (heard.said && now - heardAt > 2_500)) {
            heardAt = now;
          }
          if ("hears" in heard) {
            unfinished = listener.part(heard.hears);
            return overhear(unfinished);
          }
          if ("maybe" in heard) {
            const text = listener.part(heard.maybe.trim());
            unfinished = text;
            if (isEarly && !isPassing(text)) guess(text);
            return;
          }
          const said = listener.whole(heard.said.trim());
          unfinished = "";
          // It was sure of it after all, once that was answered.
          const isTaken = taken !== "" && plain(said) === taken;
          taken = "";
          if (isTaken) return;
          if (heard.language && said) {
            const [spoken = ""] = heard.language.toLowerCase().split(/[-_]/);
            // An "okay" is no change of language.
            const isSure = said.split(/\s+/).length > 2;
            if (isSure && hears.includes(spoken)) voice.speaks(spoken);
          }
          if (isPassing(said)) forgetIt(said);
          else take(said);
        },
      }
    );
  } catch (error) {
    // Whoever asked for this call hears of it once.
    if (!isOver) {
      close();
      throw error;
    }
  }
  if (isOver) hearing?.close();
  return {
    hear: (frame) => hearing?.hear(frame),
    close,
  };
}

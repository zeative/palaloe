import type { TCallSettings } from "@palaloe/contracts";
import { describeError, type TAiConnection } from "$pkg/ai";
import { log } from "$pkg/logger";
import { inSamples, leveler } from "./pcm";
import { withoutCues } from "./sentences";
import { asSpoken } from "./spoken";
import type { TReached, TService, TTalker } from "./types";

/** Who speaks, and as whom. */
export type TMouth = {
  to: TAiConnection;
  service: TService;
  voice: string;
  model: string | null;
};

const KEPT_TEXT = 300;

/**
 * What it writes, as sound. One connection for the whole call where a voice has that,
 * and otherwise a request for each line, told of the one before.
 */
export function mouthpiece(
  { to, service, voice, model }: TMouth,
  how: Pick<TCallSettings, "speed" | "tone">,
  first: string
) {
  const even = leveler(`${to.provider} ${voice}`);
  const hasCues = service.hasCues?.(model) ?? false;
  let language = first;
  let talker: TTalker | null = null;
  let isAsked = false;
  /** They speak another language now: from the next line on. */
  let isForeign = false;
  let isOver = false;

  function open() {
    isAsked = true;
    talker = isOver
      ? null
      : (service.talker?.(to, { voice, model, language, tone: how.tone }) ??
        null);
  }
  /** Whatever it still says is of no use. The next one is there in time. */
  function drop() {
    if (!talker) return;
    talker.close();
    open();
  }

  async function* say(
    text: string,
    { isNew, before }: { isNew: boolean; before: string },
    signal: AbortSignal,
    reached: TReached
  ): AsyncGenerator<Int16Array> {
    const spoken = asSpoken(hasCues ? text : withoutCues(text), language);
    if (!/[\p{L}\p{N}]/u.test(spoken)) return;
    if (isForeign) drop();
    else if (!isAsked) open();
    isForeign = false;
    // What was written is not as long as what is said for it.
    const scale = text.length / spoken.length;
    // At once, before anybody else says something with it.
    signal.addEventListener("abort", drop, { once: true });
    try {
      yield* tried(spoken, { isNew, before }, signal, (letters, ms) =>
        reached(Math.round(letters * scale), ms)
      );
    } finally {
      signal.removeEventListener("abort", drop);
    }
  }

  async function* tried(
    text: string,
    { isNew, before }: { isNew: boolean; before: string },
    signal: AbortSignal,
    reached: TReached
  ): AsyncGenerator<Int16Array> {
    for (let tries = 1; ; tries++) {
      let isHeard = false;
      try {
        // A line of its own where the connection for all of them failed.
        const sound =
          talker && tries === 1
            ? talker.say({ text, isNew }, signal, reached)
            : service.say(
                to,
                {
                  voice,
                  model,
                  text,
                  language,
                  isSure: true,
                  before: before.slice(-KEPT_TEXT),
                  speed: how.speed,
                  tone: how.tone,
                },
                signal
              );
        for await (const pcm of inSamples(sound)) {
          if (signal.aborted) return;
          isHeard = true;
          yield even(pcm);
        }
        return;
      } catch (error) {
        if (signal.aborted) return;
        drop();
        // Half a sentence is not begun again.
        if (tries > 1 || isHeard) throw error;
        log.warn("A sentence was not said, trying again", {
          reason: describeError(error),
        });
      }
    }
  }

  return {
    say,
    /** Before it is needed: a connection takes a moment. */
    open: () => {
      if (!isAsked) open();
    },
    speaks(next: string) {
      if (next === language) return;
      language = next;
      isForeign = true;
    },
    close() {
      isOver = true;
      talker?.close();
      talker = null;
    },
  };
}
export type TMouthpiece = ReturnType<typeof mouthpiece>;

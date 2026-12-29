import { CALL_RATE, type TCallPause } from "@palaloe/contracts";
import { asString, isObject, type TAiConnection } from "$pkg/ai";
import { log } from "$pkg/logger";
import { isFarewell, isHello, isNod, isNoise, isStopping } from "../overheard";
import { resampler, voiceIn } from "../pcm";
import { connect, type TEvent } from "../socket";
import { HANG_UP, type TBrief, type THandlers, type TVoice } from "../types";
import {
  base64,
  fromBase64,
  headersOf,
  OUT_RATE,
  openingOf,
  type TAs,
  whenGone,
} from "./shared";

/**
 * OpenAI's model that hears and speaks by itself. Left to itself it stops for any
 * sound, and answers a cough. So it only says when somebody speaks; whether that is a
 * reason to stop, and to answer, is decided here, as for the calls with a voice of
 * their own.
 * https://developers.openai.com/api/docs/guides/realtime-conversations
 */

const EAGERNESS: Record<TCallPause, string> = {
  short: "high",
  normal: "high",
  long: "low",
};
/** An "iya, iya" is over by then. Who still speaks means to be heard. */
const NOD_MS = 1_100;
/** For the words of what was said over it, which come late. */
const READ_MS = 2_500;
/** Silent for as long as somebody speaks over it, but not for ever. */
const HELD_MS = 5_000;
const MOST_FAILED = 3;

/** Something they said: whether it was over its words, and what it was. */
type TTheirs = {
  isOver: boolean;
  /** Longer than anybody says "iya". */
  isLong: boolean;
  /** It had said goodbye, and waits to hear whether they did too. */
  isAfterBye: boolean;
  timer?: ReturnType<typeof setTimeout>;
  isJudged: boolean;
};

export async function openAi(
  to: TAiConnection,
  model: string,
  { voice, how }: TAs,
  brief: TBrief,
  on: THandlers
): Promise<TVoice> {
  const { instructions, tools, hears } = brief;
  const up = resampler(CALL_RATE, OUT_RATE);
  const down = resampler(OUT_RATE, CALL_RATE);
  const format = { type: "audio/pcm", rate: OUT_RATE };
  const session = (more: TEvent) => ({
    type: "session.update",
    session: { type: "realtime", ...more },
  });

  /** What it spoke since the last pause, in ms, to know which of it was heard. */
  let spoken: { id: string; ms: number }[] = [];
  /** The answer it is at, and whether it is to give another after that. */
  let answering: string | null = null;
  let isAsked = false;
  const dropped = new Set<string>();
  let failed = 0;
  let isLeaving = false;
  /** Its first words are still being said: a "halo?" is no answer to them. */
  let isGreeting = brief.opening !== null;
  let isOver = false;
  const theirs = new Map<string, TTheirs>();
  /** It tells that they stopped only a second later, so we listen ourselves. */
  const isVoice = voiceIn();
  let voiceAt = 0;
  let speaking: TTheirs | null = null;

  const { send, close } = await connect(
    to,
    {
      url: `${to.baseUrl}/realtime?model=${encodeURIComponent(model)}`,
      headers: headersOf(to),
    },
    {
      lost: (reason) => {
        stop();
        on.lost(reason);
      },
      greet: (say) =>
        say(
          session({
            instructions,
            output_modalities: ["audio"],
            audio: {
              input: {
                format,
                noise_reduction: { type: "near_field" },
                turn_detection: {
                  type: "semantic_vad",
                  eagerness: EAGERNESS[how.pause],
                  interrupt_response: false,
                  create_response: false,
                },
              },
              output: {
                format,
                voice: voice ?? "marin",
                ...(how.speed !== 1 ? { speed: how.speed } : {}),
              },
            },
            tools: tools.map(({ function: tool }) => ({
              type: "function",
              ...tool,
            })),
            tool_choice: "auto",
          })
        ),
      isReady: (event) => event.type === "session.updated",
      handle: (event) => {
        if (!isOver) handle(event);
      },
    }
  );
  const gone = whenGone(
    () => on.left() === 0 && !answering && !speaking && !isLeaving,
    (what) => {
      tell(what);
      respond();
    },
    leave
  );
  /** Once all of it is heard. */
  function leave() {
    isLeaving = true;
    void on.run(HANG_UP, "{}");
  }

  function stop() {
    isOver = true;
    gone.stop();
    for (const one of theirs.values()) clearTimeout(one.timer);
  }

  /** Something that happened, in words. */
  const tell = (text: string) =>
    send({
      type: "conversation.item.create",
      item: {
        type: "message",
        role: "user",
        content: [{ type: "input_text", text }],
      },
    });

  /** One answer at a time: the next is asked for once this one is over. */
  function respond() {
    if (answering) isAsked = true;
    else send({ type: "response.create" });
  }

  /** It is silent, and is told how much of it they heard. */
  function cut() {
    const total = spoken.reduce((sum, { ms }) => sum + ms, 0);
    // Before it is let go: that takes up again what was said last.
    let heard = total - on.interrupted();
    on.hold(false);
    if (answering) {
      dropped.add(answering);
      send({ type: "response.cancel" });
    }
    for (const { id, ms } of spoken) {
      if (heard < ms - 20) {
        send({
          type: "conversation.item.truncate",
          item_id: id,
          content_index: 0,
          audio_end_ms: Math.max(0, Math.floor(heard)),
        });
      }
      heard -= ms;
    }
    spoken = [];
  }

  /** What they said over it. Without words, by how long it was. */
  function judge(one: TTheirs, text: string | null) {
    if (one.isJudged) return;
    one.isJudged = true;
    clearTimeout(one.timer);
    const isBusy = on.left() > 0 || answering !== null;
    const isPassing =
      text === null
        ? isBusy && !one.isLong
        : isNoise(text) ||
          (isNod(text, hears) && isBusy) ||
          (isGreeting && isHello(text)) ||
          (isLeaving && isFarewell(text, hears));
    if (isPassing || how.interrupt === "never") {
      on.hold(false);
      if (!isPassing) whenQuiet(answer);
      // It was about to hang up, and was only told goodbye as well.
      else if (one.isAfterBye) leave();
      return;
    }
    if (text !== null && isBusy && !isStopping(text, how.interrupt, hears)) {
      // One word over it: it is answered once it said what it was saying.
      on.hold(false);
      return whenQuiet(answer);
    }
    cut();
    answer();
  }
  function whenQuiet(run: () => void) {
    setTimeout(() => {
      if (isOver) return;
      if (on.left() > 0 || answering) whenQuiet(run);
      else run();
    }, 60);
  }
  function answer() {
    isGreeting = false;
    if (isLeaving) on.stay?.();
    isLeaving = false;
    respond();
  }

  async function run(calls: TEvent[], hasSpoken: boolean) {
    const isEnd = calls.some(({ name }) => name === HANG_UP);
    // It would leave without a word.
    const isRude = isEnd && !hasSpoken && !isLeaving;
    await Promise.all(
      calls.map(async (call) => {
        const name = asString(call.name) ?? "";
        send({
          type: "conversation.item.create",
          item: {
            type: "function_call_output",
            call_id: call.call_id,
            output:
              isRude && name === HANG_UP
                ? '{"error":"Say goodbye in a few words, and call it again."}'
                : await on.run(name, asString(call.arguments) ?? "{}"),
          },
        });
      })
    );
    if (isEnd && !isRude) isLeaving = true;
    else if (!isOver) respond();
  }

  function handle(event: TEvent) {
    const id = asString(event.item_id) ?? "";
    switch (event.type) {
      case "response.created":
        answering = isObject(event.response)
          ? (asString(event.response.id) ?? "one")
          : "one";
        if (on.left() === 0) spoken = [];
        break;
      case "response.output_audio.delta": {
        if (dropped.has(asString(event.response_id) ?? "")) break;
        const pcm = down(fromBase64(asString(event.delta) ?? ""));
        const ms = pcm.length / (CALL_RATE / 1000);
        const last = spoken.at(-1);
        if (last?.id === id) last.ms += ms;
        else spoken.push({ id, ms });
        on.speak(pcm);
        break;
      }
      case "response.output_audio_transcript.done":
        on.said({ who: "us", text: asString(event.transcript) ?? "" });
        break;
      case "input_audio_buffer.speech_started": {
        gone.heard();
        const one: TTheirs = {
          isOver: on.left() > 0 || answering !== null || isLeaving,
          isLong: false,
          isAfterBye: isLeaving,
          isJudged: false,
        };
        speaking = one;
        theirs.set(id, one);
        if (isLeaving) on.stay?.();
        if (!one.isOver || how.interrupt === "never") break;
        if (how.interrupt === "easily") {
          one.isJudged = true;
          cut();
          break;
        }
        one.timer = setTimeout(() => {
          if (isOver || performance.now() - voiceAt > 250) return;
          one.isLong = true;
          on.hold(true);
          // It may be somebody next to them, or a television.
          one.timer = setTimeout(() => !isOver && on.hold(false), HELD_MS);
        }, NOD_MS);
        break;
      }
      case "input_audio_buffer.speech_stopped":
        gone.heard();
        clearTimeout(speaking?.timer);
        speaking = null;
        break;
      case "input_audio_buffer.committed": {
        const one = theirs.get(id);
        // Said in the quiet, it is answered at once: its words come later.
        if (!one?.isOver || one.isJudged) answer();
        // Nobody nods for so long.
        else if (one.isLong) judge(one, null);
        else one.timer = setTimeout(() => judge(one, null), READ_MS);
        break;
      }
      case "conversation.item.input_audio_transcription.completed": {
        const text = asString(event.transcript)?.trim() ?? "";
        const one = theirs.get(id);
        theirs.delete(id);
        if (one?.isOver && !one.isJudged) judge(one, text);
        if (text) on.said({ who: "customer", text });
        break;
      }
      case "conversation.item.input_audio_transcription.failed": {
        const one = theirs.get(id);
        theirs.delete(id);
        if (one?.isOver) judge(one, null);
        break;
      }
      case "error":
        log.warn("The AI on the phone complained", {
          reason: isObject(event.error) ? event.error.code : null,
        });
        break;
      case "response.done": {
        const response = isObject(event.response) ? event.response : {};
        answering = null;
        const output = Array.isArray(response.output)
          ? response.output.filter(isObject)
          : [];
        if (response.status === "failed") {
          if (++failed >= MOST_FAILED) {
            stop();
            close();
            on.lost("It could not answer");
          } else setTimeout(() => !isOver && respond(), 400 * failed);
          break;
        }
        failed = 0;
        const calls = output.filter(({ type }) => type === "function_call");
        if (calls.length > 0 && response.status !== "cancelled") {
          isAsked = false;
          run(
            calls,
            output.some(({ type }) => type === "message")
          ).catch(() => respond());
          break;
        }
        if (isAsked) {
          isAsked = false;
          respond();
        }
      }
    }
  }

  // On its own: a key without this model still gets to talk.
  send(
    session({
      audio: {
        input: {
          transcription: {
            model: "gpt-transcribe",
            ...(hears.length === 1 ? { language: hears[0] } : {}),
          },
        },
      },
    })
  );
  const opening = openingOf(brief);
  if (opening !== null) {
    // As something that happened: as instructions it would take the place of its own.
    tell(`(${opening})`);
    respond();
  }
  return {
    hear(frame) {
      if (isVoice(frame)) voiceAt = performance.now();
      send({ type: "input_audio_buffer.append", audio: base64(up(frame)) });
    },
    close() {
      stop();
      close();
    },
  };
}

import {
  actsOut,
  CALL_RATE,
  type TCallPause,
  type TVoiceModel,
} from "@palaloe/contracts";
import {
  AiError,
  asString,
  isObject,
  LIST_TIMEOUT_MS,
  type TAiConnection,
  type TJson,
} from "$pkg/ai";
import { bytesOf } from "../pcm";
import type { TListed, TListening, TService, TTalker } from "../types";
import {
  bytesIn,
  formOf,
  getJson,
  listIn,
  send,
  words,
  writeOut,
} from "./http";

/** https://elevenlabs.io/docs/api-reference */

const headers = (key: string | null) => ({ "xi-api-key": key ?? "" });
const PAGES = 4;

/** Made for talking live, the best of them first. */
const QUICK = [
  "eleven_v4_turbo",
  "eleven_flash_v2_5",
  "eleven_v3_conversational",
];
/** Takes the language from the text and refuses to be told. */
const NO_LANGUAGE = "eleven_multilingual_v2";
const acts = (model: string | null) => actsOut(model ?? QUICK[0] ?? "");

/** How long it is quiet, and how sure it is, before a turn is over. */
const PAUSES: Record<
  TCallPause,
  { silenceMs: number; vad: number; sure?: number }
> = {
  short: { silenceMs: 100, vad: 0.9, sure: 0.7 },
  normal: { silenceMs: 300, vad: 1.5 },
  long: { silenceMs: 1000, vad: 2.5, sure: 0.9 },
};

function listening({ model, languages, pause, isEarly }: TListening) {
  const [language, ...others] = languages;
  const { silenceMs, vad, sure } = PAUSES[pause];
  const isLive = model === "scribe_v3_live";
  const query = new URLSearchParams({
    model_id: model,
    audio_format: `pcm_${CALL_RATE}`,
    ...(language && { language_code: language }),
    // It hears that a sentence is over, not only that it is quiet.
    commit_strategy: isLive ? "turn_prediction" : "vad",
    vad_silence_threshold_secs: String(isLive ? vad : silenceMs / 1000),
    // A shop, a street, a radio: only whoever holds the phone is meant.
    filter_background_audio: "true",
    ...(isLive && {
      end_of_turn_silence_ms: String(silenceMs),
      ...(sure && { end_of_turn_threshold: String(sure) }),
      ...(isEarly && { eager_end_of_turn_threshold: "0.5" }),
    }),
  });
  if (isLive) {
    for (const other of others) query.append("secondary_languages", other);
  }
  return query;
}

/** Nothing for this long, before its first sound and within a line. */
const FIRST_MS = 3_500;
const NEXT_MS = 3_000;
/** They hang up on a silent line after 20 s. */
const ALIVE_MS = 8_000;

/** https://elevenlabs.io/docs/api-reference/text-to-dialogue/ttd-websocket */
function talking(
  to: TAiConnection,
  {
    voice,
    model,
    language,
    tone,
  }: Parameters<NonNullable<TService["talker"]>>[1]
): TTalker {
  const query = new URLSearchParams({
    model_id: model ?? QUICK[0] ?? "",
    output_format: `pcm_${CALL_RATE}`,
    language_code: language,
    sync_alignment: "true",
  });
  type TSession = {
    socket: WebSocket;
    ready: Promise<void>;
    /** What it said and nobody took yet. */
    said: TJson[];
    wake: () => void;
    isGone: boolean;
  };
  let isOver = false;
  let session = open();

  function open(): TSession {
    const socket = new WebSocket(
      `${to.baseUrl.replace(/^http/, "ws")}/v1/text-to-dialogue/stream-input?${query}`,
      { headers: headers(to.apiKey) } as unknown as string[]
    );
    const { promise, resolve, reject } = Promise.withResolvers<void>();
    // Whoever says something hears of it; nobody may be waiting.
    promise.catch(() => undefined);
    const mine: TSession = {
      socket,
      ready: promise,
      said: [],
      wake: () => undefined,
      isGone: false,
    };
    const gone = (reason: string) => {
      if (mine.isGone) return;
      mine.isGone = true;
      reject(new AiError(reason, 502, to.provider));
      mine.wake();
    };
    socket.onopen = () => {
      socket.send(
        JSON.stringify({
          voices: [voice],
          ...(tone && {
            voice_settings: {
              stability: tone.stability,
              ...(model?.startsWith("eleven_v3")
                ? {}
                : { similarity: tone.similarity }),
            },
          }),
        })
      );
      resolve();
    };
    socket.onmessage = ({ data }) => {
      const event: unknown = JSON.parse(String(data));
      if (isObject(event)) mine.said.push(event);
      mine.wake();
    };
    socket.onerror = () => gone("It could not be reached");
    socket.onclose = ({ code, reason }) =>
      gone(reason || `It hung up (${code})`);
    return mine;
  }

  const alive = setInterval(() => {
    const { socket } = session;
    if (socket.readyState === WebSocket.OPEN) {
      socket.send('{"keep_alive":true}');
    }
  }, ALIVE_MS);
  alive.unref();

  return {
    async *say({ text, isNew }, signal, reached) {
      if (session.isGone && !isOver) session = open();
      const now = session;
      const stop = () => now.wake();
      signal.addEventListener("abort", stop);
      try {
        await Promise.race([
          now.ready,
          Bun.sleep(FIRST_MS).then(() => {
            throw new AiError("It could not be reached", 504, to.provider);
          }),
        ]);
        if (signal.aborted) return;
        now.said = [];
        now.socket.send(
          JSON.stringify({
            inputs: [{ text: `${text} `, voice_id: voice, new_turn: isNew }],
            flush: true,
          })
        );
        let ms = 0;
        let letters = 0;
        while (!signal.aborted) {
          const event = now.said.shift();
          if (!event) {
            if (now.isGone) await now.ready.then(() => hungUp(to));
            const isLate = await quietFor(now, ms ? NEXT_MS : FIRST_MS);
            if (isLate) {
              throw new AiError("It stopped speaking", 504, to.provider);
            }
            continue;
          }
          if (event.error) {
            throw new AiError(
              asString(event.message) ?? asString(event.error) ?? "It refused",
              502,
              to.provider
            );
          }
          const sound = asString(event.audio);
          if (sound) {
            const bytes = new Uint8Array(Buffer.from(sound, "base64"));
            letters += timed(event.alignment, (count, at) =>
              reached(Math.min(text.length, letters + count), ms + at)
            );
            ms += bytes.length / 2 / (CALL_RATE / 1000);
            yield bytes;
          }
          if (event.is_final_audio_for_turn === true) return;
        }
      } finally {
        signal.removeEventListener("abort", stop);
      }
    },
    close() {
      isOver = true;
      clearInterval(alive);
      session.isGone = true;
      session.socket.close();
      session.wake();
    },
  };
}

const hungUp = (to: TAiConnection): never => {
  throw new AiError("It hung up", 502, to.provider);
};

/** Resolves to whether nothing came for `ms`. */
function quietFor(one: { wake: () => void }, ms: number): Promise<boolean> {
  return new Promise((resolve) => {
    const late = setTimeout(() => resolve(true), ms);
    one.wake = () => {
      clearTimeout(late);
      resolve(false);
    };
  });
}

/** Tells of each word when it is over; answers with how many letters there were. */
function timed(
  alignment: unknown,
  tell: (letters: number, ms: number) => void
): number {
  if (!isObject(alignment)) return 0;
  const {
    chars,
    char_start_times_ms: starts,
    char_durations_ms: lasts,
  } = alignment;
  if (!Array.isArray(chars) || !Array.isArray(starts)) return 0;
  for (const [i, char] of chars.entries()) {
    if (char !== " " && i < chars.length - 1) continue;
    const last = Array.isArray(lasts) && char !== " " ? Number(lasts[i]) : 0;
    tell(i + 1, Number(starts[i]) + (last || 0));
  }
  return chars.length;
}

export const elevenlabs: TService = {
  async voices(to, language) {
    const found: TListed[] = [];
    let next = "";
    for (let page = 0; page < PAGES; page++) {
      const json = await getJson(
        to,
        `/v2/voices?page_size=100${next && `&next_page_token=${encodeURIComponent(next)}`}`,
        headers(to.apiKey)
      );
      for (const one of listIn(json.voices)) {
        const id = asString(one.voice_id);
        if (!id) continue;
        const labels = isObject(one.labels) ? one.labels : {};
        const speaks = listIn(one.verified_languages).map(
          (known) => asString(known.language) ?? ""
        );
        const isTheirs = ["cloned", "generated", "professional"].includes(
          asString(one.category) ?? ""
        );
        found.push({
          id,
          // "George - Warm, Captivating Storyteller": the rest is to be heard.
          name: asString(one.name)?.split(" - ")[0]?.trim() || id,
          traits: [
            ...(isTheirs ? ["Yours"] : []),
            ...words(labels.gender, labels.accent, labels.use_case),
          ],
          language: speaks.includes(language)
            ? language
            : (asString(labels.language) ?? null),
        });
      }
      next = asString(json.next_page_token) ?? "";
      if (json.has_more !== true || !next) break;
    }
    return found;
  },

  async speech(to) {
    const response = await send(to, "/v1/models", {
      headers: headers(to.apiKey),
      timeoutMs: LIST_TIMEOUT_MS,
    });
    const rank = (id: string) => (QUICK.indexOf(id) + 1 || 99) - 1;
    return listIn(await response.json().catch(() => null))
      .filter((one) => one.can_do_text_to_speech === true)
      .flatMap((one): TVoiceModel[] => {
        const id = asString(one.model_id);
        if (!id) return [];
        const name = asString(one.name) ?? id;
        return [{ id, name, ...(QUICK.includes(id) ? { isQuick: true } : {}) }];
      })
      .toSorted((a, b) => rank(a.id) - rank(b.id));
  },

  ears: [
    { id: "scribe_v3_live", name: "Scribe v3 Live", isQuick: true },
    { id: "scribe_v2_realtime", name: "Scribe v2 Realtime" },
  ],

  ear: (to, how) => ({
    url: `${to.baseUrl}/v1/speech-to-text/realtime?${listening(how)}`,
    headers: headers(to.apiKey),
    isReady: (event) => event.message_type === "session_started",
    frame: (pcm) => ({
      message_type: "input_audio_chunk",
      audio_base_64: Buffer.from(bytesOf(pcm)).toString("base64"),
      commit: false,
      sample_rate: CALL_RATE,
    }),
    read(event) {
      const text = asString(event.text)?.trim();
      switch (event.message_type) {
        case "partial_transcript":
          return text ? { hears: text } : null;
        case "eager_end_of_turn":
          return text ? { maybe: text } : null;
        case "committed_transcript":
          return { said: text ?? "" };
        // One commit too many is not the end of the call.
        case "commit_throttled":
          return null;
      }
      return asString(event.error)
        ? { failed: asString(event.error) as string }
        : null;
    },
  }),

  talker: (to, how) => (acts(how.model) ? talking(to, how) : null),
  hasCues: acts,

  async *say(
    to,
    { voice, text, before, model, language, isSure, speed, tone },
    signal
  ) {
    const isActing = acts(model);
    yield* bytesIn(
      await send(
        to,
        `/v1/text-to-speech/${encodeURIComponent(voice)}/stream?output_format=pcm_${CALL_RATE}`,
        {
          method: "POST",
          headers: {
            ...headers(to.apiKey),
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            text,
            model_id: model ?? QUICK[0],
            ...(isSure && model !== NO_LANGUAGE
              ? { language_code: language }
              : {}),
            ...(before ? { previous_text: before } : {}),
            // Left out, the voice keeps the ones its owner gave it.
            ...(tone || (speed !== 1 && !isActing)
              ? {
                  voice_settings: {
                    ...(isActing ? {} : { speed }),
                    ...(tone && {
                      stability: tone.stability,
                      similarity_boost: tone.similarity,
                      style: tone.style,
                    }),
                  },
                }
              : {}),
          }),
          signal,
        }
      )
    );
  },

  write: (to, recording) =>
    writeOut(
      to,
      "/v1/speech-to-text",
      {
        headers: headers(to.apiKey),
        body: formOf(recording, {
          model_id: "scribe_v3",
          tag_audio_events: "false",
        }),
      },
      (json) => json.text
    ),
};

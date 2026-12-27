import {
  CALL_RATE,
  type TCallPause,
  type TVoiceModel,
} from "@palaloe/contracts";
import { asString, isObject, LIST_TIMEOUT_MS } from "$pkg/ai";
import { bytesOf } from "../pcm";
import type { TListed, TListening, TService } from "../types";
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
            ...words(labels.gender, labels.accent),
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

  async *say(
    to,
    { voice, text, before, model, language, isSure, speed, tone },
    signal
  ) {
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
            ...(tone || speed !== 1
              ? {
                  voice_settings: {
                    speed,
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

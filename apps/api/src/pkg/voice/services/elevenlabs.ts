import { CALL_RATE } from "@palaloe/contracts";
import { asString, isObject } from "$pkg/ai";
import { bytesOf } from "../pcm";
import type { TListed, TService } from "../types";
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

  ear: (to) => ({
    url: `${to.baseUrl}/v1/speech-to-text/realtime?${new URLSearchParams({
      model_id: "scribe_v3_live",
      audio_format: `pcm_${CALL_RATE}`,
      // It hears that a sentence is over, not only that it is quiet.
      commit_strategy: "turn_prediction",
      end_of_turn_silence_ms: "500",
      vad_silence_threshold_secs: "1.5",
    })}`,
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
          return text ? { began: true } : null;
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

  async *say(to, { voice, text, before }, signal) {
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
            model_id: "eleven_v4_turbo",
            ...(before ? { previous_text: before } : {}),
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

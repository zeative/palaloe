import { CALL_RATE, type TCallPause } from "@palaloe/contracts";
import { AiError, asString, isObject } from "$pkg/ai";
import { bytesOf } from "../pcm";
import type { TListed, TService } from "../types";
import {
  bytesIn,
  getJson,
  listIn,
  reasonIn,
  send,
  words,
  writeOut,
} from "./http";

/** https://docs.inworld.ai/api-reference */

/** The key as it is copied there is in Base64 already. */
const headers = (key: string | null) => ({ Authorization: `Basic ${key}` });
const EAR = "inworld/inworld-stt-1.5";
/** How sure it is that a turn is over. */
const PAUSES: Record<TCallPause, number> = {
  short: 0.25,
  normal: 0.4,
  long: 0.7,
};
/** It has three ways to say something, not a scale. */
const deliveryOf = (stability: number) =>
  stability > 0.66 ? "STABLE" : stability < 0.34 ? "CREATIVE" : "BALANCED";

export const inworld: TService = {
  async voices(to) {
    const found: TListed[] = [];
    let next = "";
    do {
      const json = await getJson(
        to,
        `/voices/v1/voices?pageSize=1000${next && `&pageToken=${encodeURIComponent(next)}`}`,
        headers(to.apiKey)
      );
      for (const one of listIn(json.voices)) {
        const id = asString(one.voiceId);
        if (!id) continue;
        found.push({
          id,
          name: asString(one.displayName) ?? id,
          traits: [
            ...(one.source !== "SYSTEM" ? ["Yours"] : []),
            ...words(one.gender),
          ],
          language: asString(one.languageCode) ?? null,
        });
      }
      next = asString(json.nextPageToken) ?? "";
    } while (next && found.length < 2000);
    return found;
  },

  speech: async () => [
    { id: "inworld-tts-2", name: "TTS 2", isQuick: true },
    { id: "inworld-tts-2-flash", name: "TTS 2 Flash", isQuick: true },
  ],

  ears: [
    { id: EAR, name: "STT 1.5", isQuick: true },
    { id: "inworld/inworld-stt-1", name: "STT 1" },
  ],

  ear: (to, { model, languages, pause }) => ({
    url: `${to.baseUrl}/stt/v1/transcribe:streamBidirectional`,
    headers: headers(to.apiKey),
    greeting: {
      transcribeConfig: {
        modelId: model,
        audioEncoding: "LINEAR16",
        sampleRateHertz: CALL_RATE,
        numberOfChannels: 1,
        endOfTurnConfidenceThreshold: PAUSES[pause],
        language: languages[0],
      },
      audioProtocol: "BINARY",
    },
    frame: bytesOf,
    read(event) {
      if (event.error) {
        return { failed: reasonIn(event) ?? "It stopped hearing" };
      }
      const result = isObject(event.result) ? event.result : {};
      if (!isObject(result.transcription)) return null;
      const text = asString(result.transcription.transcript)?.trim();
      if (result.transcription.isFinal === true) return { said: text ?? "" };
      return text ? { hears: text } : null;
    },
  }),

  async *say(to, { voice, text, before, model, speed, tone }, signal) {
    const response = await send(to, "/tts/v1/voice:stream", {
      method: "POST",
      headers: { ...headers(to.apiKey), "Content-Type": "application/json" },
      body: JSON.stringify({
        text,
        voiceId: voice,
        modelId: model ?? "inworld-tts-2",
        audioConfig: {
          audioEncoding: "PCM",
          sampleRateHertz: CALL_RATE,
          ...(speed !== 1 ? { speakingRate: speed } : {}),
        },
        ...(tone ? { deliveryMode: deliveryOf(tone.stability) } : {}),
        ...(before
          ? { synthesisContext: { previousRequests: [{ text: before }] } }
          : {}),
      }),
      signal,
    });
    // A line of JSON for each piece of sound.
    const decoder = new TextDecoder();
    let kept = "";
    const soundIn = (line: string) => {
      if (!line.trim()) return null;
      const json: unknown = JSON.parse(line);
      if (isObject(json) && json.error) {
        throw new AiError(reasonIn(json) ?? "It refused", 502, to.provider);
      }
      const result = isObject(json) && isObject(json.result) ? json.result : {};
      const sound = asString(result.audioContent);
      return sound ? new Uint8Array(Buffer.from(sound, "base64")) : null;
    };
    for await (const piece of bytesIn(response)) {
      const lines = (kept + decoder.decode(piece, { stream: true })).split(
        "\n"
      );
      kept = lines.pop() ?? "";
      for (const line of lines) {
        const sound = soundIn(line);
        if (sound) yield sound;
      }
    }
    const last = soundIn(kept);
    if (last) yield last;
  },

  write: (to, { bytes, mimeType }) =>
    writeOut(
      to,
      "/stt/v1/transcribe",
      {
        headers: { ...headers(to.apiKey), "Content-Type": "application/json" },
        body: JSON.stringify({
          transcribeConfig: {
            modelId: EAR,
            audioEncoding: mimeType.includes("ogg")
              ? "OGG_OPUS"
              : "AUTO_DETECT",
          },
          audioData: { content: Buffer.from(bytes).toString("base64") },
        }),
      },
      (json) =>
        isObject(json.transcription) ? json.transcription.transcript : undefined
    ),
};

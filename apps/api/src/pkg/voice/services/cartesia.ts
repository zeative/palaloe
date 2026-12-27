import { CALL_RATE, type TCallPause } from "@palaloe/contracts";
import { asString } from "$pkg/ai";
import { bytesOf } from "../pcm";
import type { TListed, TService } from "../types";
import { bytesIn, getJson, listIn, send, words } from "./http";

/** https://docs.cartesia.ai/api-reference */

const VERSION = "2026-08-14";
const headers = (key: string | null) => ({
  "X-API-Key": key ?? "",
  "Cartesia-Version": VERSION,
});
const GENDER: Record<string, string> = {
  masculine: "Male",
  feminine: "Female",
};
const PAGES = 4;
/** How sure it is that they still speak when it takes the turn to be over. */
const PAUSES: Record<TCallPause, [end: number, early: number, most: number]> = {
  short: [0.45, 0.7, 3000],
  normal: [0.3, 0.6, 5600],
  long: [0.12, 0.45, 8000],
};

export const cartesia: TService = {
  async voices(to, language) {
    const found = new Map<string, TListed>();
    const list = async (query: string, pages: number) => {
      let next = "";
      for (let page = 0; page < pages; page++) {
        const json = await getJson(
          to,
          `/voices?limit=100${query}${next && `&starting_after=${encodeURIComponent(next)}`}`,
          headers(to.apiKey)
        );
        for (const one of listIn(json.data)) {
          const id = asString(one.id);
          if (!id || found.has(id)) continue;
          const native = listIn(one.accents).find(
            (accent) => accent.is_native === true
          );
          found.set(id, {
            id,
            name: asString(one.name) ?? id,
            traits: [
              ...(one.is_owner === true ? ["Yours"] : []),
              ...words(GENDER[asString(one.gender) ?? ""], one.tagline),
            ],
            language: query
              ? language
              : (asString(native?.locale) ?? asString(one.language) ?? null),
          });
        }
        next = asString(json.next_page) ?? "";
        if (json.has_more !== true || !next) break;
      }
    };
    await list(`&language=${language}`, 1);
    await list("", PAGES);
    return [...found.values()];
  },

  speech: async () => [
    { id: "sonic-3.6", name: "Sonic 3.6", isQuick: true },
    { id: "sonic-3.5", name: "Sonic 3.5", isQuick: true },
    { id: "sonic-3", name: "Sonic 3", isQuick: true },
  ],

  ears: [
    // The other one hears five languages, and no Indonesian.
    { id: "ink-preview", name: "Ink Preview", isQuick: true },
    { id: "ink-2", name: "Ink 2", isQuick: true },
  ],

  ear: (to, { model, languages, pause }) => {
    const [end, early, most] = PAUSES[pause];
    const query = new URLSearchParams({
      model,
      encoding: "pcm_s16le",
      sample_rate: String(CALL_RATE),
      cartesia_version: VERSION,
      turn_end_threshold: String(end),
      turn_eager_end_threshold: String(early),
      turn_end_timeout_ms: String(most),
    });
    if (model !== "ink-2") {
      for (const hint of languages) query.append("language_hint", hint);
    }
    return {
      url: `${to.baseUrl}/stt/turns/websocket?${query}`,
      headers: headers(to.apiKey),
      isReady: (event) => event.type === "connected",
      frame: bytesOf,
      read(event) {
        switch (event.type) {
          case "turn.update": {
            const words = asString(event.transcript);
            return words ? { hears: words } : null;
          }
          case "turn.eager_end":
            return { maybe: asString(event.transcript) ?? "" };
          case "turn.end":
            return {
              said: asString(event.transcript) ?? "",
              language: asString(listIn(event.languages)[0]?.language),
            };
          case "error":
            return { failed: asString(event.message) ?? "It stopped hearing" };
        }
        return null;
      },
    };
  },

  async *say(to, { voice, text, language, model, speed }, signal) {
    yield* bytesIn(
      await send(to, "/tts/bytes", {
        method: "POST",
        headers: { ...headers(to.apiKey), "Content-Type": "application/json" },
        body: JSON.stringify({
          model_id: model ?? "sonic-3.6",
          transcript: text,
          voice: { id: voice },
          locale: language,
          ...(speed !== 1 ? { generation_config: { speed } } : {}),
          output_format: {
            container: "raw",
            encoding: "pcm_s16le",
            sample_rate: CALL_RATE,
          },
        }),
        signal,
      })
    );
  },
};

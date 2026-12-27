import { CALL_RATE } from "@palaloe/contracts";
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

  ear: (to, language) => {
    const query = new URLSearchParams({
      model: "ink-preview",
      encoding: "pcm_s16le",
      sample_rate: String(CALL_RATE),
      cartesia_version: VERSION,
    });
    for (const hint of new Set([language, "en"])) {
      query.append("language_hint", hint);
    }
    return {
      url: `${to.baseUrl}/stt/turns/websocket?${query}`,
      headers: headers(to.apiKey),
      isReady: (event) => event.type === "connected",
      frame: bytesOf,
      read(event) {
        switch (event.type) {
          case "turn.start":
            return { began: true };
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

  async *say(to, { voice, text, language }, signal) {
    yield* bytesIn(
      await send(to, "/tts/bytes", {
        method: "POST",
        headers: { ...headers(to.apiKey), "Content-Type": "application/json" },
        body: JSON.stringify({
          model_id: "sonic-3.6",
          transcript: text,
          voice: { id: voice },
          locale: language,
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

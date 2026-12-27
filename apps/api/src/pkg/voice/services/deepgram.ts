import { CALL_RATE } from "@palaloe/contracts";
import { asString, isObject } from "$pkg/ai";
import { bytesOf } from "../pcm";
import type { TService } from "../types";
import { bytesIn, getJson, listIn, send, words, writeOut } from "./http";

/** https://developers.deepgram.com/reference */

const headers = (key: string | null) => ({ Authorization: `Token ${key}` });

export const deepgram: TService = {
  async voices(to) {
    const { tts } = await getJson(to, "/v1/models", headers(to.apiKey));
    return listIn(tts).flatMap((one) => {
      const id = asString(one.canonical_name);
      if (!id) return [];
      const about = isObject(one.metadata) ? one.metadata : {};
      const tags = Array.isArray(about.tags) ? about.tags : [];
      const languages = Array.isArray(one.languages) ? one.languages : [];
      return [
        {
          id,
          name: words(one.name)[0] ?? id,
          traits: [
            ...(tags.includes("feminine") ? ["Female"] : []),
            ...(tags.includes("masculine") ? ["Male"] : []),
            ...words(about.accent),
          ],
          language: asString(languages[0]) ?? null,
        },
      ];
    });
  },

  ear: (to, language) => {
    const query = new URLSearchParams({
      model: "flux-general-multi",
      encoding: "linear16",
      sample_rate: String(CALL_RATE),
    });
    for (const hint of new Set([language, "en"])) {
      query.append("language_hint", hint);
    }
    return {
      url: `${to.baseUrl}/v2/listen?${query}`,
      headers: headers(to.apiKey),
      isReady: (event) => event.type === "Connected",
      frame: bytesOf,
      read(event) {
        if (event.type === "TurnInfo") {
          if (event.event === "StartOfTurn") return { began: true };
          if (event.event !== "EndOfTurn") return null;
          const [spoken] = Array.isArray(event.languages)
            ? event.languages
            : [];
          return {
            said: asString(event.transcript) ?? "",
            language: asString(spoken),
          };
        }
        return event.type === "Error"
          ? { failed: asString(event.description) ?? "It stopped hearing" }
          : null;
      },
    };
  },

  async *say(to, { voice, text }, signal) {
    // Their older voices are at an address of their own.
    const path = voice.startsWith("flux-") ? "/v2/speak" : "/v1/speak";
    const query = new URLSearchParams({
      model: voice,
      encoding: "linear16",
      container: "none",
      sample_rate: String(CALL_RATE),
    });
    yield* bytesIn(
      await send(to, `${path}?${query}`, {
        method: "POST",
        headers: { ...headers(to.apiKey), "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
        signal,
      })
    );
  },

  write: (to, { bytes, mimeType }) =>
    writeOut(
      to,
      "/v1/listen?model=nova-3&language=multi&smart_format=true",
      {
        headers: { ...headers(to.apiKey), "Content-Type": mimeType },
        body: bytes,
      },
      (json) => {
        const results = isObject(json.results) ? json.results : {};
        const [channel] = listIn(results.channels);
        return listIn(channel?.alternatives)[0]?.transcript;
      }
    ),
};

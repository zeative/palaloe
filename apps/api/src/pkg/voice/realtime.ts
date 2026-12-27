import {
  CALL_RATE,
  type TCallLine,
  type TCallPause,
  type TCallSettings,
  type TVoiceModel,
} from "@palaloe/contracts";
import { asString, isObject, type TAiConnection } from "$pkg/ai";
import { log } from "$pkg/logger";
import { bytesOf, resampler, samplesOf } from "./pcm";
import { connect, type TEvent } from "./socket";
import type { TBrief, THandlers, TListed, TVoice } from "./types";

/**
 * Models that hear and speak by themselves, over the socket OpenAI and Gemini
 * each have for it. What they hear and say comes back as text too.
 */

const OUT_RATE = 24_000;
const LIST_MS = 10_000;
const MODEL_MS = 60 * 60_000;
export const GEMINI = "https://generativelanguage.googleapis.com";

const headersOf = (to: TAiConnection): Record<string, string> =>
  to.provider === "openai"
    ? { Authorization: `Bearer ${to.apiKey}` }
    : { "x-goog-api-key": to.apiKey ?? "" };

const named = (names: string, traits: (trait: string) => string[]) =>
  names.split(" ").map((one): TListed => {
    const [name = "", trait = ""] = one.split(":");
    return {
      id: name,
      name: `${name[0]?.toUpperCase()}${name.slice(1)}`,
      traits: traits(trait),
      language: null,
    };
  });
/** Neither has more to list than these, and theirs all speak every language. */
const LISTED = {
  // The first two are the ones OpenAI recommends.
  openai: named(
    "marin cedar alloy ash ballad coral echo sage shimmer verse",
    () => []
  ),
  google: named(
    "Zephyr:Bright Puck:Upbeat Charon:Informative Kore:Firm Fenrir:Excitable Leda:Youthful Orus:Firm Aoede:Breezy Callirrhoe:Easy-going Autonoe:Bright Enceladus:Breathy Iapetus:Clear Umbriel:Easy-going Algieba:Smooth Despina:Smooth Erinome:Clear Algenib:Gravelly Rasalgethi:Informative Laomedeia:Upbeat Achernar:Soft Alnilam:Firm Schedar:Even Gacrux:Mature Pulcherrima:Forward Achird:Friendly Zubenelgenubi:Casual Vindemiatrix:Gentle Sadachbia:Lively Sadaltager:Knowledgeable Sulafat:Warm",
    (trait) => [trait]
  ),
};
export const voicesOf = (speaker: keyof typeof LISTED) => LISTED[speaker];

const lists = new Map<string, { at: number; models: TVoiceModel[] }>();

/**
 * Its models that can do it, the newest first. Asked from the provider, so no
 * name in here grows old; the last resort is what was new in December 2026.
 */
export async function modelsOf(to: TAiConnection): Promise<TVoiceModel[]> {
  const key = `${to.provider} ${to.apiKey?.slice(-6)}`;
  const known = lists.get(key);
  if (known && Date.now() - known.at < MODEL_MS) return known.models;
  const isOpenAi = to.provider === "openai";
  let models = [isOpenAi ? "gpt-realtime-2.1" : "gemini-live-1"];
  try {
    const response = await fetch(
      isOpenAi
        ? `${to.baseUrl}/models`
        : `${GEMINI}/v1beta/models?pageSize=1000`,
      {
        headers: headersOf(to),
        signal: AbortSignal.timeout(LIST_MS),
      }
    );
    const json = (await response.json()) as Record<string, unknown>;
    const names = [json.data, json.models]
      .flatMap((list) => (Array.isArray(list) ? list.filter(isObject) : []))
      .filter(
        (one) =>
          isOpenAi ||
          (Array.isArray(one.supportedGenerationMethods) &&
            one.supportedGenerationMethods.includes("bidiGenerateContent"))
      )
      .flatMap((one) => asString(one.id) ?? asString(one.name) ?? [])
      .map((name) => name.replace(/^models\//, ""));
    const fits = isOpenAi
      ? /^gpt-realtime(-\d+(\.\d+)?)?$/
      : /^gemini-live-\d+(\.\d+)?$/;
    // The others listen in, translate, or are of a certain day.
    const isOther = /transcri|whisper|translat|-\d{4}-\d\d-\d\d$/;
    const version = (name: string) =>
      Number(/(\d+(\.\d+)?)$/.exec(name)?.[1]) || 0;
    const found = names
      .filter((name) => !isOpenAi || name.startsWith("gpt-realtime"))
      .filter((name) => !isOther.test(name))
      .toSorted(
        (a, b) =>
          Number(fits.test(b)) - Number(fits.test(a)) ||
          version(b) - version(a) ||
          a.localeCompare(b)
      );
    if (found.length > 0) models = found;
  } catch {
    // The one we know may well do.
  }
  const listed = models.map((id): TVoiceModel => ({ id, name: id }));
  lists.set(key, { at: Date.now(), models: listed });
  return listed;
}

type TAs = {
  voice: string | null;
  /** Null for the newest. */
  model: string | null;
  how: Pick<TCallSettings, "speed" | "pause">;
};

export async function converse(
  to: TAiConnection,
  as: TAs,
  brief: TBrief,
  on: THandlers
): Promise<TVoice> {
  const model = as.model ?? (await modelsOf(to))[0]?.id ?? "";
  return to.provider === "openai"
    ? openAi(to, model, as, brief, on)
    : gemini(to, model, as, brief, on);
}

/** What they are to do first; nothing when the customer begins. */
const openingOf = ({ opening, greeting }: TBrief) =>
  opening !== null && greeting ? `Say exactly this: "${greeting}"` : opening;

const base64 = (pcm: Int16Array) =>
  Buffer.from(bytesOf(pcm)).toString("base64");
const fromBase64 = (text: string) => samplesOf(Buffer.from(text, "base64"));

const EAGERNESS: Record<TCallPause, string> = {
  short: "high",
  normal: "auto",
  long: "low",
};

/** https://developers.openai.com/api/docs/guides/realtime-conversations */
async function openAi(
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
  const { send, close } = await connect(
    to,
    {
      url: `${to.baseUrl}/realtime?model=${encodeURIComponent(model)}`,
      headers: headersOf(to),
    },
    {
      lost: on.lost,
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
                  interrupt_response: true,
                  create_response: true,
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
      handle(event, say) {
        switch (event.type) {
          case "response.output_audio.delta":
            on.speak(down(fromBase64(asString(event.delta) ?? "")));
            break;
          case "input_audio_buffer.speech_started":
            on.interrupted();
            break;
          case "response.output_audio_transcript.done":
            on.said({ who: "us", text: asString(event.transcript) ?? "" });
            break;
          case "conversation.item.input_audio_transcription.completed":
            on.said({
              who: "customer",
              text: asString(event.transcript) ?? "",
            });
            break;
          case "error":
            log.warn("The AI on the phone complained", {
              reason: isObject(event.error) ? event.error.code : null,
            });
            break;
          case "response.done": {
            const response = isObject(event.response) ? event.response : {};
            const output = Array.isArray(response.output)
              ? response.output
              : [];
            const calls = output.filter(
              (item) => isObject(item) && item.type === "function_call"
            ) as TEvent[];
            if (calls.length === 0) break;
            void Promise.all(
              calls.map(async (call) =>
                say({
                  type: "conversation.item.create",
                  item: {
                    type: "function_call_output",
                    call_id: call.call_id,
                    output: await on.run(
                      asString(call.name) ?? "",
                      asString(call.arguments) ?? "{}"
                    ),
                  },
                })
              )
            ).then(() => say({ type: "response.create" }));
          }
        }
      },
    }
  );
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
    send({ type: "response.create", response: { instructions: opening } });
  }
  return {
    hear: (frame) =>
      send({ type: "input_audio_buffer.append", audio: base64(up(frame)) }),
    close,
  };
}

/** Gemini speaks everything as an American would, unless told whose it is. */
const LOCALE: Record<string, string> = { id: "id-ID", en: "en-US" };
/** How long it is quiet before it answers; left out, it decides. */
const SILENCE_MS: Record<TCallPause, number | null> = {
  short: 300,
  normal: null,
  long: 1500,
};

/** https://aistudio.google.com/docs/live-api/get-started-websocket */
async function gemini(
  to: TAiConnection,
  model: string,
  { voice, how }: TAs,
  brief: TBrief,
  on: THandlers
): Promise<TVoice> {
  const { instructions, language, tools } = brief;
  const silenceMs = SILENCE_MS[how.pause];
  const down = resampler(OUT_RATE, CALL_RATE);
  // Words come in pieces; a line is what one of them said in one go.
  const line = { customer: "", us: "" };
  const finish = (who: TCallLine["who"]) => {
    const text = line[who].trim();
    line[who] = "";
    if (text) on.said({ who, text });
  };
  const { send, close } = await connect(
    to,
    {
      url: `${GEMINI}/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent`,
      headers: headersOf(to),
    },
    {
      lost: on.lost,
      greet: (say) =>
        say({
          setup: {
            model: `models/${model}`,
            generationConfig: {
              responseModalities: ["AUDIO"],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName: voice ?? "Zephyr" },
                },
                ...(LOCALE[language] ? { languageCode: LOCALE[language] } : {}),
              },
            },
            systemInstruction: { parts: [{ text: instructions }] },
            ...(silenceMs
              ? {
                  realtimeInputConfig: {
                    automaticActivityDetection: {
                      silenceDurationMs: silenceMs,
                    },
                  },
                }
              : {}),
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            ...(tools.length > 0
              ? {
                  tools: [
                    {
                      functionDeclarations: tools.map(
                        ({ function: tool }) => tool
                      ),
                    },
                  ],
                }
              : {}),
          },
        }),
      isReady: (event) => "setupComplete" in event,
      handle(event, say) {
        const content = isObject(event.serverContent)
          ? event.serverContent
          : {};
        const turn = isObject(content.modelTurn) ? content.modelTurn : {};
        for (const part of Array.isArray(turn.parts) ? turn.parts : []) {
          const sound = isObject(part) ? part.inlineData : null;
          const data = isObject(sound) ? asString(sound.data) : undefined;
          if (data) on.speak(down(fromBase64(data)));
        }
        const words = (value: unknown) =>
          isObject(value) ? (asString(value.text) ?? "") : "";
        const heard = words(content.inputTranscription);
        const spoken = words(content.outputTranscription);
        if (heard) {
          finish("us");
          line.customer += heard;
        }
        if (spoken) {
          finish("customer");
          line.us += spoken;
        }
        if (content.interrupted === true) on.interrupted();
        if (content.turnComplete === true) {
          finish("customer");
          finish("us");
        }
        if (isObject(event.toolCall)) {
          const calls = (
            Array.isArray(event.toolCall.functionCalls)
              ? event.toolCall.functionCalls
              : []
          ).filter(isObject);
          void Promise.all(
            calls.map(async ({ id, name, args }) => ({
              id,
              name,
              response: {
                result: await on.run(
                  asString(name) ?? "",
                  JSON.stringify(args ?? {})
                ),
              },
            }))
          ).then((functionResponses) =>
            say({ toolResponse: { functionResponses } })
          );
        }
      },
    }
  );
  const opening = openingOf(brief);
  if (opening !== null) send({ realtimeInput: { text: opening } });
  return {
    hear: (frame) =>
      send({
        realtimeInput: {
          audio: {
            data: base64(frame),
            mimeType: `audio/pcm;rate=${CALL_RATE}`,
          },
        },
      }),
    close() {
      finish("customer");
      finish("us");
      close();
    },
  };
}

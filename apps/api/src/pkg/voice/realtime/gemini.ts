import {
  CALL_RATE,
  type TCallInterrupt,
  type TCallLine,
  type TCallPause,
} from "@palaloe/contracts";
import { asString, isObject, type TAiConnection } from "$pkg/ai";
import { resampler } from "../pcm";
import { connect } from "../socket";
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

export const GEMINI = "https://generativelanguage.googleapis.com";

/** Gemini speaks everything as an American would, unless told whose it is. */
const LOCALE: Record<string, string> = { id: "id-ID", en: "en-US" };
/** How long it is quiet before it answers; left out, it decides. */
const SILENCE_MS: Record<TCallPause, number | null> = {
  short: 300,
  normal: null,
  long: 1500,
};

/** What it takes to stop it. It decides by the sound, and not by the words. */
const STOPPING: Record<TCallInterrupt, Record<string, unknown>> = {
  easily: {
    automaticActivityDetection: {
      startOfSpeechSensitivity: "START_SENSITIVITY_HIGH",
    },
  },
  normal: {
    automaticActivityDetection: {
      startOfSpeechSensitivity: "START_SENSITIVITY_LOW",
    },
  },
  never: { activityHandling: "NO_INTERRUPTION" },
};

/** https://aistudio.google.com/docs/live-api/get-started-websocket */
export async function gemini(
  to: TAiConnection,
  model: string,
  { voice, how }: TAs,
  brief: TBrief,
  on: THandlers
): Promise<TVoice> {
  const { instructions, language, tools } = brief;
  const silenceMs = SILENCE_MS[how.pause];
  const { automaticActivityDetection, ...stopping } = STOPPING[
    how.interrupt
  ] as Record<string, Record<string, unknown> | string | undefined>;
  const detection = {
    ...(automaticActivityDetection as Record<string, unknown> | undefined),
    ...(silenceMs ? { silenceDurationMs: silenceMs } : {}),
  };
  const down = resampler(OUT_RATE, CALL_RATE);
  /** It said goodbye. What it says after that is not said. */
  let isLeaving = false;
  let isAnswering = false;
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
      lost: (reason) => {
        gone.stop();
        on.lost(reason);
      },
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
            realtimeInputConfig: {
              ...stopping,
              ...(Object.keys(detection).length > 0
                ? { automaticActivityDetection: detection }
                : {}),
            },
            // Without it a call ends after a quarter of an hour.
            contextWindowCompression: { slidingWindow: {} },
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
          if (data && !isLeaving) {
            isAnswering = true;
            on.speak(down(fromBase64(data)));
          }
        }
        const words = (value: unknown) =>
          isObject(value) ? (asString(value.text) ?? "") : "";
        const heard = words(content.inputTranscription);
        const spoken = words(content.outputTranscription);
        if (heard) {
          gone.heard();
          if (isLeaving) on.stay?.();
          isLeaving = false;
          finish("us");
          line.customer += heard;
        }
        if (spoken) {
          finish("customer");
          line.us += spoken;
        }
        if (content.interrupted === true) on.interrupted();
        if (content.turnComplete === true) {
          isAnswering = false;
          finish("customer");
          finish("us");
        }
        // It is about to hang up: another line is opened before it does.
        if (isObject(event.goAway)) {
          stop();
          on.lost("Its time was up");
          return;
        }
        if (isObject(event.toolCall)) {
          const calls = (
            Array.isArray(event.toolCall.functionCalls)
              ? event.toolCall.functionCalls
              : []
          ).filter(isObject);
          const isEnd = calls.some(({ name }) => name === HANG_UP);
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
          ).then((functionResponses) => {
            isLeaving ||= isEnd;
            say({ toolResponse: { functionResponses } });
          });
        }
      },
    }
  );
  const gone = whenGone(
    () => on.left() === 0 && !isAnswering && !isLeaving && !line.customer,
    (text) => send({ realtimeInput: { text } }),
    () => {
      isLeaving = true;
      void on.run(HANG_UP, "{}");
    }
  );
  const stop = () => {
    gone.stop();
    close();
  };
  const opening = openingOf(brief);
  if (opening !== null) send({ realtimeInput: { text: `(${opening})` } });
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
      stop();
    },
  };
}

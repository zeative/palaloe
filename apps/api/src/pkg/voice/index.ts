import { CALL_RATE, type TCallLine } from "@palaloe/contracts";
import {
  AiError,
  asString,
  isObject,
  type TAiConnection,
  type TTool,
} from "$pkg/ai";
import { log } from "$pkg/logger";
import { bytesOf, resampler, samplesOf } from "./pcm";

/**
 * Someone from the AI on the phone: a model that hears and speaks, over the
 * socket OpenAI and Gemini each have for it. What it hears and says is handed
 * back as text too, for the chat.
 */

/** Best first: whose models can hold a conversation. */
export const VOICES = ["openai", "google"] as const;
export type TVoiceProvider = (typeof VOICES)[number];

export type TVoice = {
  /** One frame of the call. */
  hear: (frame: Int16Array) => void;
  close: () => void;
};

type TBrief = {
  instructions: string;
  /** What to open with; the customer picked up, or was picked up. */
  opening: string;
  tools: TTool[];
};

type THandlers = {
  /** Sound to play, faster than it is spoken, at the rate of a call. */
  speak: (pcm: Int16Array) => void;
  /** They spoke over it: what is still waiting to be played is not said. */
  interrupted: () => void;
  said: (line: TCallLine) => void;
  /** A tool's answer, as JSON. */
  run: (name: string, args: string) => Promise<string>;
  /** It is gone: nobody is talking to them any more. */
  lost: (reason: string) => void;
};

const OUT_RATE = 24_000;
const OPEN_MS = 10_000;
const MODEL_MS = 60 * 60_000;

const models = new Map<string, { at: number; model: string }>();

/**
 * The newest of its models that can do it. Asked from the provider, so no name
 * in here grows old; the last resort is what was new in December 2026.
 */
async function modelOf(to: TAiConnection): Promise<string> {
  const key = `${to.provider} ${to.apiKey?.slice(-6)}`;
  const known = models.get(key);
  if (known && Date.now() - known.at < MODEL_MS) return known.model;
  const isOpenAi = to.provider === "openai";
  let model = isOpenAi ? "gpt-realtime-2.1" : "gemini-live-1";
  try {
    const response = await fetch(
      isOpenAi
        ? `${to.baseUrl}/models`
        : `${GEMINI}/v1beta/models?pageSize=1000`,
      {
        headers: headersOf(to),
        signal: AbortSignal.timeout(OPEN_MS),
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
    const version = (name: string) =>
      Number(/(\d+(\.\d+)?)$/.exec(name)?.[1]) || 0;
    const [best] = names
      .filter((name) => fits.test(name))
      .toSorted((a, b) => version(b) - version(a));
    if (best) model = best;
  } catch {
    // The one we know may well do.
  }
  models.set(key, { at: Date.now(), model });
  return model;
}

const GEMINI = "https://generativelanguage.googleapis.com";
const headersOf = (to: TAiConnection): Record<string, string> =>
  to.provider === "openai"
    ? { Authorization: `Bearer ${to.apiKey}` }
    : { "x-goog-api-key": to.apiKey ?? "" };

export async function open(
  to: TAiConnection,
  brief: TBrief,
  on: THandlers
): Promise<TVoice> {
  const model = await modelOf(to);
  return to.provider === "openai"
    ? openAi(to, model, brief, on)
    : gemini(to, model, brief, on);
}

const base64 = (pcm: Int16Array) =>
  Buffer.from(bytesOf(pcm)).toString("base64");
const fromBase64 = (text: string) => samplesOf(Buffer.from(text, "base64"));

type TEvent = Record<string, unknown>;

/** A socket that speaks JSON, open once `isReady` has seen what it waits for. */
function connect(
  to: TAiConnection,
  url: string,
  {
    greet,
    isReady,
    handle,
    lost,
  }: {
    greet: (send: (event: TEvent) => void) => void;
    isReady: (event: TEvent) => boolean;
    handle: (event: TEvent, send: (event: TEvent) => void) => void;
    lost: (reason: string) => void;
  }
): Promise<{ send: (event: TEvent) => void; close: () => void }> {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(url, {
      headers: headersOf(to),
    } as unknown as string[]);
    let isOpen = false;
    let isDone = false;
    const send = (event: TEvent) => {
      if (socket.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify(event));
      }
    };
    const close = () => {
      isDone = true;
      clearTimeout(late);
      socket.close(1000);
    };
    const fail = (reason: string) => {
      if (isDone) return;
      close();
      if (isOpen) lost(reason);
      else reject(new AiError(reason, 502, to.provider));
    };
    const late = setTimeout(() => fail("It did not answer in time"), OPEN_MS);
    socket.onopen = () => greet(send);
    socket.onerror = () => fail("It could not be reached");
    socket.onclose = ({ code, reason }) =>
      fail(reason || `It hung up (${code})`);
    // Read at once and in order: sound that overtakes itself is noise.
    socket.binaryType = "arraybuffer";
    socket.onmessage = ({ data }) => {
      const text =
        typeof data === "string" ? data : new TextDecoder().decode(data);
      let event: unknown;
      try {
        event = JSON.parse(text);
      } catch {
        return;
      }
      if (!isObject(event) || isDone) return;
      if (!isOpen && isObject(event.error)) {
        return fail(asString(event.error.message) ?? "It refused");
      }
      if (!isOpen && isReady(event)) {
        isOpen = true;
        clearTimeout(late);
        resolve({ send, close });
      }
      handle(event, send);
    };
  });
}

/** https://developers.openai.com/api/docs/guides/realtime-conversations */
async function openAi(
  to: TAiConnection,
  model: string,
  { instructions, opening, tools }: TBrief,
  on: THandlers
): Promise<TVoice> {
  const up = resampler(CALL_RATE, OUT_RATE);
  const down = resampler(OUT_RATE, CALL_RATE);
  const url = `${to.baseUrl.replace(/^http/, "ws")}/realtime?model=${encodeURIComponent(model)}`;
  const format = { type: "audio/pcm", rate: OUT_RATE };
  const session = (more: TEvent) => ({
    type: "session.update",
    session: { type: "realtime", ...more },
  });
  const { send, close } = await connect(to, url, {
    lost: on.lost,
    greet: (say) =>
      say(
        session({
          instructions,
          output_modalities: ["audio"],
          audio: {
            input: {
              format,
              turn_detection: {
                type: "semantic_vad",
                interrupt_response: true,
                create_response: true,
              },
            },
            output: { format, voice: "marin" },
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
          on.said({ who: "customer", text: asString(event.transcript) ?? "" });
          break;
        case "error":
          log.warn("The AI on the phone complained", {
            reason: isObject(event.error) ? event.error.code : null,
          });
          break;
        case "response.done": {
          const response = isObject(event.response) ? event.response : {};
          const output = Array.isArray(response.output) ? response.output : [];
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
  });
  // On its own: a key without this model still gets to talk.
  send(
    session({
      audio: { input: { transcription: { model: "gpt-transcribe" } } },
    })
  );
  send({ type: "response.create", response: { instructions: opening } });
  return {
    hear: (frame) =>
      send({ type: "input_audio_buffer.append", audio: base64(up(frame)) }),
    close,
  };
}

/** https://aistudio.google.com/docs/live-api/get-started-websocket */
async function gemini(
  to: TAiConnection,
  model: string,
  { instructions, opening, tools }: TBrief,
  on: THandlers
): Promise<TVoice> {
  const down = resampler(OUT_RATE, CALL_RATE);
  const url = `${GEMINI.replace(/^http/, "ws")}/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent`;
  // Words come in pieces; a line is what one of them said in one go.
  const line = { customer: "", us: "" };
  const finish = (who: TCallLine["who"]) => {
    const text = line[who].trim();
    line[who] = "";
    if (text) on.said({ who, text });
  };
  const { send, close } = await connect(to, url, {
    lost: on.lost,
    greet: (say) =>
      say({
        setup: {
          model: `models/${model}`,
          generationConfig: { responseModalities: ["AUDIO"] },
          systemInstruction: { parts: [{ text: instructions }] },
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
      const content = isObject(event.serverContent) ? event.serverContent : {};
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
  });
  send({ realtimeInput: { text: opening } });
  return {
    hear: (frame) =>
      send({
        realtimeInput: {
          audio: { data: base64(frame), mimeType: "audio/pcm;rate=16000" },
        },
      }),
    close() {
      finish("customer");
      finish("us");
      close();
    },
  };
}

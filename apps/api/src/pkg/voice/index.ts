import {
  CALL_FRAME,
  CALL_RATE,
  SPEAKER_CAN,
  type TCallSettings,
  type TCallTrial,
  type TProvider,
  type TSpeaker,
  type TVoiceModel,
  type TVoiceOption,
  type TVoiceProvider,
} from "@palaloe/contracts";
import {
  AiError,
  asString,
  isObject,
  type TAiConnection,
  type TJson,
} from "$pkg/ai";
import { inSamples, steady } from "./pcm";
import { type TBrain, talk } from "./pipeline";
import { converse, modelsOf, voicesOf } from "./realtime";
import { GEMINI } from "./realtime/gemini";
import { cartesia } from "./services/cartesia";
import { deepgram } from "./services/deepgram";
import { elevenlabs } from "./services/elevenlabs";
import { formOf, listIn, writeOut } from "./services/http";
import { inworld } from "./services/inworld";
import type {
  TBrief,
  THandlers,
  TListed,
  TRecording,
  TService,
  TSound,
  TTiming,
  TVoice,
} from "./types";

/**
 * The AI's voice and ears. On the phone it is either a model that hears and
 * speaks by itself (OpenAI, Gemini), or the one that writes in the chat with a
 * voice from someone who makes them. And voice messages, written out.
 */

export type { TBrain } from "./pipeline";
export { HANG_UP, type TVoice } from "./types";

const SERVICES: Record<TVoiceProvider, TService> = {
  elevenlabs,
  cartesia,
  deepgram,
  inworld,
};

export type TSpeakerConnection = TAiConnection & { provider: TSpeaker };
export type TSpeaking = {
  to: TSpeakerConnection;
  /** Null for whichever is theirs first. */
  voice: string | null;
  /** What answers; the ones that hear and speak by themselves need none. */
  brain: TBrain | null;
  /** Who hears; null for whoever speaks. */
  ear: { to: TAiConnection; model: string } | null;
  how: TCallSettings;
};

const serviceOf = (provider: TProvider): TService | undefined =>
  SERVICES[provider as TVoiceProvider];

// --- Voices ---------------------------------------------------------------

const LIST_MS = 10 * 60_000;
const lists = new Map<string, { at: number; voices: TListed[] }>();

const speaks = ({ language }: TListed, wanted: string) =>
  language?.toLowerCase().split(/[-_]/)[0] === wanted;

/** Its own voices, those that grew up with `language` first. */
async function listed(
  to: TSpeakerConnection,
  language: string
): Promise<TListed[]> {
  if (to.provider === "openai" || to.provider === "google") {
    return voicesOf(to.provider);
  }
  const key = `${to.baseUrl} ${to.provider} ${to.apiKey?.slice(-8)} ${language}`;
  const known = lists.get(key);
  if (known && Date.now() - known.at < LIST_MS) return known.voices;
  const all = (await serviceOf(to.provider)?.voices(to, language)) ?? [];
  const rank = (one: TListed) =>
    (speaks(one, language) ? 0 : 4) +
    (one.traits.includes("Yours") ? 0 : 2) +
    // One recorded for adverts sounds like one on the phone, too.
    (one.traits.includes("Conversational") ? 0 : 1);
  const voices = all.toSorted((a, b) => rank(a) - rank(b));
  lists.set(key, { at: Date.now(), voices });
  return voices;
}

const languages = new Intl.DisplayNames(["en"], { type: "language" });
function languageName(code: string | null): string[] {
  try {
    return code ? [languages.of(code) ?? code] : [];
  } catch {
    return [];
  }
}

export async function voices(
  to: TSpeakerConnection,
  language: string
): Promise<TVoiceOption[]> {
  return (await listed(to, language)).map(
    ({ id, name, traits, language: native }) => ({
      id,
      name,
      about: [...traits, ...languageName(native)].join(", ") || null,
    })
  );
}

/** Whether a key is one of theirs. */
export async function check(to: TAiConnection): Promise<void> {
  await serviceOf(to.provider)?.voices(to, "en");
}

async function voiceOf(
  to: TSpeakerConnection,
  voice: string | null,
  language: string
): Promise<string> {
  const id = voice ?? (await listed(to, language))[0]?.id;
  if (!id) throw new AiError("It has no voice yet", 422, to.provider);
  return id;
}

// --- Models ---------------------------------------------------------------

const modelLists = new Map<string, { at: number; models: TVoiceModel[] }>();

/** What it can speak with, the usual one first; none where the voice is it. */
export async function speech(to: TSpeakerConnection): Promise<TVoiceModel[]> {
  const key = `${to.baseUrl} ${to.provider} ${to.apiKey?.slice(-8)}`;
  const known = modelLists.get(key);
  if (known && Date.now() - known.at < LIST_MS) return known.models;
  const service = serviceOf(to.provider);
  const models = service ? await service.speech(to) : await modelsOf(to);
  modelLists.set(key, { at: Date.now(), models });
  return models;
}

export const ears = (provider: TVoiceProvider) => SERVICES[provider].ears;

// --- On the phone ---------------------------------------------------------

export async function open(
  speaking: TSpeaking,
  brief: TBrief,
  on: THandlers
): Promise<TVoice> {
  const voice = await begin(speaking, brief, on);
  const line = steady(voice.hear);
  return {
    hear: line.hear,
    close() {
      line.stop();
      voice.close();
    },
  };
}

async function begin(
  { to, voice, brain, ear, how }: TSpeaking,
  brief: TBrief,
  on: THandlers
): Promise<TVoice> {
  const service = serviceOf(to.provider);
  const model = how.speech[to.provider] ?? null;
  if (!service) return converse(to, { voice, model, how }, brief, on);
  if (!brain)
    throw new AiError("There is no model to answer", 422, to.provider);
  const hears = ear ? serviceOf(ear.to.provider) : undefined;
  return talk(
    ear && hears
      ? { to: ear.to, service: hears, model: ear.model }
      : { to, service, model: service.ears[0].id },
    {
      to,
      service,
      voice: await voiceOf(to, voice, brief.language),
      model,
    },
    brain,
    brief,
    how,
    on
  );
}

/** Whether its voice can be told to chuckle, and does not read that out loud. */
export const hasCues = ({ to, how }: TSpeaking): boolean =>
  serviceOf(to.provider)?.hasCues?.(how.speech[to.provider] ?? null) ?? false;

const SAY_MS = 25_000;

/** One sentence in this voice. */
export async function say(
  to: TSpeakerConnection,
  voice: string,
  { text, language }: { text: string; language: string },
  sound: TSound
): Promise<Int16Array> {
  const pieces: Int16Array[] = [];
  const service = serviceOf(to.provider);
  const model = sound.speech[to.provider] ?? null;
  if (service) {
    const line = {
      voice,
      model,
      text,
      language,
      isSure: true,
      before: "",
      speed: sound.speed,
      tone: sound.tone,
    };
    const signal = AbortSignal.timeout(SAY_MS);
    for await (const pcm of inSamples(service.say(to, line, signal))) {
      pieces.push(pcm);
    }
  } else {
    let close: () => void = () => undefined;
    await new Promise<void>((resolve, reject) => {
      const late = setTimeout(
        () => reject(new AiError("It said nothing", 504, to.provider)),
        SAY_MS
      );
      const done = (error?: Error) => {
        clearTimeout(late);
        if (error) reject(error);
        else resolve();
      };
      converse(
        to,
        {
          voice,
          model,
          how: { speed: sound.speed, pause: "normal", interrupt: "never" },
        },
        {
          instructions:
            "You read out loud what you are given, and nothing else.",
          opening: `Say exactly this: "${text}"`,
          language,
          hears: [language],
          tools: [],
        },
        {
          speak: (pcm) => pieces.push(pcm),
          interrupted: () => 0,
          left: () => 0,
          hold: () => undefined,
          said: () => done(),
          run: async () => "{}",
          lost: (reason) => done(new AiError(reason, 502, to.provider)),
        }
      ).then((opened) => {
        close = opened.close;
      }, done);
    }).finally(() => close());
  }
  const all = joined(pieces);
  if (all.length === 0) {
    throw new AiError("It said nothing", 502, to.provider);
  }
  return all;
}

function joined(pieces: Int16Array[]): Int16Array {
  const all = new Int16Array(
    pieces.reduce((sum, { length }) => sum + length, 0)
  );
  let at = 0;
  for (const piece of pieces) {
    all.set(piece, at);
    at += piece.length;
  }
  return all;
}

// --- Timing it ------------------------------------------------------------

const TRIAL_MS = 30_000;
/** Quieter than this is the end of a recording, not of a word. */
const QUIET = 400;
const FRAME_MS = (CALL_FRAME / CALL_RATE) * 1000;

/**
 * Asks it something as a customer would, out loud and at the pace of a call,
 * and times the answer from the moment the question ends.
 */
export async function trial(
  speaking: TSpeaking,
  brief: Omit<TBrief, "opening" | "greeting">,
  question: string
): Promise<TCallTrial> {
  const { to, how } = speaking;
  const voice = await voiceOf(to, speaking.voice, brief.language);
  const spoken = await say(
    to,
    voice,
    { text: question, language: brief.language },
    // As the customer has it: neither slow nor fast.
    { speech: how.speech, speed: 1, tone: null }
  );
  const last = spoken.findLastIndex((sample) => Math.abs(sample) > QUIET) + 1;
  const { promise, resolve, reject } = Promise.withResolvers<void>();
  const fail = (reason: string) =>
    reject(new AiError(reason, 502, to.provider));
  const late = setTimeout(
    () => fail(heard ? "It said nothing" : "It heard nothing"),
    TRIAL_MS
  );
  let heard = "";
  let answered = "";
  let quietAt = 0;
  let heardAt = 0;
  let firstAt = 0;
  let parts: TTiming | null = null;
  const isDone = () => firstAt > 0 && heard && answered && resolve();
  const line = await open(
    speaking,
    { ...brief, opening: null },
    {
      speak: (pcm) => {
        if (!quietAt || pcm.length === 0) return;
        firstAt ||= performance.now();
        isDone();
      },
      interrupted: () => 0,
      left: () => 0,
      hold: () => undefined,
      said: ({ who, text }) => {
        if (who === "customer") {
          // It took a breath in the middle for the end, and heard the rest after.
          heard = `${heard} ${text}`.trim();
          heardAt = performance.now();
          if (quietAt) return isDone();
          firstAt = 0;
          answered = "";
        } else {
          answered = text;
          isDone();
        }
      },
      run: async () => JSON.stringify({ error: "This is only a trial" }),
      lost: fail,
      timed: (timing) => {
        parts = timing;
      },
    }
  );
  let at = 0;
  const from = performance.now();
  let frames = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const next = () => {
    const frame = new Int16Array(CALL_FRAME);
    frame.set(spoken.subarray(at, Math.min(at + CALL_FRAME, last)));
    at += CALL_FRAME;
    line.hear(frame);
    if (at >= last) quietAt ||= performance.now();
    timer = setTimeout(next, from + ++frames * FRAME_MS - performance.now());
  };
  next();
  try {
    await promise;
  } finally {
    clearTimeout(late);
    clearTimeout(timer);
    line.close();
  }
  const timing = parts as TTiming | null;
  return {
    asked: question,
    heard,
    answered,
    ms: {
      total: Math.round(firstAt - quietAt),
      parts:
        SPEAKER_CAN[to.provider].hears || !timing
          ? null
          : {
              hear: Math.max(0, Math.round(heardAt - quietAt)),
              think: Math.round(timing.think),
              speak: Math.round(timing.speak),
            },
    },
  };
}

// --- Voice messages -------------------------------------------------------

const asForm =
  (model: string) =>
  (to: TAiConnection, recording: TRecording): Promise<string> =>
    writeOut(
      to,
      "/audio/transcriptions",
      {
        headers: { Authorization: `Bearer ${to.apiKey}` },
        body: formOf(recording, { model }),
      },
      (json) => json.text
    );

const byGemini = (
  to: TAiConnection,
  { bytes, mimeType }: TRecording
): Promise<string> =>
  writeOut(
    { ...to, baseUrl: GEMINI },
    "/v1beta/models/gemini-flash-latest:generateContent",
    {
      headers: {
        "x-goog-api-key": to.apiKey ?? "",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              {
                inlineData: {
                  mimeType: mimeType.split(";")[0],
                  data: Buffer.from(bytes).toString("base64"),
                },
              },
              {
                text: "Write down word for word what is said, in the language it is said in. Nothing else: no remarks and no quotes. When nothing is said, answer with an empty text.",
              },
            ],
          },
        ],
      }),
    },
    (json: TJson) => {
      const [first] = listIn(json.candidates);
      const content = isObject(first?.content) ? first.content : {};
      return listIn(content.parts)
        .filter((part) => part.thought !== true)
        .map((part) => asString(part.text) ?? "")
        .join("");
    }
  );

/** Best first: who can write out a recording without being told its language. */
const WRITERS: [
  TProvider,
  (to: TAiConnection, recording: TRecording) => Promise<string>,
][] = [
  ...(["elevenlabs", "deepgram", "inworld"] as const).flatMap((provider) => {
    const { write } = SERVICES[provider];
    return write ? [[provider, write] as [TProvider, typeof write]] : [];
  }),
  ["openai", asForm("gpt-transcribe")],
  ["groq", asForm("whisper-large-v3-turbo")],
  ["mistral", asForm("voxtral-mini-latest")],
  ["google", byGemini],
];

export const WRITING: readonly TProvider[] = WRITERS.map(
  ([provider]) => provider
);

/** What is said in a recording; "" when nothing is. */
export async function write(
  to: TAiConnection,
  recording: TRecording
): Promise<string> {
  const [, how] = WRITERS.find(([provider]) => provider === to.provider) ?? [];
  if (!how) throw new AiError("It cannot hear", 422, to.provider);
  return how(to, recording);
}

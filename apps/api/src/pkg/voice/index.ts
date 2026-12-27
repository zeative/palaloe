import type {
  TProvider,
  TSpeaker,
  TVoiceOption,
  TVoiceProvider,
} from "@palaloe/contracts";
import {
  AiError,
  asString,
  isObject,
  type TAiConnection,
  type TJson,
} from "$pkg/ai";
import { inSamples } from "./pcm";
import { type TBrain, talk } from "./pipeline";
import { converse, GEMINI, voicesOf } from "./realtime";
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
};

const serviceOf = (provider: TProvider): TService | undefined =>
  SERVICES[provider as TVoiceProvider];
/** Has a voice, and leaves the thinking to another. */
export const needsBrain = (provider: TProvider) =>
  serviceOf(provider) !== undefined;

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
    (speaks(one, language) ? 0 : 2) + (one.traits.includes("Yours") ? 0 : 1);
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

// --- On the phone ---------------------------------------------------------

export async function open(
  { to, voice, brain }: TSpeaking,
  brief: TBrief,
  on: THandlers
): Promise<TVoice> {
  const service = serviceOf(to.provider);
  if (!service) return converse(to, voice, brief, on);
  if (!brain)
    throw new AiError("There is no model to answer", 422, to.provider);
  const id = await voiceOf(to, voice, brief.language);
  return talk(to, service, id, brain, brief, on);
}

const SAY_MS = 25_000;

/** One sentence in this voice. */
export async function say(
  to: TSpeakerConnection,
  voice: string,
  { text, language }: { text: string; language: string }
): Promise<Int16Array> {
  const pieces: Int16Array[] = [];
  const service = serviceOf(to.provider);
  if (service) {
    const signal = AbortSignal.timeout(SAY_MS);
    const line = { voice, text, language, before: "" };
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
        voice,
        {
          instructions:
            "You read out loud what you are given, and nothing else.",
          opening: `Say exactly this: "${text}"`,
          language,
          tools: [],
        },
        {
          speak: (pcm) => pieces.push(pcm),
          interrupted: () => 0,
          said: () => done(),
          run: async () => "{}",
          lost: (reason) => done(new AiError(reason, 502, to.provider)),
        }
      ).then((opened) => {
        close = opened.close;
      }, done);
    }).finally(() => close());
  }
  const all = new Int16Array(
    pieces.reduce((sum, { length }) => sum + length, 0)
  );
  let at = 0;
  for (const piece of pieces) {
    all.set(piece, at);
    at += piece.length;
  }
  if (all.length === 0) {
    throw new AiError("It said nothing", 502, to.provider);
  }
  return all;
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

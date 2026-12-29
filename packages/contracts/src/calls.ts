import { z } from "zod";
import {
  isVoiceProvider,
  modelRefSchema,
  SPEAKERS,
  type TSpeaker,
  type TVoiceProvider,
} from "./ai-providers";
import type { TCrmPlatform } from "./crm";

/**
 * Voice calls in the inbox. A call belongs to a chat and stays in it as a
 * message; while it lasts, everyone with the app open sees it.
 */

/** Who picks up on an account. */
export const CALL_MODES = ["OFF", "TEAM", "AI"] as const;
export type TCallMode = (typeof CALL_MODES)[number];

export type TCallOutcome =
  | "answered"
  /** Picked up on the phone the number is on. */
  | "elsewhere"
  | "missed"
  | "declined"
  | "failed";

export type TCallLine = { who: "customer" | "us"; text: string };

/** How it is kept in the chat. */
export type TCallRecord = {
  type: "call";
  direction: "in" | "out";
  /** Null while it goes on. */
  outcome: TCallOutcome | null;
  seconds: number;
  by: "agent" | "ai" | null;
  /** What was said, when the AI was on it. */
  lines?: TCallLine[];
};

/** A call that is going on. */
export type TCall = {
  /** Of its message in the chat. */
  id: string;
  conversationId: string;
  platform: TCrmPlatform;
  channelId: string;
  contact: { id: string; name: string; avatarUrl: string | null };
  direction: "in" | "out";
  state: "ringing" | "connecting" | "active" | "ended";
  outcome: TCallOutcome | null;
  /** Someone on the team, by their id, or the AI. */
  by: { userId: string } | "ai" | null;
  answeredAt: string | null;
  lines: TCallLine[];
};

export const startCallSchema = z.strictObject({
  by: z.enum(["me", "ai"]),
  /** What the AI calls about, in the words of whoever asks it to. */
  about: z.string().trim().max(1000).optional(),
});
export type TStartCallRequest = z.input<typeof startCallSchema>;

/** What is left to do before this chat can be called. */
export type TCallReadiness = {
  canCall: boolean;
  canAi: boolean;
  /** Why not, in words; null when nothing is in the way. */
  reason: string | null;
  /** Meta: the customer has to allow it first, and can be asked. */
  asks: boolean;
};

/** Audio, both ways: 16 kHz, one channel, 16 bits, 60 ms at a time. */
export const CALL_RATE = 16_000;
export const CALL_FRAME = 960;

export function callText(call: TCallRecord): string {
  const { direction, outcome, seconds } = call;
  if (outcome === "missed" && direction === "in") return "Missed call";
  if (outcome === "missed") return "No answer";
  if (outcome === "declined") return "Declined call";
  if (outcome === "failed") return "Call failed";
  if (outcome === "elsewhere") return "Call answered on the phone";
  return seconds > 0 ? `Call, ${callLength(seconds)}` : "Call";
}

export const callLength = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

// --- How the AI is on the phone -----------------------------------------------------

/** Languages it can be told to speak; it finds out the others by itself. */
export const CALL_LANGUAGES = [
  "ar",
  "de",
  "en",
  "es",
  "fil",
  "fr",
  "hi",
  "id",
  "it",
  "ja",
  "ko",
  "ms",
  "nl",
  "pl",
  "pt",
  "ru",
  "th",
  "tr",
  "uk",
  "vi",
  "zh",
] as const;
export const CALL_LANGUAGE_AUTO = "auto";

/** How long it is quiet before it answers. */
export const CALL_PAUSES = ["short", "normal", "long"] as const;
export type TCallPause = (typeof CALL_PAUSES)[number];
/** What it takes to stop it while it speaks. */
export const CALL_INTERRUPTS = ["easily", "normal", "never"] as const;
export type TCallInterrupt = (typeof CALL_INTERRUPTS)[number];
/** How long a model thinks before its first word. */
export const CALL_THINKING = ["off", "little", "normal"] as const;
export type TCallThinking = (typeof CALL_THINKING)[number];

/** Who hears and with which of its models: "deepgram:flux-general-multi-v1.5". */
export const earRef = (provider: TVoiceProvider, model: string) =>
  `${provider}:${model}`;
export function parseEarRef(
  ref: string
): { provider: TVoiceProvider; model: string } | null {
  const at = ref.indexOf(":");
  const provider = ref.slice(0, at);
  const model = ref.slice(at + 1).trim();
  return at > 0 && model && isVoiceProvider(provider)
    ? { provider, model }
    : null;
}

/** What of a voice can be changed, by who makes it. */
export const SPEAKER_CAN: Record<
  TSpeaker,
  {
    /** Hears and thinks by itself, so nobody else does that for it. */
    hears?: true;
    /** Its voices are its models. */
    isModel?: true;
    speed?: true;
    tone: readonly (keyof TCallTone)[];
  }
> = {
  elevenlabs: { speed: true, tone: ["stability", "similarity", "style"] },
  cartesia: { speed: true, tone: [] },
  deepgram: { isModel: true, tone: [] },
  inworld: { speed: true, tone: ["stability"] },
  openai: { hears: true, speed: true, tone: [] },
  google: { hears: true, tone: [] },
};
/** ElevenLabs' models that act out what they say, and stay on the line for a call. */
export const actsOut = (model: string) =>
  /^eleven_v(?:[4-9]|3_conv)/.test(model);
/** The same for one of its models; null for the one it takes by itself. */
export function modelCan(speaker: TSpeaker, model: string | null) {
  const can = SPEAKER_CAN[speaker];
  if (speaker !== "elevenlabs" || !actsOut(model ?? "eleven_v4_turbo")) {
    return can;
  }
  // Its pace and its style come with the words.
  const tone: readonly (keyof TCallTone)[] = model?.startsWith("eleven_v3")
    ? ["stability"]
    : ["stability", "similarity"];
  return { ...can, speed: undefined, tone };
}
/** They say when someone seems done, before it is sure. */
export const HEARS_EARLY: readonly TVoiceProvider[] = [
  "elevenlabs",
  "cartesia",
  "deepgram",
];

export type TCallTone = {
  /** Calm and always the same, or full of feeling. */
  stability: number;
  /** How close it stays to the recording it was made from. */
  similarity: number;
  /** How much of the way that one speaks. */
  style: number;
};
export const PLAIN_TONE: TCallTone = {
  stability: 0.5,
  similarity: 0.75,
  style: 0,
};
export const CALL_SPEED = { min: 0.7, max: 1.2 } as const;

const share = z.number().min(0).max(1);
export const callSettingsSchema = z.strictObject({
  /** Told to the ear and the voice; "auto" goes by the agent and their number. */
  language: z.enum([CALL_LANGUAGE_AUTO, ...CALL_LANGUAGES]),
  /** Its first words when someone calls; "" leaves them to the model. */
  greeting: z.string().trim().max(300),
  /** What answers; null for the one that answers in the chats. */
  model: modelRefSchema.nullable(),
  thinking: z.enum(CALL_THINKING),
  /** Who hears; null for whoever speaks. */
  ear: z
    .string()
    .trim()
    .max(200)
    .refine((value) => parseEarRef(value) !== null, {
      message: "Choose who hears",
    })
    .nullable(),
  pause: z.enum(CALL_PAUSES),
  /**
   * "normal": some words that mean something. An "iya", a cough and its own voice
   * from a speaker never do.
   */
  interrupt: z.enum(CALL_INTERRUPTS),
  /** Begins to think when they seem done. An answer in vain costs its tokens. */
  isEarly: z.boolean(),
  /** Which of its models each one speaks with; left out for the quickest good one. */
  speech: z.partialRecord(z.enum(SPEAKERS), z.string().trim().min(1).max(200)),
  speed: z.number().min(CALL_SPEED.min).max(CALL_SPEED.max),
  /** Null for how the voice was made. */
  tone: z
    .strictObject({ stability: share, similarity: share, style: share })
    .nullable(),
});
export type TCallSettings = z.output<typeof callSettingsSchema>;
export const changeCallSettingsSchema = callSettingsSchema.partial();
export type TChangeCallSettingsRequest = z.input<
  typeof changeCallSettingsSchema
>;

/** Quick to answer above all: on the phone, silence is an answer too. */
export const DEFAULT_CALL_SETTINGS: TCallSettings = {
  language: CALL_LANGUAGE_AUTO,
  greeting: "",
  model: null,
  thinking: "off",
  ear: null,
  pause: "normal",
  interrupt: "normal",
  isEarly: true,
  speech: {},
  speed: 1,
  tone: null,
};

export type TVoiceModel = {
  id: string;
  name: string;
  /** Its provider makes it for talking live. */
  isQuick?: true;
};
/** The models to speak and to hear with, of everyone who is connected. */
export type TVoiceModels = {
  speech: {
    speaker: TSpeaker;
    models: TVoiceModel[];
    /** The one it takes by itself. */
    usual: string | null;
    problem: string | null;
  }[];
  ears: { provider: TVoiceProvider; models: TVoiceModel[]; usual: string }[];
};

/** One question asked out loud, and how long each part of the answer took. */
export type TCallTrial = {
  asked: string;
  /** What the ear made of it. */
  heard: string;
  answered: string;
  ms: {
    /** From the end of the question to the first sound of the answer. */
    total: number;
    /** Null for a model that does all of it by itself. */
    parts: { hear: number; think: number; speak: number } | null;
  };
};

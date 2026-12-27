import { z } from "zod";
import type { TCallSettings } from "./calls";

/**
 * Who runs the AI's models. The owner connects a provider with a key of their
 * own, in the app; the models are the ones that key can use, asked from the
 * provider itself, so no list in the code grows old.
 */

export const AI_PROVIDERS = [
  "openai",
  "anthropic",
  "google",
  "openrouter",
  "qwen",
  "deepseek",
  "mistral",
  "groq",
  "xai",
  "custom",
] as const;
export type TAiProvider = (typeof AI_PROVIDERS)[number];

/**
 * Who hears and speaks for the AI: on the phone, and voice messages. They write
 * no answers; whatever answers in the chat answers through them.
 */
export const VOICE_PROVIDERS = [
  "elevenlabs",
  "cartesia",
  "deepgram",
  "inworld",
] as const;
export type TVoiceProvider = (typeof VOICE_PROVIDERS)[number];
/** Anyone a key can be of. */
export type TProvider = TAiProvider | TVoiceProvider;

export const AI_PROVIDER_INFO: Record<
  TProvider,
  {
    name: string;
    /** Where a key is made. */
    keyUrl: string | null;
    /** Its models refuse a temperature, so "Creativity" does nothing. */
    noTemperature?: true;
  }
> = {
  openai: { name: "OpenAI", keyUrl: "https://platform.openai.com/api-keys" },
  anthropic: {
    name: "Claude",
    keyUrl: "https://platform.claude.com/settings/keys",
    noTemperature: true,
  },
  google: { name: "Gemini", keyUrl: "https://aistudio.google.com/apikey" },
  openrouter: {
    name: "OpenRouter",
    keyUrl: "https://openrouter.ai/settings/keys",
  },
  qwen: {
    name: "Qwen",
    keyUrl:
      "https://modelstudio.console.alibabacloud.com/?tab=globalset#/efm/api_key",
  },
  deepseek: {
    name: "DeepSeek",
    keyUrl: "https://platform.deepseek.com/api_keys",
  },
  mistral: { name: "Mistral", keyUrl: "https://console.mistral.ai/api-keys" },
  groq: { name: "Groq", keyUrl: "https://console.groq.com/keys" },
  xai: { name: "Grok", keyUrl: "https://console.x.ai" },
  // Ollama, LM Studio, vLLM, a gateway: whatever speaks OpenAI's API.
  custom: { name: "Own server", keyUrl: null },
  elevenlabs: {
    name: "ElevenLabs",
    keyUrl: "https://elevenlabs.io/app/developers/api-keys",
  },
  cartesia: { name: "Cartesia", keyUrl: "https://play.cartesia.ai/keys" },
  deepgram: { name: "Deepgram", keyUrl: "https://console.deepgram.com" },
  inworld: { name: "Inworld", keyUrl: "https://platform.inworld.ai" },
};

export const isAiProvider = (value: string): value is TAiProvider =>
  (AI_PROVIDERS as readonly string[]).includes(value);
export const isVoiceProvider = (value: string): value is TVoiceProvider =>
  (VOICE_PROVIDERS as readonly string[]).includes(value);
export const isProvider = (value: string): value is TProvider =>
  isAiProvider(value) || isVoiceProvider(value);

/**
 * A model and who runs it, as one string: "anthropic:claude-…". The part
 * after the first colon is the provider's own id, colons and slashes included.
 */
export function modelRef(provider: TAiProvider, model: string): string {
  return `${provider}:${model}`;
}

export function parseModelRef(
  ref: string
): { provider: TAiProvider; model: string } | null {
  const at = ref.indexOf(":");
  const provider = ref.slice(0, at);
  const model = ref.slice(at + 1).trim();
  return at > 0 && model && isAiProvider(provider) ? { provider, model } : null;
}

export const modelRefSchema = z
  .string()
  .trim()
  .max(200)
  .refine((value) => parseModelRef(value) !== null, {
    message: "Choose a model",
  });

/** Leaves the key out to check the stored one again. */
export const connectAiProviderSchema = z.strictObject({
  key: z.string().trim().min(1).max(500).optional(),
  /** For "custom" alone, e.g. http://localhost:11434/v1 */
  baseUrl: z
    .url({ protocol: /^https?$/, error: "Start with http:// or https://" })
    .max(300)
    .optional(),
});
export type TConnectAiProviderRequest = z.input<typeof connectAiProviderSchema>;

/**
 * What the knowledge base is searched with, besides its words: one model
 * ("openrouter:qwen/qwen3-embedding-8b"), the best of what is connected
 * ("auto"), or nothing but the words ("words").
 */
export const EMBEDDINGS_AUTO = "auto";
export const EMBEDDINGS_OFF = "words";
export const chooseEmbeddingsSchema = z.strictObject({
  model: z.union([
    z.literal(EMBEDDINGS_AUTO),
    z.literal(EMBEDDINGS_OFF),
    modelRefSchema,
  ]),
});
export type TChooseEmbeddingsRequest = z.input<typeof chooseEmbeddingsSchema>;

/**
 * Who can hold a phone call: the four above, and two whose models hear and
 * speak by themselves.
 */
export const SPEAKERS = [...VOICE_PROVIDERS, "openai", "google"] as const;
export type TSpeaker = (typeof SPEAKERS)[number];
export const isSpeaker = (value: string): value is TSpeaker =>
  (SPEAKERS as readonly string[]).includes(value);

/** A voice and whose it is: "elevenlabs:JBFqnCBsd6RMkjVDRZzb". */
export const voiceRef = (speaker: TSpeaker, voice: string) =>
  `${speaker}:${voice}`;
export function parseVoiceRef(
  ref: string
): { speaker: TSpeaker; voice: string } | null {
  const at = ref.indexOf(":");
  const speaker = ref.slice(0, at);
  const voice = ref.slice(at + 1).trim();
  return at > 0 && voice && isSpeaker(speaker) ? { speaker, voice } : null;
}
const voiceRefSchema = z
  .string()
  .trim()
  .max(200)
  .refine((value) => parseVoiceRef(value) !== null, {
    message: "Choose a voice",
  });

/** The first one that can speak, in a voice of its own choice. */
export const VOICE_AUTO = "auto";
export const chooseVoiceSchema = z.strictObject({
  voice: z.union([z.literal(VOICE_AUTO), voiceRefSchema]),
});
export type TChooseVoiceRequest = z.input<typeof chooseVoiceSchema>;
/** Says one sentence in it, as a sound file. */
export const tryVoiceSchema = z.strictObject({ voice: voiceRefSchema });
export type TTryVoiceRequest = z.input<typeof tryVoiceSchema>;

export type TVoiceOption = {
  id: string;
  name: string;
  /** "Female, Indonesian", as far as its provider says. */
  about: string | null;
};
/** The voices of one provider, or why they could not be asked for. */
export type TVoiceList = {
  speaker: TSpeaker;
  voices: TVoiceOption[];
  problem: string | null;
};

export const testAiModelSchema = z.strictObject({ model: modelRefSchema });
export type TTestAiModelRequest = z.input<typeof testAiModelSchema>;
export type TAiModelTest = { reply: string; ms: number };

export type TAiModel = { id: string; name: string };

/** A provider that is connected. The key itself never leaves the API. */
export type TAiProviderConnection<T extends TProvider = TAiProvider> = {
  id: T;
  /** "server": the key is in the API's environment, and changes there. */
  source: "app" | "server";
  /** The key's last characters, to tell two apart. */
  keyHint: string | null;
  baseUrl: string | null;
  /** Empty when the provider does not list any: the name is then typed. */
  models: TAiModel[];
  /** The ones that turn text into numbers to search by; empty when it has none. */
  embeddings: TAiModel[];
  /** What is wrong with it now, e.g. a key that was revoked. */
  problem: string | null;
};

export type TAiProviders = {
  connections: TAiProviderConnection[];
  /** The model everything runs on unless an agent has its own; "" is none. */
  defaultModel: string;
  /** The default model can be used right now. */
  ready: boolean;
  /** What was chosen to search the knowledge base with, and what that is now. */
  search: {
    choice: string;
    /** "provider:model", or null while it is searched by words alone. */
    model: string | null;
  };
  /** What the AI sounds like, and who hears for it. */
  voice: {
    connections: TAiProviderConnection<TVoiceProvider>[];
    /** VOICE_AUTO, or a voice. */
    choice: string;
    /** Who speaks on a call now; null while nobody can. */
    now: {
      speaker: TSpeaker;
      voice: string | null;
      name: string | null;
    } | null;
    /** Voice messages can be written out. */
    canRead: boolean;
    calls: TCallSettings;
  };
};

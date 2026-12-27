import { z } from "zod";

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

export const AI_PROVIDER_INFO: Record<
  TAiProvider,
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
};

export const isAiProvider = (value: string): value is TAiProvider =>
  (AI_PROVIDERS as readonly string[]).includes(value);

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

export const testAiModelSchema = z.strictObject({ model: modelRefSchema });
export type TTestAiModelRequest = z.input<typeof testAiModelSchema>;
export type TAiModelTest = { reply: string; ms: number };

export type TAiModel = { id: string; name: string };

/** A provider that is connected. The key itself never leaves the API. */
export type TAiProviderConnection = {
  id: TAiProvider;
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
};

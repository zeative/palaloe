import {
  AI_PROVIDER_INFO,
  type TAiProvider,
  type TProvider,
} from "@palaloe/contracts";
import * as Claude from "./anthropic";
import { floorOf, shorten, wordingOf } from "./embedders";
import * as Compatible from "./openai-compatible";
import {
  AiError,
  type TAiConnection,
  type TChatInput,
  type TChatMessage,
  type TChatResult,
  type TModels,
} from "./types";

/**
 * The models behind the AI, whoever runs them: write an answer, embed a text,
 * list what a key can use. Which provider and whose key is decided by
 * `$modules/crm/ai-providers.service`; nothing here stores either.
 */

export { bestOf } from "./embedders";
export * from "./types";

export const BASE_URLS: Record<Exclude<TProvider, "custom">, string> = {
  openai: "https://api.openai.com/v1",
  anthropic: "https://api.anthropic.com",
  google: "https://generativelanguage.googleapis.com/v1beta/openai",
  openrouter: "https://openrouter.ai/api/v1",
  // Alibaba Cloud Model Studio, outside China.
  qwen: "https://dashscope-intl.aliyuncs.com/compatible-mode/v1",
  deepseek: "https://api.deepseek.com",
  mistral: "https://api.mistral.ai/v1",
  groq: "https://api.groq.com/openai/v1",
  xai: "https://api.x.ai/v1",
  elevenlabs: "https://api.elevenlabs.io",
  cartesia: "https://api.cartesia.ai",
  deepgram: "https://api.deepgram.com",
  inworld: "https://api.inworld.ai",
};

const engine = (to: TAiConnection) =>
  to.provider === "anthropic" ? Claude : Compatible;

export const chat = (
  to: TAiConnection,
  input: TChatInput
): Promise<TChatResult> => engine(to).chat(to, input);

/**
 * For after its past was changed: Claude refuses thoughts that came of another one.
 * The same list where there is nothing to forget.
 */
export const withoutThoughts = (
  to: TAiConnection,
  messages: TChatMessage[]
): TChatMessage[] =>
  to.provider === "anthropic" ? Claude.withoutThoughts(messages) : messages;

export const listModels = (to: TAiConnection): Promise<TModels> =>
  engine(to).listModels(to);

// --- Embeddings -----------------------------------------------------------

/**
 * The providers that embed: with what, unless someone chose, and how many
 * texts they take at once. `ask` is for models that shorten a vector
 * themselves when told how long it should be.
 */
const EMBEDDERS: Partial<
  Record<
    TProvider,
    { model?: string; batch: number; ask?: (model: string) => number | null }
  >
> = {
  openai: {
    model: "text-embedding-3-small",
    batch: 96,
    ask: (model) =>
      model === "text-embedding-3-small"
        ? 512
        : model.startsWith("text-embedding-3")
          ? 1024
          : null,
  },
  google: { model: "gemini-embedding-001", batch: 50 },
  mistral: { model: "mistral-embed", batch: 24 },
  qwen: { model: "text-embedding-v4", batch: 10 },
  openrouter: { model: "qwen/qwen3-embedding-8b", batch: 32 },
  // Whatever it has: there is no name to guess.
  custom: { batch: 16 },
};

/** Best first: whose are used while nobody has chosen. */
export const EMBEDDING_PROVIDERS = Object.keys(EMBEDDERS) as TAiProvider[];

export type TEmbedder = { to: TAiConnection; model: string };

/** Vectors of two of these do not compare. */
export const embedderKey = ({ to, model }: TEmbedder) =>
  `${to.provider}:${model}`;

export function embedderOf(
  to: TAiConnection,
  model = EMBEDDERS[to.provider]?.model
): TEmbedder | null {
  return model && EMBEDDERS[to.provider] ? { to, model } : null;
}

async function vectorsOf(
  { to, model }: TEmbedder,
  texts: string[]
): Promise<number[][]> {
  const how = EMBEDDERS[to.provider];
  if (!how) throw new AiError("It has no embeddings", 422, to.provider);
  const vectors: number[][] = [];
  for (let start = 0; start < texts.length; start += how.batch) {
    const batch = await Compatible.embed(to, {
      model,
      texts: texts.slice(start, start + how.batch),
      dimensions: how.ask?.(model) ?? undefined,
    });
    vectors.push(...batch.map((vector) => shorten(model, vector)));
  }
  return vectors;
}

/** Embeds each passage, in order. */
export const embed = (embedder: TEmbedder, passages: string[]) =>
  vectorsOf(embedder, passages.map(wordingOf(embedder.model).passage));

/** Embeds a question: some models want to know that it is one. */
export async function embedQuestion(
  embedder: TEmbedder,
  question: string
): Promise<number[]> {
  const asked = wordingOf(embedder.model).question(question);
  const [vector] = await vectorsOf(embedder, [asked]);
  return vector ?? [];
}

const floors = new Map<string, number>();
/** Where this model's scores start (`floorOf`); asked once. */
export async function embeddingFloor(embedder: TEmbedder): Promise<number> {
  const key = `${embedder.to.baseUrl} ${embedderKey(embedder)}`;
  const known = floors.get(key);
  if (known !== undefined) return known;
  const floor = await floorOf(
    (texts) => vectorsOf(embedder, texts),
    wordingOf(embedder.model)
  );
  floors.set(key, floor);
  return floor;
}

// --- What went wrong ------------------------------------------------------

const KEY_LIKE = /\b(sk|gsk|xai|AIza|key)[-_A-Za-z0-9*.]{8,}/g;

/**
 * A failure in words safe to store and show. Providers quote part of the key
 * when they refuse it, so those words are replaced, and anything that still
 * looks like a key is taken out of the rest.
 */
export function describeError(error: unknown): string {
  if (error instanceof AiError) {
    const { name } = AI_PROVIDER_INFO[error.provider];
    if (error.keyRefused) return `${name} refused the API key`;
    if (error.status === 402 || error.code === "insufficient_quota") {
      return `The ${name} account is out of credit`;
    }
    if (error.status === 429) return `${name} is busy; try again shortly`;
    if (error.status === 404) return `${name} does not know this model`;
    return `${name}: ${error.message.replace(KEY_LIKE, "…")}`.slice(0, 300);
  }
  if (error instanceof Error && error.name === "TimeoutError") {
    return "The AI did not answer in time";
  }
  if (
    error instanceof TypeError ||
    (error as Error)?.name === "ConnectionRefused"
  ) {
    return "The AI's server cannot be reached";
  }
  if (error instanceof Error) {
    return /unable to connect|fetch failed|redirect/i.test(error.message)
      ? "The AI's server cannot be reached"
      : error.message.replace(KEY_LIKE, "…").slice(0, 300);
  }
  return "Unknown error";
}

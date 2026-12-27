import {
  AI_PROVIDER_INFO,
  type TAiModel,
  type TAiProvider,
} from "@palaloe/contracts";
import * as Claude from "./anthropic";
import * as Compatible from "./openai-compatible";
import {
  AiError,
  type TAiConnection,
  type TChatInput,
  type TChatResult,
} from "./types";

/**
 * The models behind the AI, whoever runs them: write an answer, embed a text,
 * list what a key can use. Which provider and whose key is decided by
 * `$modules/crm/ai-providers.service`; nothing here stores either.
 */

export * from "./types";

export const BASE_URLS: Record<Exclude<TAiProvider, "custom">, string> = {
  openai: "https://api.openai.com/v1",
  anthropic: "https://api.anthropic.com",
  google: "https://generativelanguage.googleapis.com/v1beta/openai",
  openrouter: "https://openrouter.ai/api/v1",
  deepseek: "https://api.deepseek.com",
  mistral: "https://api.mistral.ai/v1",
  groq: "https://api.groq.com/openai/v1",
  xai: "https://api.x.ai/v1",
};

const engine = (to: TAiConnection) =>
  to.provider === "anthropic" ? Claude : Compatible;

export const chat = (
  to: TAiConnection,
  input: TChatInput
): Promise<TChatResult> => engine(to).chat(to, input);

export const listModels = (to: TAiConnection): Promise<TAiModel[]> =>
  engine(to).listModels(to);

// --- Embeddings -----------------------------------------------------------

/**
 * How each provider embeds, for those that do. A vector is kept at `keep`
 * numbers: these models put what matters first, and a third of the storage
 * and scoring costs a shop's knowledge base next to nothing.
 */
const EMBEDDERS: Partial<
  Record<
    TAiProvider,
    { model: string; keep: number; asks?: true; batch: number }
  >
> = {
  openai: {
    model: "text-embedding-3-small",
    keep: 512,
    asks: true,
    batch: 96,
  },
  google: { model: "gemini-embedding-001", keep: 768, batch: 50 },
  mistral: { model: "mistral-embed", keep: 1024, batch: 24 },
};

/** Best first: which connected provider the knowledge base is embedded with. */
export const EMBEDDING_PROVIDERS = Object.keys(EMBEDDERS) as TAiProvider[];

export type TEmbedder = { to: TAiConnection; model: string };

/** Vectors of two of these do not compare. */
export const embedderKey = ({ to, model }: TEmbedder) =>
  to.provider === "openai" ? model : `${to.provider}:${model}`;

export function embedderOf(
  to: TAiConnection,
  model = EMBEDDERS[to.provider]?.model
): TEmbedder | null {
  return model && EMBEDDERS[to.provider] ? { to, model } : null;
}

/** Embeds each text, in order. */
export async function embed(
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
      dimensions: how.asks ? how.keep : undefined,
    });
    vectors.push(...batch.map((vector) => vector.slice(0, how.keep)));
  }
  return vectors;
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

import { env, isAiConfigured } from "$pkg/config";

/**
 * OpenAI for the AI, over plain fetch (no SDK):
 *
 * - `POST /v1/chat/completions` with function tools: the auto-reply
 * - `POST /v1/embeddings`: the knowledge base
 *
 * Optional like every $pkg integration: without OPENAI_API_KEY a call throws
 * a named error instead of reaching OpenAI. The key never leaves this file.
 */

const CHAT_TIMEOUT_MS = 60_000;
const EMBED_TIMEOUT_MS = 30_000;
/** Inputs per embeddings request; the API takes up to 2048. */
const EMBED_BATCH = 96;

/**
 * Vectors are shortened to this many dimensions (text-embedding-3 models
 * support it): a third of the storage and of the scoring work for a small
 * loss in recall, which a shop's knowledge base does not notice.
 */
export const EMBEDDING_DIMENSIONS = 512;

export class OpenAiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
    readonly param?: string
  ) {
    super(message);
    this.name = "OpenAiError";
  }
}

export { isAiConfigured };

export type TToolCall = {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
};

export type TChatMessage =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string | null; tool_calls?: TToolCall[] }
  | { role: "tool"; tool_call_id: string; content: string };

export type TTool = {
  type: "function";
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
};

export type TChatResult = {
  content: string | null;
  toolCalls: TToolCall[];
  finishReason: string | null;
  usage: { promptTokens: number; completionTokens: number };
};

type TJson = Record<string, unknown>;

const isObject = (value: unknown): value is TJson =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const asString = (value: unknown): string | undefined =>
  typeof value === "string" && value !== "" ? value : undefined;

async function request(
  path: string,
  body: TJson,
  timeoutMs: number
): Promise<TJson> {
  if (!isAiConfigured()) {
    throw new Error("OpenAI is not configured — set OPENAI_API_KEY");
  }
  const res = await fetch(`${env.OPENAI_BASE_URL.replace(/\/+$/, "")}${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.OPENAI_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const json: unknown = await res.json().catch(() => ({}));
  if (!res.ok) {
    const error = isObject(json) && isObject(json.error) ? json.error : {};
    throw new OpenAiError(
      asString(error.message) ?? `OpenAI answered HTTP ${res.status}`,
      res.status,
      asString(error.code),
      asString(error.param)
    );
  }
  return isObject(json) ? json : {};
}

function toolCallsOf(message: TJson): TToolCall[] {
  if (!Array.isArray(message.tool_calls)) return [];
  return message.tool_calls.flatMap((call: unknown) => {
    if (!isObject(call) || call.type !== "function") return [];
    const fn = isObject(call.function) ? call.function : {};
    const id = asString(call.id);
    const name = asString(fn.name);
    if (!id || !name) return [];
    return [
      {
        id,
        type: "function" as const,
        function: {
          name,
          arguments: typeof fn.arguments === "string" ? fn.arguments : "{}",
        },
      },
    ];
  });
}

/**
 * One chat completion. Some models refuse a custom temperature; the request
 * is then sent once more without it rather than failing the reply.
 */
/** A JSON schema the final answer must follow (OpenAI structured outputs). */
export type TResponseSchema = { name: string; schema: TJson };

export async function chat(input: {
  model: string;
  messages: TChatMessage[];
  tools?: TTool[];
  temperature?: number;
  maxTokens: number;
  /** The answer's shape; tool calls are unaffected. */
  responseSchema?: TResponseSchema;
}): Promise<TChatResult> {
  const body: TJson = {
    model: input.model,
    messages: input.messages,
    max_completion_tokens: input.maxTokens,
    ...(input.tools?.length ? { tools: input.tools, tool_choice: "auto" } : {}),
    ...(input.responseSchema
      ? {
          response_format: {
            type: "json_schema",
            json_schema: { ...input.responseSchema, strict: true },
          },
        }
      : {}),
    ...(input.temperature === undefined
      ? {}
      : { temperature: input.temperature }),
  };

  let json: TJson;
  try {
    json = await request("/chat/completions", body, CHAT_TIMEOUT_MS);
  } catch (error) {
    const temperatureRefused =
      error instanceof OpenAiError &&
      error.status === 400 &&
      error.param === "temperature";
    if (!temperatureRefused) throw error;
    const { temperature: _dropped, ...rest } = body;
    json = await request("/chat/completions", rest, CHAT_TIMEOUT_MS);
  }

  const choice =
    Array.isArray(json.choices) && isObject(json.choices[0])
      ? json.choices[0]
      : {};
  const message = isObject(choice.message) ? choice.message : {};
  const usage = isObject(json.usage) ? json.usage : {};
  return {
    content: typeof message.content === "string" ? message.content : null,
    toolCalls: toolCallsOf(message),
    finishReason: asString(choice.finish_reason) ?? null,
    usage: {
      promptTokens: Number(usage.prompt_tokens) || 0,
      completionTokens: Number(usage.completion_tokens) || 0,
    },
  };
}

/** Embeds each input, in order, at EMBEDDING_DIMENSIONS. */
export async function embed(inputs: string[]): Promise<number[][]> {
  const vectors: number[][] = [];
  for (let start = 0; start < inputs.length; start += EMBED_BATCH) {
    const batch = inputs.slice(start, start + EMBED_BATCH);
    const json = await request(
      "/embeddings",
      {
        model: env.OPENAI_EMBEDDING_MODEL,
        input: batch,
        dimensions: EMBEDDING_DIMENSIONS,
        encoding_format: "float",
      },
      EMBED_TIMEOUT_MS
    );
    const data = Array.isArray(json.data) ? json.data.filter(isObject) : [];
    const ordered = [...data].sort((a, b) => Number(a.index) - Number(b.index));
    if (ordered.length !== batch.length) {
      throw new OpenAiError(
        `OpenAI returned ${ordered.length} embeddings for ${batch.length} inputs`,
        502
      );
    }
    for (const item of ordered) {
      const vector = Array.isArray(item.embedding)
        ? item.embedding.map(Number)
        : [];
      if (vector.length === 0 || vector.some((n) => !Number.isFinite(n))) {
        throw new OpenAiError("OpenAI returned an empty embedding", 502);
      }
      vectors.push(vector);
    }
  }
  return vectors;
}

export function embeddingModel(): string {
  return env.OPENAI_EMBEDDING_MODEL;
}

/**
 * A failure in words safe to store and show in Palaloe. OpenAI's own 401
 * message quotes part of the key, so that one is replaced, never passed on.
 */
export function describeError(error: unknown): string {
  if (error instanceof OpenAiError) {
    if (error.status === 401) return "OpenAI rejected OPENAI_API_KEY";
    if (error.status === 429) {
      return error.code === "insufficient_quota"
        ? "The OpenAI account is out of credit"
        : "OpenAI is rate limiting requests; try again shortly";
    }
    return `OpenAI: ${error.message}`.slice(0, 300);
  }
  if (error instanceof Error && error.name === "TimeoutError") {
    return "OpenAI did not answer in time";
  }
  if (error instanceof Error) return error.message.slice(0, 300);
  return "Unknown error";
}

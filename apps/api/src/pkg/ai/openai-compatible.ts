import type { TAiModel, TProvider } from "@palaloe/contracts";
import {
  AiError,
  asString,
  CHAT_TIMEOUT_MS,
  isObject,
  LIST_TIMEOUT_MS,
  type TAiConnection,
  type TChatInput,
  type TChatMessage,
  type TChatResult,
  type TJson,
  type TModels,
  type TToolCall,
} from "./types";

/**
 * Every provider that speaks OpenAI's chat completions, over plain fetch.
 * They agree on the shape and differ in the details: what the token limit is
 * called, whether a temperature is allowed, whether an answer can be held to a
 * schema, and that last one per model too. What is known goes in `start`; the
 * rest is learned from the refusal and remembered.
 */

const EMBED_TIMEOUT_MS = 30_000;

type TInit = { body?: TJson; timeoutMs: number; signal?: AbortSignal };

async function ask(
  to: TAiConnection,
  path: string,
  init: TInit
): Promise<Response> {
  const late = AbortSignal.timeout(init.timeoutMs);
  const res = await fetch(`${to.baseUrl.replace(/\/+$/, "")}${path}`, {
    method: init.body ? "POST" : "GET",
    headers: {
      ...(to.apiKey ? { Authorization: `Bearer ${to.apiKey}` } : {}),
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      // OpenRouter lists apps by their address unless told not to.
      ...(to.provider === "openrouter"
        ? { "X-OpenRouter-Title": "Palaloe" }
        : {}),
    },
    body: init.body ? JSON.stringify(init.body) : undefined,
    signal: init.signal ? AbortSignal.any([init.signal, late]) : late,
    // A key goes to the address it was given for and nowhere else.
    redirect: "error",
  });
  if (res.ok) return res;
  throw refusal(to.provider, res.status, await res.json().catch(() => null));
}

async function request(
  to: TAiConnection,
  path: string,
  init: TInit
): Promise<TJson> {
  const res = await ask(to, path, init);
  const json: unknown = await res.json().catch(() => null);
  if (!isObject(json)) {
    throw new AiError("It did not answer with JSON", 502, to.provider);
  }
  return json;
}

/** `{error:{message}}` mostly; Grok sends a string, Mistral a `detail`. */
function refusal(provider: TProvider, status: number, json: unknown) {
  const body = isObject(json)
    ? json
    : Array.isArray(json) && isObject(json[0])
      ? json[0]
      : {};
  const error = isObject(body.error) ? body.error : {};
  const said =
    asString(error.message) ??
    asString(body.error) ??
    asString(body.message) ??
    asString(body.detail) ??
    (body.detail ? JSON.stringify(body.detail) : undefined);
  return new AiError(
    said ?? `It answered HTTP ${status}`,
    status,
    provider,
    asString(error.code) ?? asString(body.code)
  );
}

// --- Chat -----------------------------------------------------------------

type TManners = {
  tokens: "max_tokens" | "max_completion_tokens";
  /** How the answer is held to its shape: strictly, as any JSON, or by asking. */
  format: "schema" | "object" | "asked";
  temperature: boolean;
  /** The least it can be told to think; null once it knows no such thing. */
  effort: TEffort | null;
};
/** From not at all; each model knows some of these words. */
const EFFORTS = ["none", "minimal", "low"] as const;
type TEffort = (typeof EFFORTS)[number];

const start = (
  provider: TProvider,
  thinking: TChatInput["thinking"]
): TManners => ({
  tokens: ["openai", "groq", "xai"].includes(provider)
    ? "max_completion_tokens"
    : "max_tokens",
  // DeepSeek takes json_object only; Mistral names the schema differently;
  // Groq cannot hold an answer to a schema and offer tools at once.
  format: ["deepseek", "mistral"].includes(provider)
    ? "object"
    : provider === "groq"
      ? "asked"
      : "schema",
  temperature: true,
  effort: !thinking ? null : thinking === "off" ? "none" : "low",
});

const learned = new Map<string, TManners>();
const MAX_TRIES = 8;

/** What to change after a refusal, or null when nothing here would help. */
function adjust(manners: TManners, error: AiError): TManners | null {
  if (error.status !== 400 && error.status !== 422) return null;
  if (error.keyRefused) return null;
  const said = error.message.toLowerCase();
  // Before the others: "reasoning_effort … response_format" is about the first.
  if (manners.effort && /reasoning|effort|thinking/.test(said)) {
    const next = EFFORTS[EFFORTS.indexOf(manners.effort) + 1];
    const isUnknown =
      /unrecogni[sz]ed|unknown|unexpected|extra|permitted|unsupported param/.test(
        said
      );
    return { ...manners, effort: isUnknown ? null : (next ?? null) };
  }
  if (manners.temperature && said.includes("temperature")) {
    return { ...manners, temperature: false };
  }
  if (said.includes("max_tokens") || said.includes("max_completion_tokens")) {
    // It names both, "use X instead of Y": whichever was sent is wrong.
    const other =
      manners.tokens === "max_tokens" ? "max_completion_tokens" : "max_tokens";
    if (said.includes(other) || said.includes("unsupported")) {
      return { ...manners, tokens: other };
    }
  }
  if (
    manners.format !== "asked" &&
    /response_format|json|schema|structured|mime type/.test(said)
  ) {
    return {
      ...manners,
      format: manners.format === "schema" ? "object" : "asked",
    };
  }
  return null;
}

function toWire(messages: TChatMessage[], ask: string | null): unknown[] {
  return messages.map((message, i) => {
    if (message.role === "assistant") {
      const { raw, ...plain } = message;
      return isObject(raw) ? raw : plain;
    }
    if (i === 0 && ask && message.role === "system") {
      return { ...message, content: `${message.content}\n\n${ask}` };
    }
    if (message.role === "user" && message.images) {
      const { images, content, role } = message;
      return {
        role,
        content: [
          { type: "text", text: content },
          ...images.map((url) => ({ type: "image_url", image_url: { url } })),
        ],
      };
    }
    return message;
  });
}

/** Most call it as OpenAI does. */
function thinkingOf(provider: TProvider, effort: TEffort): TJson {
  switch (provider) {
    case "openrouter":
      return { reasoning: { effort } };
    case "deepseek":
      return effort === "low" ? {} : { thinking: { type: "disabled" } };
    case "qwen":
      return { enable_thinking: effort === "low" };
    default:
      return { reasoning_effort: effort };
  }
}

function bodyFor(
  to: TAiConnection,
  input: TChatInput,
  manners: TManners,
  maxTokens: number
) {
  const { responseSchema: shape } = input;
  const ask =
    shape && manners.format !== "schema"
      ? `Answer with one JSON object and nothing around it. It must fit this JSON schema:\n${JSON.stringify(shape.schema)}`
      : null;
  return {
    model: input.model,
    messages: toWire(input.messages, ask),
    [manners.tokens]: maxTokens,
    ...(input.tools?.length ? { tools: input.tools, tool_choice: "auto" } : {}),
    ...(shape && manners.format === "schema"
      ? {
          response_format: {
            type: "json_schema",
            json_schema: { ...shape, strict: true },
          },
        }
      : {}),
    ...(shape && manners.format === "object"
      ? { response_format: { type: "json_object" } }
      : {}),
    ...(manners.effort ? thinkingOf(to.provider, manners.effort) : {}),
    ...(manners.temperature && input.temperature !== undefined
      ? { temperature: input.temperature }
      : {}),
  };
}

function toolCallsOf(message: TJson): TToolCall[] {
  if (!Array.isArray(message.tool_calls)) return [];
  return message.tool_calls.flatMap((call: unknown, i) => {
    if (!isObject(call)) return [];
    const fn = isObject(call.function) ? call.function : {};
    const name = asString(fn.name);
    if (!name) return [];
    return [
      {
        id: asString(call.id) ?? `call_${i}`,
        type: "function" as const,
        function: {
          name,
          arguments:
            typeof fn.arguments === "string"
              ? fn.arguments
              : JSON.stringify(fn.arguments ?? {}),
        },
      },
    ];
  });
}

function read(json: TJson): TChatResult {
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
    raw: message,
  };
}

/**
 * An answer that comes in pieces, put together as if it came whole. A server
 * that sends it whole after all is fine too.
 */
async function overheard(
  res: Response,
  onText: (piece: string) => void
): Promise<TJson> {
  if (!res.headers.get("content-type")?.includes("event-stream")) {
    const json: unknown = await res.json().catch(() => null);
    return isObject(json) ? json : {};
  }
  let content = "";
  let finish: unknown = null;
  let usage: unknown;
  // What a model thinks comes under names of its own, and goes back with it.
  const more: TJson = {};
  const calls: TJson[] = [];
  const take = (json: unknown) => {
    if (!isObject(json)) return;
    if (isObject(json.usage)) usage = json.usage;
    const choice = Array.isArray(json.choices) ? json.choices[0] : null;
    if (!isObject(choice)) return;
    if (choice.finish_reason) finish = choice.finish_reason;
    const delta = isObject(choice.delta) ? choice.delta : {};
    const { content: text, tool_calls: parts, role: _role, ...others } = delta;
    if (typeof text === "string" && text) {
      content += text;
      onText(text);
    }
    for (const [name, value] of Object.entries(others)) {
      const known = more[name];
      if (typeof value === "string" && typeof known === "string") {
        more[name] = known + value;
      } else if (Array.isArray(value) && Array.isArray(known)) {
        more[name] = [...known, ...value];
      } else if (value !== null && value !== undefined) more[name] = value;
    }
    for (const part of Array.isArray(parts) ? parts : []) {
      if (!isObject(part)) continue;
      const at = Number(part.index ?? calls.length) || 0;
      const fn = isObject(part.function) ? part.function : {};
      const known = calls[at];
      if (!known) {
        calls[at] = {
          ...part,
          type: "function",
          function: { ...fn, arguments: asString(fn.arguments) ?? "" },
        };
        continue;
      }
      const own = known.function as TJson;
      own.arguments = `${own.arguments}${asString(fn.arguments) ?? ""}`;
      own.name ??= fn.name;
      known.id ??= part.id;
    }
  };
  const decoder = new TextDecoder();
  let kept = "";
  const read = (line: string) => {
    if (!line.startsWith("data:")) return;
    try {
      take(JSON.parse(line.slice(5)));
    } catch {
      // "[DONE]"
    }
  };
  for await (const piece of res.body as unknown as AsyncIterable<Uint8Array>) {
    const lines = (kept + decoder.decode(piece, { stream: true })).split("\n");
    kept = lines.pop() ?? "";
    lines.forEach(read);
  }
  read(kept);
  const made = calls.filter(Boolean).map(({ index: _index, ...call }) => call);
  return {
    choices: [
      {
        finish_reason: finish,
        message: {
          role: "assistant",
          content: content || null,
          ...more,
          ...(made.length > 0 ? { tool_calls: made } : {}),
        },
      },
    ],
    usage,
  };
}

export async function chat(
  to: TAiConnection,
  input: TChatInput
): Promise<TChatResult> {
  const who = `${to.provider} ${to.baseUrl} ${input.model} ${input.thinking}`;
  let manners = learned.get(who) ?? start(to.provider, input.thinking);
  let maxTokens = input.maxTokens;
  let gaveRoom = false;
  for (let left = MAX_TRIES; ; left--) {
    try {
      const { onText, signal, timeoutMs = CHAT_TIMEOUT_MS } = input;
      const body = bodyFor(to, input, manners, maxTokens);
      const init = { body, timeoutMs, signal };
      const result = read(
        onText
          ? await overheard(
              await ask(to, "/chat/completions", {
                ...init,
                body: { ...body, stream: true },
              }),
              onText
            )
          : await request(to, "/chat/completions", init)
      );
      learned.set(who, manners);
      // A model that thinks can spend the whole limit before its first word.
      const cutOff =
        !result.content?.trim() &&
        result.toolCalls.length === 0 &&
        result.finishReason === "length";
      if (!cutOff || gaveRoom || left <= 1) return result;
      gaveRoom = true;
      maxTokens = input.maxTokens + 4000;
    } catch (error) {
      const next =
        error instanceof AiError && left > 1 ? adjust(manners, error) : null;
      if (!next) throw error;
      manners = next;
    }
  }
}

// --- Embeddings -----------------------------------------------------------

export async function embed(
  to: TAiConnection,
  input: { model: string; texts: string[]; dimensions?: number }
): Promise<number[][]> {
  const json = await request(to, "/embeddings", {
    body: {
      model: input.model,
      input: input.texts,
      encoding_format: "float",
      ...(input.dimensions ? { dimensions: input.dimensions } : {}),
    },
    timeoutMs: EMBED_TIMEOUT_MS,
  });
  const data = Array.isArray(json.data) ? json.data.filter(isObject) : [];
  const ordered = [...data].sort(
    (a, b) => (Number(a.index) || 0) - (Number(b.index) || 0)
  );
  if (ordered.length !== input.texts.length) {
    throw new AiError(
      `It returned ${ordered.length} embeddings for ${input.texts.length} texts`,
      502,
      to.provider
    );
  }
  return ordered.map((item) => {
    const vector = Array.isArray(item.embedding)
      ? item.embedding.map(Number)
      : [];
    if (vector.length === 0 || vector.some((n) => !Number.isFinite(n))) {
      throw new AiError("It returned an empty embedding", 502, to.provider);
    }
    return vector;
  });
}

// --- Models ---------------------------------------------------------------

/** Models that do something other than write an answer. */
const NOT_CHAT =
  /embed|whisper|tts|dall-e|image|imagen|veo|sora|audio|realtime|transcri|moderat|guard|rerank|ocr|speech|voice|lyria|video|computer-use|davinci|babbage|similarity|-instruct-0914|:batch$|:tee$/i;

/** Models that turn text into numbers, by what they are called. */
const EMBEDS =
  /embed|(^|[/_-])(bge|e5|gte|uae|m3e)[-_]|minilm|mpnet|(^|\/)voyage-/i;

function named(item: TJson): TAiModel & { created: number } {
  const id = asString(item.id)?.replace(/^models\//, "") ?? "";
  const name = asString(item.name) ?? asString(item.display_name) ?? id;
  return { id, name, created: Number(item.created) || 0 };
}
const newestFirst = (list: (TAiModel & { created: number })[]) =>
  list
    .filter(({ id }) => id)
    .sort((a, b) => b.created - a.created || a.id.localeCompare(b.id))
    .map(({ id, name }): TAiModel => ({ id, name }));

const listAt = async (to: TAiConnection, path: string) => {
  const { data } = await request(to, path, { timeoutMs: LIST_TIMEOUT_MS });
  return Array.isArray(data) ? data.filter(isObject) : [];
};

/** The models this key can use; throws when the key is refused. */
export async function listModels(to: TAiConnection): Promise<TModels> {
  // OpenRouter shows its models to anyone, so the key is asked about first.
  if (to.provider === "openrouter") {
    await request(to, "/key", { timeoutMs: LIST_TIMEOUT_MS });
  }
  const all = await listAt(to, "/models");
  // It also keeps the ones that embed on a list of their own.
  const embedders =
    to.provider === "openrouter"
      ? await listAt(to, "/embeddings/models").catch(() => [])
      : all.filter(({ id }) => EMBEDS.test(asString(id) ?? ""));
  return {
    models: newestFirst(
      all
        .filter((item) => {
          const id = asString(item.id) ?? "";
          if (NOT_CHAT.test(id) || EMBEDS.test(id)) return false;
          const made = isObject(item.architecture) ? item.architecture : null;
          const writes = made?.output_modalities;
          return !Array.isArray(writes) || writes.includes("text");
        })
        .map(named)
    ),
    embeddings: newestFirst(embedders.map(named)),
  };
}

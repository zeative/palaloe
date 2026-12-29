import Anthropic from "@anthropic-ai/sdk";
import type { TAiModel } from "@palaloe/contracts";
import {
  AiError,
  CHAT_TIMEOUT_MS,
  LIST_TIMEOUT_MS,
  type TAiConnection,
  type TChatInput,
  type TChatMessage,
  type TChatResult,
  type TModels,
} from "./types";

/**
 * Claude, through Anthropic's own SDK and Messages API. No temperature is
 * sent: the API refuses one on every current model.
 */

const PROVIDER = "anthropic";
/** Thinking counts toward the limit; the answer's length is asked for in the prompt. */
const ROOM_TO_THINK = 8000;
const MAX_MODELS = 200;

const client = (to: TAiConnection, timeout: number) =>
  new Anthropic({
    // Given, so the SDK looks for no credential of the server's own.
    apiKey: to.apiKey ?? "",
    baseURL: to.baseUrl,
    timeout,
    maxRetries: 1,
  });

function wrap(error: unknown): unknown {
  if (error instanceof Anthropic.APIConnectionTimeoutError) {
    return new DOMException("It did not answer in time", "TimeoutError");
  }
  if (error instanceof Anthropic.APIError) {
    const body = error.error as { error?: { message?: string } } | undefined;
    return new AiError(
      body?.error?.message ?? error.message,
      error.status ?? 502,
      PROVIDER,
      error.type ?? undefined
    );
  }
  return error;
}

function parseArguments(text: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(text);
    return typeof value === "object" && value !== null
      ? (value as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

/** "data:image/jpeg;base64,…" as Claude takes it. */
function toPicture(url: string): Anthropic.ImageBlockParam {
  const [head = "", data = ""] = url.split(",", 2);
  return {
    type: "image",
    source: {
      type: "base64",
      media_type: head.slice(5).split(";")[0] as "image/jpeg",
      data,
    },
  };
}

/** Our turns as Claude's: tool results of one round go in one user turn. */
export function toTurns(messages: TChatMessage[]): {
  system: string;
  turns: Anthropic.MessageParam[];
} {
  const system: string[] = [];
  const turns: Anthropic.MessageParam[] = [];
  for (const message of messages) {
    if (message.role === "tool") {
      const result: Anthropic.ToolResultBlockParam = {
        type: "tool_result",
        tool_use_id: message.tool_call_id,
        content: message.content,
      };
      const last = turns.at(-1);
      if (last?.role === "user" && Array.isArray(last.content)) {
        last.content.push(result);
      } else {
        turns.push({ role: "user", content: [result] });
      }
    } else if (message.role !== "assistant") {
      if (message.role === "system") system.push(message.content);
      else
        turns.push({
          role: "user",
          content: message.images?.length
            ? [
                ...message.images.map(toPicture),
                { type: "text" as const, text: message.content },
              ]
            : message.content,
        });
    } else if (Array.isArray(message.raw)) {
      turns.push({
        role: "assistant",
        content: message.raw as Anthropic.ContentBlockParam[],
      });
    } else if (message.tool_calls?.length) {
      turns.push({
        role: "assistant",
        content: [
          ...(message.content
            ? [{ type: "text" as const, text: message.content }]
            : []),
          ...message.tool_calls.map((call) => ({
            type: "tool_use" as const,
            id: call.id,
            name: call.function.name,
            input: parseArguments(call.function.arguments),
          })),
        ],
      });
    } else if (message.content) {
      turns.push({ role: "assistant", content: message.content });
    }
  }
  // A chat the shop opened starts with its own words; Claude wants a user's.
  if (turns[0]?.role === "assistant") {
    turns.unshift({ role: "user", content: "(The shop wrote first.)" });
  }
  return { system: system.join("\n\n"), turns };
}

// --- Thinking ---------------------------------------------------------------

/**
 * The conversation without what it thought. A thought is signed over all that was said
 * before it, and one whose past was changed since is refused, and the question with it.
 * The same list when there is none.
 */
export function withoutThoughts(messages: TChatMessage[]): TChatMessage[] {
  let isLess = false;
  const all = messages.map((message) => {
    if (message.role !== "assistant" || !Array.isArray(message.raw)) {
      return message;
    }
    const raw = (message.raw as Anthropic.ContentBlockParam[]).filter(
      ({ type }) => type !== "thinking" && type !== "redacted_thinking"
    );
    if (raw.length === message.raw.length) return message;
    isLess = true;
    return { ...message, raw: raw.length > 0 ? raw : undefined };
  });
  return isLess ? all : messages;
}

type TThinking = Pick<
  Anthropic.MessageCreateParamsNonStreaming,
  "thinking" | "output_config"
>;
const LOW = { output_config: { effort: "low" as const } };
const BETWEEN: TThinking = { thinking: { type: "between_tools" }, ...LOW };
const DISABLED: TThinking = { thinking: { type: "disabled" }, ...LOW };

/** These cannot be told not to, only to be brief about it. */
const alwaysThinks = (model: string) =>
  /(?:sonnet|haiku)-5-[6-9]|opus-5-[5-9]|fable|mythos/.test(model);
/**
 * What Anthropic tells them where every second counts: it halves what they think.
 * https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-sonnet-5-6#reduce-thinking
 */
const BRIEFLY =
  "Use absolutely minimal thinking, however long or hard the request is. Go on instinct and reply immediately. Even one line of thinking is a noticeable delay. The one exception is arithmetic that takes several steps: always work that out in your thinking, using only numbers. Your reply should still be complete. If you're missing information, look it up before you reply.";

/**
 * Every generation is told not to think in a way of its own, and refuses those
 * of the others. First the one its name suggests, as a refusal costs the caller
 * half a second; the last is to say nothing.
 */
function waysToThinkLess(
  model: string,
  thinking: "off" | "little"
): TThinking[] {
  if (/haiku-4|sonnet-4-5/.test(model)) return [{}];
  if (thinking === "little" || alwaysThinks(model)) return [LOW, {}];
  if (/sonnet-5-5/.test(model)) return [BETWEEN, LOW, {}];
  return [DISABLED, BETWEEN, LOW, {}];
}
/** Which of them a model took. */
const learned = new Map<string, number>();

const refusesThinking = (error: unknown) =>
  error instanceof Anthropic.APIError &&
  error.status === 400 &&
  /thinking|effort|output_config/i.test(error.message);

/** Asks with the first way of thinking less that the model knows. */
async function thinkingLess<T>(
  { model, thinking }: TChatInput,
  ask: (how: TThinking) => Promise<T>
): Promise<T> {
  if (!thinking) return ask({});
  const ways = waysToThinkLess(model, thinking);
  const key = `${model} ${thinking}`;
  for (let at = learned.get(key) ?? 0; ; at++) {
    try {
      const answer = await ask(ways[at] ?? {});
      learned.set(key, at);
      return answer;
    } catch (error) {
      if (at + 1 >= ways.length || !refusesThinking(error)) throw error;
    }
  }
}

export async function chat(
  to: TAiConnection,
  input: TChatInput
): Promise<TChatResult> {
  const { system: told, turns } = toTurns(input.messages);
  const system =
    input.thinking === "off" && alwaysThinks(input.model)
      ? `${told}\n\n${BRIEFLY}`.trim()
      : told;
  try {
    const { messages: api } = client(to, input.timeoutMs ?? CHAT_TIMEOUT_MS);
    const request: Anthropic.MessageCreateParamsNonStreaming = {
      model: input.model,
      max_tokens: input.maxTokens + ROOM_TO_THINK,
      ...(system ? { system } : {}),
      messages: turns,
      ...(input.tools?.length
        ? {
            tools: input.tools.map(({ function: tool }) => ({
              name: tool.name,
              description: tool.description,
              input_schema: tool.parameters as Anthropic.Tool.InputSchema,
            })),
          }
        : {}),
      ...(input.goesOn ? { cache_control: { type: "ephemeral" } } : {}),
    };
    const format = input.responseSchema && {
      type: "json_schema" as const,
      schema: input.responseSchema.schema,
    };
    const { onText, signal } = input;
    const answer = await thinkingLess<Anthropic.Message>(input, async (how) => {
      const asked = {
        ...request,
        ...how,
        ...(format ? { output_config: { ...how.output_config, format } } : {}),
      };
      return onText
        ? api.stream(asked, { signal }).on("text", onText).finalMessage()
        : api.create(asked, { signal });
    });
    if (answer.stop_reason === "refusal") {
      throw new AiError("It declined to answer this", 422, PROVIDER, "refusal");
    }
    const text = answer.content
      .flatMap((block) => (block.type === "text" ? [block.text] : []))
      .join("");
    return {
      content: text || null,
      toolCalls: answer.content.flatMap((block) =>
        block.type === "tool_use"
          ? [
              {
                id: block.id,
                type: "function" as const,
                function: {
                  name: block.name,
                  arguments: JSON.stringify(block.input ?? {}),
                },
              },
            ]
          : []
      ),
      finishReason: answer.stop_reason,
      usage: {
        promptTokens: answer.usage.input_tokens,
        completionTokens: answer.usage.output_tokens,
      },
      raw: answer.content,
    };
  } catch (error) {
    throw wrap(error);
  }
}

export async function listModels(to: TAiConnection): Promise<TModels> {
  try {
    const models: TAiModel[] = [];
    for await (const model of client(to, LIST_TIMEOUT_MS).models.list({
      limit: 100,
    })) {
      models.push({ id: model.id, name: model.display_name || model.id });
      if (models.length >= MAX_MODELS) break;
    }
    return { models, embeddings: [] };
  } catch (error) {
    throw wrap(error);
  }
}

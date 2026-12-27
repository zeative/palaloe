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

export async function chat(
  to: TAiConnection,
  input: TChatInput
): Promise<TChatResult> {
  const { system, turns } = toTurns(input.messages);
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
      ...(input.responseSchema
        ? {
            output_config: {
              format: {
                type: "json_schema" as const,
                schema: input.responseSchema.schema,
              },
            },
          }
        : {}),
    };
    const { onText, signal } = input;
    const answer = onText
      ? await api.stream(request, { signal }).on("text", onText).finalMessage()
      : await api.create(request, { signal });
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

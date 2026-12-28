import { eventsOf, isEvents } from "./events";
import { askedFor, type TManners } from "./openai-manners";
import {
  AiError,
  asString,
  isObject,
  type TAiConnection,
  type TChatInput,
  type TChatMessage,
  type TChatResult,
  type TJson,
} from "./types";

/**
 * OpenAI's Responses API: the only one where its newer models use tools. What
 * goes in and comes out is told in items instead of messages; all else, such as
 * what a model refuses, is as in `openai-compatible`.
 */

export const PATH = "/responses";

/** Thinking counts toward the limit; the answer's length is asked for in the prompt. */
const ROOM_TO_THINK = 8000;

function itemsOf(message: TChatMessage): unknown[] {
  switch (message.role) {
    case "assistant": {
      // With what it thought, which has to come back along with its tool calls.
      if (Array.isArray(message.raw)) return message.raw;
      const { content, tool_calls: calls = [] } = message;
      return [
        ...(content ? [{ role: "assistant", content }] : []),
        ...calls.map(({ id, function: fn }) => ({
          type: "function_call",
          call_id: id,
          name: fn.name,
          arguments: fn.arguments,
        })),
      ];
    }
    case "tool":
      return [
        {
          type: "function_call_output",
          call_id: message.tool_call_id,
          output: message.content,
        },
      ];
    case "user":
      if (!message.images) return [{ role: "user", content: message.content }];
      return [
        {
          role: "user",
          content: [
            { type: "input_text", text: message.content },
            ...message.images.map((url) => ({
              type: "input_image",
              image_url: url,
              detail: "auto",
            })),
          ],
        },
      ];
    default:
      return [{ role: message.role, content: message.content }];
  }
}

export function bodyFor(
  input: TChatInput,
  manners: TManners,
  maxTokens: number
): TJson {
  const { responseSchema: shape, tools = [] } = input;
  const format = !shape
    ? null
    : manners.format === "schema"
      ? { type: "json_schema", ...shape, strict: true }
      : manners.format === "object"
        ? { type: "json_object" }
        : null;
  return {
    model: input.model,
    input: askedFor(input, manners).flatMap(itemsOf),
    max_output_tokens: maxTokens + ROOM_TO_THINK,
    // Otherwise what customers write is kept there for a month.
    store: false,
    ...(tools.length > 0
      ? {
          // Said, or it makes every field of a tool one that must be filled in.
          tools: tools.map(({ type, function: fn }) => ({
            type,
            ...fn,
            strict: false,
          })),
          tool_choice: "auto",
        }
      : {}),
    ...(format ? { text: { format } } : {}),
    ...(manners.effort ? { reasoning: { effort: manners.effort } } : {}),
    ...(manners.temperature && input.temperature !== undefined
      ? { temperature: input.temperature }
      : {}),
  };
}

const wordsOf = (item: TJson) =>
  (Array.isArray(item.content) ? item.content.filter(isObject) : [])
    .map((part) => (part.type === "output_text" ? asString(part.text) : ""))
    .join("");

export function read(to: TAiConnection, json: TJson): TChatResult {
  if (json.status === "failed") throw broken(to, json.error);
  const output = Array.isArray(json.output) ? json.output.filter(isObject) : [];
  const messages = output.filter(({ type }) => type === "message");
  // "Let me look that up" is no part of the answer once there is one.
  const answers = messages.filter(({ phase }) => phase === "final_answer");
  const toolCalls = output.flatMap((item, i) => {
    const name = asString(item.name);
    if (item.type !== "function_call" || !name) return [];
    return [
      {
        id: asString(item.call_id) ?? `call_${i}`,
        type: "function" as const,
        function: { name, arguments: asString(item.arguments) ?? "{}" },
      },
    ];
  });
  const why = isObject(json.incomplete_details) ? json.incomplete_details : {};
  const usage = isObject(json.usage) ? json.usage : {};
  return {
    content:
      (answers.length > 0 ? answers : messages).map(wordsOf).join("") || null,
    toolCalls,
    finishReason:
      json.status === "incomplete"
        ? why.reason === "max_output_tokens"
          ? "length"
          : (asString(why.reason) ?? "length")
        : toolCalls.length > 0
          ? "tool_calls"
          : "stop",
    usage: {
      promptTokens: Number(usage.input_tokens) || 0,
      completionTokens: Number(usage.output_tokens) || 0,
    },
    raw: output,
  };
}

/** Said within an answer that began well, so there is no HTTP status to it. */
function broken({ provider }: TAiConnection, error: unknown): AiError {
  const { message, code } = isObject(error) ? error : ({} as TJson);
  return new AiError(
    asString(message) ?? "Its answer broke off",
    code === "rate_limit_exceeded" ? 429 : 502,
    provider,
    asString(code)
  );
}

/** Hears the words as they are written; what it comes to is told at the end. */
export async function overheard(
  to: TAiConnection,
  res: Response,
  onText: (piece: string) => void
): Promise<TJson> {
  if (!isEvents(res)) {
    const json: unknown = await res.json().catch(() => null);
    return isObject(json) ? json : {};
  }
  for await (const event of eventsOf(res)) {
    if (!isObject(event)) continue;
    if (event.type === "response.output_text.delta") {
      const piece = asString(event.delta);
      if (piece) onText(piece);
    } else if (event.type === "error") {
      throw broken(to, isObject(event.error) ? event.error : event);
    } else if (
      /^response\.(completed|incomplete|failed)$/.test(String(event.type)) &&
      isObject(event.response)
    ) {
      return event.response;
    }
  }
  throw broken(to, null);
}

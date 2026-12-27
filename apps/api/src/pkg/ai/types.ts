import type { TAiModel, TProvider } from "@palaloe/contracts";

/** How to reach a provider. Built per call; the key is never kept elsewhere. */
export type TAiConnection = {
  provider: TProvider;
  baseUrl: string;
  /** Null for a server of one's own that asks for none. */
  apiKey: string | null;
};

export class AiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly provider: TProvider,
    readonly code?: string
  ) {
    super(message);
    this.name = "AiError";
  }

  /** The key itself was refused, whatever status the provider chose for it. */
  get keyRefused(): boolean {
    return (
      this.status === 401 ||
      this.status === 403 ||
      // Gemini and Grok answer 400 to a key they do not know.
      (this.status === 400 && /api key/i.test(this.message))
    );
  }
}

export type TToolCall = {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
};

export type TChatMessage =
  | { role: "system"; content: string }
  | {
      role: "user";
      content: string;
      /** Pictures to look at, as `data:` addresses. */
      images?: string[];
    }
  | {
      role: "assistant";
      content: string | null;
      tool_calls?: TToolCall[];
      /**
       * The turn exactly as the provider wrote it. Models that think send
       * signed reasoning along with a tool call and refuse the next request
       * when it does not come back untouched.
       */
      raw?: unknown;
    }
  | { role: "tool"; tool_call_id: string; content: string };

export type TTool = {
  type: "function";
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
};

/** A JSON schema the final answer must follow. */
export type TResponseSchema = {
  name: string;
  schema: Record<string, unknown>;
};

export type TChatInput = {
  model: string;
  messages: TChatMessage[];
  tools?: TTool[];
  temperature?: number;
  maxTokens: number;
  /** For what may take longer than an answer in a chat. */
  timeoutMs?: number;
  /** Hears the answer while it is being written. */
  onText?: (piece: string) => void;
  /** Nobody waits for it any more. */
  signal?: AbortSignal;
  /**
   * How long it may think before its first word, where someone waits for that
   * one. Left out, it is as its provider has it. One that cannot do without
   * thinks as little as it can.
   */
  thinking?: "off" | "little";
  /** The same conversation goes on within minutes: what was read is kept. */
  goesOn?: boolean;
  /** The answer's shape; tool calls are unaffected. */
  responseSchema?: TResponseSchema;
};

export type TChatResult = {
  content: string | null;
  toolCalls: TToolCall[];
  finishReason: string | null;
  usage: { promptTokens: number; completionTokens: number };
  /** To hand back as the `raw` of this turn. */
  raw?: unknown;
};

/** What a key can use: to write answers with, and to search with. */
export type TModels = { models: TAiModel[]; embeddings: TAiModel[] };

export type TJson = Record<string, unknown>;

export const isObject = (value: unknown): value is TJson =>
  typeof value === "object" && value !== null && !Array.isArray(value);
export const asString = (value: unknown): string | undefined =>
  typeof value === "string" && value !== "" ? value : undefined;

export const CHAT_TIMEOUT_MS = 90_000;
export const LIST_TIMEOUT_MS = 15_000;

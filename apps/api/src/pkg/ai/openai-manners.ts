import type { AiError, TAiConnection, TChatInput, TChatMessage } from "./types";

/**
 * How a model wants to be asked. What is known of a provider goes in `start`;
 * the rest is learned from a refusal.
 */

export type TManners = {
  /** Which of OpenAI's two APIs it is asked over. */
  api: "completions" | "responses";
  tokens: "max_tokens" | "max_completion_tokens";
  /** How the answer is held to its shape: strictly, as any JSON, or by asking. */
  format: "schema" | "object" | "asked";
  temperature: boolean;
  /** The least it can be told to think; null once it knows no such thing. */
  effort: TEffort | null;
};
/** From not at all; each model knows some of these words. */
const EFFORTS = ["none", "minimal", "low"] as const;
export type TEffort = (typeof EFFORTS)[number];

/** Its own address, or the one for Europe; a gateway may know the old API only. */
const isOpenAi = ({ provider, baseUrl }: TAiConnection) =>
  provider === "openai" &&
  /(^|\.)api\.openai\.com$/.test(new URL(baseUrl).host);

export const start = (
  to: TAiConnection,
  thinking: TChatInput["thinking"]
): TManners => ({
  api: isOpenAi(to) ? "responses" : "completions",
  tokens: ["openai", "groq", "xai"].includes(to.provider)
    ? "max_completion_tokens"
    : "max_tokens",
  // DeepSeek takes json_object only; Mistral names the schema differently;
  // Groq cannot hold an answer to a schema and offer tools at once.
  format: ["deepseek", "mistral"].includes(to.provider)
    ? "object"
    : to.provider === "groq"
      ? "asked"
      : "schema",
  temperature: true,
  effort: !thinking ? null : thinking === "off" ? "none" : "low",
});

/** What to change after a refusal, or null when nothing here would help. */
export function adjust(manners: TManners, error: AiError): TManners | null {
  if (error.status !== 400 && error.status !== 422) return null;
  if (error.keyRefused) return null;
  const said = error.message.toLowerCase();
  // "Function tools … are not supported … Please use /v1/responses instead."
  if (manners.api === "completions" && said.includes("/responses")) {
    return { ...manners, api: "responses" };
  }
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

/** The conversation; a model not held to the answer's shape is told of it. */
export function askedFor(
  { messages, responseSchema: shape }: TChatInput,
  { format }: TManners
): TChatMessage[] {
  const [first, ...rest] = messages;
  if (!shape || format === "schema" || first?.role !== "system") {
    return messages;
  }
  const ask = `Answer with one JSON object and nothing around it. It must fit this JSON schema:\n${JSON.stringify(shape.schema)}`;
  return [{ ...first, content: `${first.content}\n\n${ask}` }, ...rest];
}

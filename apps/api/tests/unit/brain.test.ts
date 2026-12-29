import { afterEach, describe, expect, test } from "bun:test";
import { AiError, type TChatMessage, withoutThoughts } from "$pkg/ai";
import { ask } from "$pkg/voice/brain";

/** What answers on a call: nobody can be told to come back later. */

const CLAUDE = {
  provider: "anthropic",
  baseUrl: "https://claude.test",
  apiKey: "key",
} as const;
const OTHER = {
  provider: "custom",
  baseUrl: "https://other.test/v1",
  apiKey: "key",
} as const;

type TBody = { messages: { role: string; content: unknown }[] };
const real = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = real;
});
/** Answers one after another; a number is a refusal with that status. */
function answers(...all: (number | string)[]) {
  const asked: { host: string; body: TBody }[] = [];
  globalThis.fetch = (async (input: string | URL | Request, init) => {
    const request = new Request(input as string, init);
    const { host } = new URL(request.url);
    asked.push({ host, body: (await request.json()) as TBody });
    const next = all.shift() ?? 500;
    if (typeof next === "number") {
      return Response.json(
        { error: { type: "x", message: "signature of a thinking block" } },
        { status: next }
      );
    }
    const events =
      host === "other.test"
        ? [
            { choices: [{ index: 0, delta: { content: next } }] },
            { choices: [{ index: 0, delta: {}, finish_reason: "stop" }] },
          ]
        : [
            {
              type: "message_start",
              message: {
                id: "m",
                type: "message",
                role: "assistant",
                model: "x",
                content: [],
                stop_reason: null,
                usage: { input_tokens: 1, output_tokens: 0 },
              },
            },
            {
              type: "content_block_start",
              index: 0,
              content_block: { type: "text", text: "" },
            },
            {
              type: "content_block_delta",
              index: 0,
              delta: { type: "text_delta", text: next },
            },
            { type: "content_block_stop", index: 0 },
            {
              type: "message_delta",
              delta: { stop_reason: "end_turn" },
              usage: { output_tokens: 1 },
            },
            { type: "message_stop" },
          ];
    return new Response(
      events
        .map((one) => {
          const name = "type" in one ? `event: ${one.type}\n` : "";
          return `${name}data: ${JSON.stringify(one)}\n\n`;
        })
        .join(""),
      { headers: { "Content-Type": "text/event-stream" } }
    );
  }) as typeof fetch;
  return asked;
}

const THOUGHT = { type: "thinking", thinking: "", signature: "s" };
const conversation: TChatMessage[] = [
  { role: "system", content: "You are on the phone" },
  { role: "user", content: "halo" },
  {
    role: "assistant",
    content: "Halo kak.",
    raw: [THOUGHT, { type: "text", text: "Halo kak." }],
  },
  { role: "user", content: "yang item ada?" },
];
const question = { messages: conversation, maxTokens: 50 };
const never = () => new AbortController().signal;

describe("the model on a call", () => {
  test("is asked again when it is busy", async () => {
    const asked = answers(529, 529, "Ada kak.");
    const { content } = await ask(
      { to: CLAUDE, model: "claude-x" },
      question,
      never()
    );
    expect(content).toBe("Ada kak.");
    expect(asked.length).toBe(3);
  });

  test("gives way to the spare one, which is not shown its thoughts", async () => {
    const asked = answers(401, "Ada kak.");
    const result = await ask(
      { to: CLAUDE, model: "claude-x", spare: { to: OTHER, model: "m" } },
      { ...question, messages: withoutThoughts(CLAUDE, conversation) },
      never()
    );
    expect(result).toMatchObject({ content: "Ada kak.", raw: undefined });
    expect(asked.map(({ host }) => host)).toEqual([
      "claude.test",
      "other.test",
    ]);
    expect(asked[1]?.body.messages.at(-2)).toEqual({
      role: "assistant",
      content: "Halo kak.",
    });
  });

  test("that refuses an old thought goes on without it", async () => {
    const asked = answers(400, "Ada kak.");
    const { content } = await ask(
      { to: CLAUDE, model: "claude-x" },
      question,
      never()
    );
    expect(content).toBe("Ada kak.");
    expect(JSON.stringify(asked[0]?.body)).toContain("signature");
    expect(JSON.stringify(asked[1]?.body)).not.toContain("signature");
    expect(JSON.stringify(asked[1]?.body)).toContain("Halo kak.");
  });

  test("with a key that is refused and nobody else to ask, it says so", async () => {
    answers(401);
    await expect(
      ask({ to: OTHER, model: "m" }, question, never())
    ).rejects.toBeInstanceOf(AiError);
  });
});

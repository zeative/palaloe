import { describe, expect, test } from "bun:test";
import { parseModelRef } from "@palaloe/contracts";
import { REPLY_SCHEMA } from "$modules/crm/ai-prompt";
import {
  buildWordIndex,
  likeness,
  searchWords,
} from "$modules/crm/word-search";
import * as Ai from "$pkg/ai";
import { openAiSays, stubFetch, type TCall } from "../stub-fetch";

/** Talking to each AI provider, without one. */

const to = (
  provider: Ai.TAiConnection["provider"],
  baseUrl = "https://ai.test/v1"
): Ai.TAiConnection => ({ provider, baseUrl, apiKey: "secret-key" });

const refuse = (status: number, message: string) =>
  Response.json({ error: { message } }, { status });
const says = (message: Record<string, unknown>, finish_reason = "stop") => ({
  choices: [{ message: { role: "assistant", ...message }, finish_reason }],
  usage: { prompt_tokens: 3, completion_tokens: 2 },
});
const bodyOf = (call?: TCall) => call?.body ?? {};
const ask = (model: string): Ai.TChatInput => ({
  model,
  messages: [
    { role: "system", content: "Be brief." },
    { role: "user", content: "Hi" },
  ],
  temperature: 0.4,
  maxTokens: 100,
  responseSchema: REPLY_SCHEMA,
});

describe("a model's name", () => {
  test("keeps the provider's own colons and slashes", () => {
    expect(parseModelRef("openrouter:qwen/qwen4:free")).toEqual({
      provider: "openrouter",
      model: "qwen/qwen4:free",
    });
    expect(parseModelRef("gpt-4.1-mini")).toBeNull();
    expect(parseModelRef("acme:model")).toBeNull();
  });
});

describe("OpenAI's API and those like it", () => {
  test("sends the key as a bearer token and holds the answer to a schema", async () => {
    const calls = stubFetch(() => says({ content: "{}" }));
    await Ai.chat(to("openai"), ask("gpt-a"));
    expect(calls[0]?.url.href).toBe("https://ai.test/v1/chat/completions");
    expect(calls[0]?.headers.get("authorization")).toBe("Bearer secret-key");
    expect(calls[0]?.body).toMatchObject({
      max_completion_tokens: 100,
      temperature: 0.4,
      response_format: { type: "json_schema" },
    });
  });

  test("learns what a model refuses, and remembers it", async () => {
    const calls = stubFetch(({ body }) => {
      const sent = body as Record<string, unknown>;
      if ("temperature" in sent)
        return refuse(400, "Unsupported value: 'temperature'");
      const format = sent.response_format as { type: string } | undefined;
      if (format?.type === "json_schema")
        return refuse(400, "response_format json_schema is not supported");
      return says({ content: '{"verdict":"answer"}' });
    });
    await Ai.chat(to("custom"), ask("picky"));
    expect(calls).toHaveLength(3);
    const last = bodyOf(calls[2]) as { messages: { content: string }[] };
    // Not held to the schema, so it is told about it.
    expect(last.messages[0]?.content).toContain('"verdict"');
    await Ai.chat(to("custom"), ask("picky"));
    expect(calls).toHaveLength(4);
  });

  test("thinks as little as the model lets it, and remembers how", async () => {
    const calls = stubFetch(({ body }) => {
      const { reasoning_effort: effort } = body as Record<string, unknown>;
      return effort === "none" || effort === "minimal"
        ? refuse(400, `Unsupported value: reasoning_effort '${effort}'`)
        : says({ content: "Yes" });
    });
    const quickly = { ...ask("deep"), thinking: "off" as const };
    await Ai.chat(to("openai"), quickly);
    await Ai.chat(to("openai"), quickly);
    const efforts = () =>
      calls.map(
        ({ body }) => (body as Record<string, unknown>).reasoning_effort
      );
    expect(efforts()).toEqual(["none", "minimal", "low", "low"]);
    // Nobody waits in a chat: there it thinks as it likes.
    await Ai.chat(to("openai"), ask("deep"));
    expect(efforts().at(-1)).toBeUndefined();
  });

  test("one that knows no such thing is not asked for it again", async () => {
    const calls = stubFetch(({ body }) =>
      "reasoning_effort" in (body as Record<string, unknown>)
        ? refuse(
            400,
            "Unrecognized request argument supplied: reasoning_effort"
          )
        : says({ content: "Yes" })
    );
    const quickly = { ...ask("plain"), thinking: "off" as const };
    await Ai.chat(to("openai"), quickly);
    await Ai.chat(to("openai"), quickly);
    expect(calls).toHaveLength(3);
  });

  test("a refused key is not tried again, nor quoted", async () => {
    const calls = stubFetch(() =>
      refuse(401, "Incorrect API key provided: sk-abc***xyz")
    );
    const error = await Ai.chat(to("openai"), ask("gpt-b")).catch((e) => e);
    expect(calls).toHaveLength(1);
    expect(Ai.describeError(error)).toBe("OpenAI refused the API key");
  });

  test("a model that only thought gets more room, once", async () => {
    const calls = stubFetch(({ body }) =>
      Number((body as Record<string, unknown>).max_tokens) > 1000
        ? says({ content: "Yes" })
        : says({ content: "" }, "length")
    );
    const answer = await Ai.chat(to("deepseek"), ask("thinker"));
    expect(answer.content).toBe("Yes");
    expect(calls).toHaveLength(2);
  });

  test("a tool call goes back exactly as it came", async () => {
    const turn = {
      role: "assistant",
      content: null,
      reasoning_content: "They ask about size M",
      tool_calls: [
        {
          id: "c1",
          type: "function",
          function: { name: "search_products", arguments: '{"q":"M"}' },
          extra_content: { google: { thought_signature: "sig" } },
        },
      ],
    };
    const calls = stubFetch(() => says(turn, "tool_calls"));
    const first = await Ai.chat(to("google"), ask("gemini"));
    expect(first.toolCalls[0]?.function.name).toBe("search_products");
    await Ai.chat(to("google"), {
      ...ask("gemini"),
      messages: [
        { role: "user", content: "M?" },
        {
          role: "assistant",
          content: null,
          tool_calls: first.toolCalls,
          raw: first.raw,
        },
        { role: "tool", tool_call_id: "c1", content: "[]" },
      ],
    });
    const sent = bodyOf(calls[1]) as { messages: unknown[] };
    expect(sent.messages[1]).toEqual(turn);
  });

  test("lists chat models only, newest first", async () => {
    stubFetch(() => ({
      data: [
        { id: "models/gemini-old", created: 1 },
        { id: "text-embedding-3-small", created: 5 },
        { id: "gemini-new", created: 9, display_name: "Gemini New" },
        {
          id: "painter",
          created: 9,
          architecture: { output_modalities: ["image"] },
        },
      ],
    }));
    expect(await Ai.listModels(to("google"))).toEqual({
      models: [
        { id: "gemini-new", name: "Gemini New" },
        { id: "gemini-old", name: "gemini-old" },
      ],
      embeddings: [
        { id: "text-embedding-3-small", name: "text-embedding-3-small" },
      ],
    });
  });

  test("an own server's embedding models are told by their names", async () => {
    stubFetch(() => ({
      data: ["bge-m3:latest", "qwen3-embedding:0.6b", "qwen3:8b"].map((id) => ({
        id,
      })),
    }));
    const { models, embeddings } = await Ai.listModels(to("custom"));
    expect(models.map(({ id }) => id)).toEqual(["qwen3:8b"]);
    expect(embeddings.map(({ id }) => id)).toEqual([
      "bge-m3:latest",
      "qwen3-embedding:0.6b",
    ]);
  });

  test("a model that asks for it is told what is a question", async () => {
    const calls = stubFetch(({ body }) => ({
      data: (body as { input: string[] }).input.map((_, index) => ({
        index,
        embedding: new Array(4096).fill(0.5),
      })),
    }));
    const embedder = { to: to("openrouter"), model: "qwen/qwen3-embedding-8b" };
    expect(await Ai.embedQuestion(embedder, "ongkir?")).toHaveLength(1024);
    await Ai.embed(embedder, ["Gratis ongkir"]);
    const inputs = calls.map(
      (call) => (bodyOf(call) as { input: string[] }).input
    );
    expect(inputs[0]?.[0]).toStartWith("Instruct: ");
    expect(inputs[1]).toEqual(["Gratis ongkir"]);
  });

  test("a picture goes along with the words", async () => {
    const picture = "data:image/png;base64,AAAA";
    const calls = stubFetch(() => ({
      choices: [{ message: { content: "Rp 10.000" } }],
    }));
    await Ai.chat(to("openai"), {
      model: "m",
      maxTokens: 10,
      messages: [{ role: "user", content: "Read", images: [picture] }],
    });
    expect((bodyOf(calls[0]) as { messages: unknown[] }).messages).toEqual([
      {
        role: "user",
        content: [
          { type: "text", text: "Read" },
          { type: "image_url", image_url: { url: picture } },
        ],
      },
    ]);
  });

  test("OpenRouter's key is checked, though its list is public", async () => {
    stubFetch(({ url }) =>
      url.pathname.endsWith("/key")
        ? refuse(401, "No auth credentials found")
        : { data: [{ id: "a/b" }] }
    );
    const error = await Ai.listModels(to("openrouter")).catch((e) => e);
    expect(Ai.describeError(error)).toBe("OpenRouter refused the API key");
  });
});

describe("OpenAI itself", () => {
  const openAi = to("openai", "https://api.openai.com/v1");
  const search = {
    type: "function" as const,
    function: {
      name: "search_products",
      description: "Finds products",
      parameters: { type: "object", properties: { q: { type: "string" } } },
    },
  };

  test("is asked over the API where its newer models use tools", async () => {
    const calls = stubFetch(() => openAiSays({ content: "{}" }));
    const { content } = await Ai.chat(openAi, {
      ...ask("gpt-a1"),
      tools: [search],
    });
    expect(content).toBe("{}");
    expect(calls[0]?.url.href).toBe("https://api.openai.com/v1/responses");
    expect(calls[0]?.headers.get("authorization")).toBe("Bearer secret-key");
    const body = bodyOf(calls[0]) as Record<string, unknown>;
    expect(body).toMatchObject({
      input: [
        { role: "system", content: "Be brief." },
        { role: "user", content: "Hi" },
      ],
      temperature: 0.4,
      store: false,
      text: {
        format: { type: "json_schema", name: "customer_reply", strict: true },
      },
      tools: [{ type: "function", name: "search_products", strict: false }],
    });
    // It thinks within the same limit.
    expect(Number(body.max_output_tokens)).toBeGreaterThan(1000);
    expect(body).not.toHaveProperty("reasoning");
  });

  test("what it thought goes back along with its tool call", async () => {
    const output = [
      { type: "reasoning", id: "rs_1", encrypted_content: "xyz", summary: [] },
      {
        type: "message",
        phase: "commentary",
        content: [{ type: "output_text", text: "Let me look." }],
      },
      {
        type: "function_call",
        id: "fc_1",
        call_id: "c1",
        name: "search_products",
        arguments: '{"q":"M"}',
      },
    ];
    const calls = stubFetch(() => ({ status: "completed", output }));
    const first = await Ai.chat(openAi, { ...ask("gpt-a2"), tools: [search] });
    expect(first.toolCalls).toEqual([
      {
        id: "c1",
        type: "function",
        function: { name: "search_products", arguments: '{"q":"M"}' },
      },
    ]);
    await Ai.chat(openAi, {
      ...ask("gpt-a2"),
      messages: [
        { role: "user", content: "M?" },
        {
          role: "assistant",
          content: first.content,
          tool_calls: first.toolCalls,
          raw: first.raw,
        },
        { role: "tool", tool_call_id: "c1", content: "[]" },
      ],
    });
    expect((bodyOf(calls[1]) as { input: unknown[] }).input).toEqual([
      { role: "user", content: "M?" },
      ...output,
      { type: "function_call_output", call_id: "c1", output: "[]" },
    ]);
  });

  test("what it said on the way is no part of the answer", async () => {
    const said = (phase: string, text: string) => ({
      type: "message",
      phase,
      content: [{ type: "output_text", text }],
    });
    stubFetch(() => ({
      status: "completed",
      output: [
        said("commentary", "One moment."),
        said("final_answer", '{"verdict":"answer"}'),
      ],
    }));
    const { content } = await Ai.chat(openAi, ask("gpt-a3"));
    expect(content).toBe('{"verdict":"answer"}');
  });

  test("a model that thinks refuses a temperature, and is not sent one again", async () => {
    const calls = stubFetch(({ body }) =>
      "temperature" in (body as Record<string, unknown>)
        ? refuse(400, "Unsupported parameter: 'temperature' is not supported")
        : openAiSays({ content: "Yes" })
    );
    await Ai.chat(openAi, ask("gpt-a4"));
    await Ai.chat(openAi, ask("gpt-a4"));
    expect(calls).toHaveLength(3);
  });

  test("on a call it thinks as little as it can", async () => {
    const calls = stubFetch(({ body }) => {
      const { reasoning } = body as { reasoning?: { effort: string } };
      return reasoning?.effort === "low"
        ? openAiSays({ content: "Yes" })
        : refuse(
            400,
            `Unsupported value: '${reasoning?.effort}' for reasoning`
          );
    });
    await Ai.chat(openAi, { ...ask("gpt-a5"), thinking: "off" });
    expect(calls).toHaveLength(3);
  });

  const events = (...list: unknown[]) =>
    new Response(list.map((e) => `data: ${JSON.stringify(e)}\n\n`).join(""), {
      headers: { "content-type": "text/event-stream; charset=utf-8" },
    });
  const delta = (text: string) => ({
    type: "response.output_text.delta",
    delta: text,
  });

  test("is heard while it writes", async () => {
    const calls = stubFetch(() =>
      events(
        { type: "response.created", response: { status: "in_progress" } },
        delta("Halo"),
        delta(" kak"),
        {
          type: "response.completed",
          response: {
            ...openAiSays({ content: "Halo kak" }),
            usage: { input_tokens: 3, output_tokens: 2 },
          },
        }
      )
    );
    const heard: string[] = [];
    const answer = await Ai.chat(openAi, {
      ...ask("gpt-a6"),
      onText: (piece) => heard.push(piece),
    });
    expect(bodyOf(calls[0])).toMatchObject({ stream: true });
    expect(heard).toEqual(["Halo", " kak"]);
    expect(answer).toMatchObject({
      content: "Halo kak",
      finishReason: "stop",
      usage: { promptTokens: 3, completionTokens: 2 },
    });
  });

  test("an answer that breaks off is no answer", async () => {
    const hear = (model: string) =>
      Ai.chat(openAi, { ...ask(model), onText: () => {} }).then(
        () => "answered",
        Ai.describeError
      );
    stubFetch(() =>
      events(delta("Ha"), {
        type: "response.failed",
        response: {
          status: "failed",
          error: { code: "server_error", message: "Something went wrong" },
        },
      })
    );
    expect(await hear("gpt-a7")).toBe("OpenAI: Something went wrong");
    stubFetch(() => events(delta("Ha")));
    expect(await hear("gpt-a8")).toBe("OpenAI: Its answer broke off");
  });

  test("a gateway that passes on where to ask instead is asked there", async () => {
    const calls = stubFetch(({ url }) =>
      url.pathname.endsWith("/responses")
        ? openAiSays({ content: "Yes" })
        : refuse(
            400,
            "Function tools with reasoning_effort are not supported in /v1/chat/completions. Please use /v1/responses instead."
          )
    );
    const { content } = await Ai.chat(to("openai"), {
      ...ask("gpt-a9"),
      tools: [search],
    });
    expect(content).toBe("Yes");
    expect(calls.map(({ url }) => url.pathname)).toEqual([
      "/v1/chat/completions",
      "/v1/responses",
    ]);
  });

  test("a model for calls alone is not on the list for chats", async () => {
    stubFetch(() => ({
      data: ["gpt-live-1.2", "gpt-6.1-terra", "deliver-1"].map((id) => ({
        id,
      })),
    }));
    const { models } = await Ai.listModels(openAi);
    expect(models.map(({ id }) => id)).toEqual(["deliver-1", "gpt-6.1-terra"]);
  });
});

describe("Claude", () => {
  const claude = to("anthropic", "https://claude.test");
  const answers = (text: string) => ({
    id: "m",
    type: "message",
    role: "assistant",
    model: "claude",
    content: [{ type: "text", text }],
    stop_reason: "end_turn",
    usage: { input_tokens: 1, output_tokens: 1 },
  });

  test("is told not to think in the way its generation knows", async () => {
    // One whose name says nothing about it: found out, and remembered.
    const calls = stubFetch(({ body }) => {
      const { thinking, output_config } = body as Record<string, unknown>;
      const { type } = (thinking ?? {}) as { type?: string };
      if (type === "disabled") {
        return Response.json(
          {
            type: "error",
            error: {
              type: "invalid_request_error",
              message: "thinking.type: disabled is not supported",
            },
          },
          { status: 400 }
        );
      }
      return answers(`${type} ${JSON.stringify(output_config)}`);
    });
    const quickly = {
      ...ask("claude-older"),
      responseSchema: undefined,
      thinking: "off" as const,
      goesOn: true,
    };
    const { content } = await Ai.chat(claude, quickly);
    expect(content).toBe('between_tools {"effort":"low"}');
    await Ai.chat(claude, quickly);
    expect(calls).toHaveLength(3);
    expect(calls[2]?.body).toMatchObject({
      cache_control: { type: "ephemeral" },
    });
    // In a chat it is asked for nothing of the kind.
    await Ai.chat(claude, ask("claude-older"));
    expect(calls[3]?.body).not.toHaveProperty("thinking");
    expect(calls[3]?.body).not.toHaveProperty("cache_control");
  });

  const reply = (content: unknown[], stop_reason = "end_turn") => ({
    id: "msg_1",
    type: "message",
    role: "assistant",
    model: "claude",
    content,
    stop_reason,
    usage: { input_tokens: 5, output_tokens: 4 },
  });

  test("system apart, tools and schema in its own shape, no temperature", async () => {
    const thought = { type: "thinking", thinking: "", signature: "s" };
    const use = { type: "tool_use", id: "t1", name: "check_order", input: {} };
    const calls = stubFetch(() => reply([thought, use], "tool_use"));
    const first = await Ai.chat(claude, {
      ...ask("claude"),
      tools: [
        {
          type: "function",
          function: {
            name: "check_order",
            description: "Finds an order",
            parameters: { type: "object", properties: {} },
          },
        },
      ],
    });
    expect(first.toolCalls).toEqual([
      {
        id: "t1",
        type: "function",
        function: { name: "check_order", arguments: "{}" },
      },
    ]);
    const sent = bodyOf(calls[0]) as Record<string, unknown>;
    expect(calls[0]?.url.pathname).toBe("/v1/messages");
    expect(sent).toMatchObject({
      system: "Be brief.",
      messages: [{ role: "user", content: "Hi" }],
      tools: [{ name: "check_order", input_schema: { type: "object" } }],
      output_config: { format: { type: "json_schema" } },
    });
    expect(sent).not.toHaveProperty("temperature");

    await Ai.chat(claude, {
      ...ask("claude"),
      messages: [
        { role: "user", content: "Where is it?" },
        {
          role: "assistant",
          content: null,
          tool_calls: first.toolCalls,
          raw: first.raw,
        },
        { role: "tool", tool_call_id: "t1", content: "On its way" },
        { role: "tool", tool_call_id: "t2", content: "Paid" },
      ],
    });
    const { messages } = bodyOf(calls[1]) as { messages: unknown[] };
    // The signed thinking comes along, and both results share one turn.
    expect(messages[1]).toEqual({ role: "assistant", content: [thought, use] });
    expect(messages[2]).toMatchObject({
      role: "user",
      content: [{ tool_use_id: "t1" }, { tool_use_id: "t2" }],
    });
  });

  test("a refusal is an error, so a person takes the chat", async () => {
    stubFetch(() => reply([], "refusal"));
    const error = await Ai.chat(claude, ask("claude")).catch((e) => e);
    expect(Ai.describeError(error)).toBe("Claude: It declined to answer this");
  });

  test("a wrong key says so", async () => {
    stubFetch(() =>
      Response.json(
        {
          type: "error",
          error: { type: "authentication_error", message: "invalid x-api-key" },
        },
        { status: 401 }
      )
    );
    const error = await Ai.listModels(claude).catch((e) => e);
    expect(Ai.describeError(error)).toBe("Claude refused the API key");
  });
});

describe("what went wrong, in words", () => {
  test("nothing that looks like a key is passed on", () => {
    const error = new Ai.AiError("Bad value sk-proj-abcdef123456", 400, "groq");
    expect(Ai.describeError(error)).toBe("Groq: Bad value …");
  });
  test("an empty account is named", () => {
    const error = new Ai.AiError("quota", 429, "openai", "insufficient_quota");
    expect(Ai.describeError(error)).toBe("The OpenAI account is out of credit");
  });
});

describe("searching by words", () => {
  const passages = [
    "Q: Berapa lama pengiriman?\nA: Pengiriman 2 sampai 3 hari di Jawa.",
    "Q: Bisa tukar ukuran?\nA: Penukaran dalam 7 hari, tag masih terpasang.",
    "Q: Do you have a store?\nA: Yes, at Jl. Riau 41, Bandung.",
  ];
  const index = buildWordIndex(passages, (text) => text);
  const best = (query: string) => searchWords(index, query, 3)[0];

  test("finds a passage through a word's root", () => {
    expect(likeness("kirim", "pengiriman")).toBeGreaterThan(0.5);
    expect(best("kirim ke surabaya berapa hari kak?")?.item).toBe(passages[0]);
    expect(best("mau tukar size dong")?.item).toBe(passages[1]);
    expect(best("where is your store")?.item).toBe(passages[2]);
  });

  test("scores between 0 and 1, and nothing for a stranger", () => {
    const top = best("Do you have a store?");
    expect(top?.score).toBeCloseTo(1);
    expect(searchWords(index, "crypto giveaway", 3)).toEqual([]);
    expect(searchWords(index, "??", 3)).toEqual([]);
  });
});

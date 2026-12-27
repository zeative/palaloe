import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import {
  type TCallLine,
  type TVoiceProvider,
  VOICE_PROVIDERS,
} from "@palaloe/contracts";
import { chat } from "$pkg/ai";
import * as Voice from "$pkg/voice";
import { toWav } from "$pkg/voice/pcm";
import { Sentences, toSay } from "$pkg/voice/sentences";
import { fakeVoices, MS_A_CHARACTER } from "../fake-voices";
import { stubFetch } from "../stub-fetch";

let fake: ReturnType<typeof fakeVoices>;
beforeAll(() => {
  fake = fakeVoices();
});
afterAll(() => fake.stop());

const until = async (is: () => boolean) => {
  for (let i = 0; i < 200 && !is(); i++) await Bun.sleep(10);
  expect(is()).toBe(true);
};
const connection = (provider: TVoiceProvider, apiKey = "key") => ({
  provider,
  baseUrl: fake.url,
  apiKey,
});

test("what is written becomes sentences while it is being written", () => {
  const sentences = new Sentences();
  const done = "Ada kak. Harganya Rp1.250.000 ya, untuk no. 5. Mau yang mana"
    .split("")
    .flatMap((letter) => sentences.add(letter));
  expect(done).toEqual(["Ada kak. Harganya Rp1.250.000 ya, untuk no. 5."]);
  expect(sentences.rest()).toEqual(["Mau yang mana"]);
  expect(sentences.rest()).toEqual([]);
  const long = sentences.add("kata ".repeat(120));
  expect(long.length).toBeGreaterThan(1);
  expect(long.every((one) => one.length <= 240)).toBe(true);
});

test("nobody reads stars and links out loud", () => {
  expect(toSay("*Kemeja* 😊 ada, [lihat](https://a.b/c) https://a.b")).toBe(
    "Kemeja ada, lihat"
  );
});

test("an answer in pieces is the same as a whole one", async () => {
  fake.answer({ tool: "find", args: '{"q":"linen shirt"}', text: "Wait. " });
  const heard: string[] = [];
  const result = await chat(
    { provider: "openai", baseUrl: fake.url, apiKey: "key" },
    {
      model: "m",
      messages: [{ role: "user", content: "hi" }],
      maxTokens: 10,
      onText: (piece) => heard.push(piece),
    }
  );
  expect(heard.join("")).toBe("Wait. ");
  expect(result).toMatchObject({
    content: "Wait. ",
    finishReason: "tool_calls",
    toolCalls: [
      {
        id: "call_1",
        function: { name: "find", arguments: '{"q":"linen shirt"}' },
      },
    ],
  });
  expect(fake.asked.at(-1)).toMatchObject({ stream: true });
});

test("Claude is heard while it writes, too", async () => {
  const events = [
    {
      type: "message_start",
      message: {
        id: "m",
        type: "message",
        role: "assistant",
        model: "claude-x",
        content: [],
        stop_reason: null,
        usage: { input_tokens: 3, output_tokens: 0 },
      },
    },
    {
      type: "content_block_start",
      index: 0,
      content_block: { type: "text", text: "" },
    },
    ...["Sebentar ", "ya kak."].map((text) => ({
      type: "content_block_delta",
      index: 0,
      delta: { type: "text_delta", text },
    })),
    { type: "content_block_stop", index: 0 },
    {
      type: "content_block_start",
      index: 1,
      content_block: { type: "tool_use", id: "t1", name: "find", input: {} },
    },
    {
      type: "content_block_delta",
      index: 1,
      delta: { type: "input_json_delta", partial_json: '{"q":"biru"}' },
    },
    { type: "content_block_stop", index: 1 },
    {
      type: "message_delta",
      delta: { stop_reason: "tool_use" },
      usage: { output_tokens: 9 },
    },
    { type: "message_stop" },
  ];
  const calls = stubFetch(
    () =>
      new Response(
        events
          .map((one) => `event: ${one.type}\ndata: ${JSON.stringify(one)}\n\n`)
          .join(""),
        { headers: { "Content-Type": "text/event-stream" } }
      )
  );
  const heard: string[] = [];
  const result = await chat(
    { provider: "anthropic", baseUrl: "https://claude.test", apiKey: "key" },
    {
      model: "claude-x",
      messages: [{ role: "user", content: "yang biru?" }],
      maxTokens: 10,
      onText: (piece) => heard.push(piece),
    }
  );
  expect(calls[0]?.body).toMatchObject({ stream: true });
  expect(heard).toEqual(["Sebentar ", "ya kak."]);
  expect(result.content).toBe("Sebentar ya kak.");
  expect(result.toolCalls).toEqual([
    {
      id: "t1",
      type: "function",
      function: { name: "find", arguments: '{"q":"biru"}' },
    },
  ]);
});

/** A call, with a line that plays at the pace of `pending`. */
async function call(provider: TVoiceProvider, voice: string | null = "v1") {
  const lines: TCallLine[] = [];
  const ran: string[] = [];
  const state = { ms: 0, pending: 0, lost: null as string | null };
  const open = await Voice.open(
    {
      to: connection(provider),
      voice,
      brain: {
        to: { provider: "openai", baseUrl: fake.url, apiKey: "key" },
        model: "m",
      },
    },
    {
      instructions: "You are on the phone",
      opening: "Greet them",
      language: "id",
      tools: [],
    },
    {
      speak: (pcm) => {
        state.ms += pcm.length / 16;
      },
      interrupted: () => state.pending,
      said: (line) => lines.push(line),
      run: async (name, args) => {
        ran.push(`${name} ${args}`);
        return '{"found":true}';
      },
      lost: (reason) => {
        state.lost = reason;
      },
    }
  );
  return { lines, ran, state, open };
}

describe.each([...VOICE_PROVIDERS])("a call through %s", (provider) => {
  test("greets, hears, looks something up and answers", async () => {
    fake.said.length = 0;
    fake.asked.length = 0;
    fake.answer(
      "Halo, dengan toko. Ada yang bisa dibantu?",
      { tool: "search", args: '{"q":"biru"}', text: "Sebentar ya kak." },
      "Ada kak, tinggal dua."
    );
    const { lines, ran, state, open } = await call(provider);
    await until(() => lines.length === 1);
    expect(state.ms).toBeCloseTo(
      fake.said.reduce((sum, { text }) => sum + text.length, 0) *
        MS_A_CHARACTER,
      -1
    );
    const before = fake.frames;
    open.hear(new Int16Array(960));
    await until(() => fake.frames === before + 1);

    fake.hear(null);
    fake.hear("yang biru ada?");
    await until(() => lines.length === 4);
    expect(lines).toEqual([
      { who: "us", text: "Halo, dengan toko. Ada yang bisa dibantu?" },
      { who: "customer", text: "yang biru ada?" },
      { who: "us", text: "Sebentar ya kak." },
      { who: "us", text: "Ada kak, tinggal dua." },
    ]);
    expect(ran).toEqual(['search {"q":"biru"}']);
    expect(fake.said.map(({ text }) => text)).toEqual([
      "Halo, dengan toko.",
      "Ada yang bisa dibantu?",
      "Sebentar ya kak.",
      "Ada kak, tinggal dua.",
    ]);
    // The lookup and what came of it are in the next question.
    const { messages } = fake.asked.at(-1) as {
      messages: { role: string; content: string }[];
    };
    expect(messages.map(({ role }) => role)).toEqual([
      "system",
      "user",
      "assistant",
      "user",
      "assistant",
      "tool",
    ]);
    open.close();
    await until(() => fake.listening === 0);
    expect(state.lost).toBeNull();
  });
});

test("whoever is spoken over knows how much of it was heard", async () => {
  fake.answer("Kami buka jam sembilan. Hari Minggu libur.", "Baik kak.");
  const { lines, state, open } = await call("deepgram");
  await until(() => lines.length === 1);
  // The first sentence was played, the second was waiting.
  state.pending = "Hari Minggu libur.".length * MS_A_CHARACTER;
  fake.hear(null);
  fake.hear("oke makasih");
  await until(() => lines.length === 3);
  const { messages } = fake.asked.at(-1) as {
    messages: { role: string; content: string }[];
  };
  expect(messages.at(-2)?.content).toBe("Kami buka jam sembilan.…");
  expect(messages.at(-1)).toEqual({ role: "user", content: "oke makasih" });
  open.close();
});

test("a cough does not leave them without an answer", async () => {
  fake.answer("Halo kak, selamat siang.", "Ada, kak, yang ini.");
  const { lines, open } = await call("cartesia");
  await until(() => lines.length === 1);
  fake.hear("ada stok?");
  fake.hear(null);
  fake.hear("");
  await until(() => lines.length >= 3);
  expect(lines.at(-1)?.who).toBe("us");
  open.close();
});

test("a voice of its own is found for whoever chose none", async () => {
  fake.said.length = 0;
  fake.answer("Halo kak, selamat datang.");
  const { lines, open } = await call("elevenlabs", null);
  await until(() => lines.length === 1);
  // Theirs that speaks the shop's language goes before the others.
  expect(fake.said[0]?.body).toMatchObject({
    voice: "putri",
    model_id: "eleven_v4_turbo",
  });
  open.close();
});

test("the voices of each, in words", async () => {
  const all = Object.fromEntries(
    await Promise.all(
      VOICE_PROVIDERS.map(async (provider) => [
        provider,
        await Voice.voices(connection(provider), "id"),
      ])
    )
  );
  expect(all).toEqual({
    elevenlabs: [
      { id: "putri", name: "Putri", about: "Yours, Female, Indonesian" },
      { id: "rachel", name: "Rachel", about: "Female, American, English" },
    ],
    cartesia: [{ id: "siti", name: "Siti", about: "Female, Indonesian" }],
    deepgram: [
      {
        id: "flux-alexis-en",
        name: "Alexis",
        about: "Female, American, English",
      },
    ],
    inworld: [
      { id: "Ashley", name: "Ashley", about: "Female, American English" },
    ],
  });
});

test("a key that is refused says so", async () => {
  await expect(
    Voice.check(connection("elevenlabs", "wrong"))
  ).rejects.toMatchObject({ message: "Invalid API key", keyRefused: true });
});

test("a recording as text", async () => {
  const recording = {
    bytes: new Uint8Array(12),
    mimeType: "audio/ogg; codecs=opus",
  };
  const heard = (provider: TVoiceProvider) =>
    Voice.write(connection(provider), recording);
  expect(await heard("elevenlabs")).toBe("scribe_v3 voice.ogg 12");
  expect(await heard("deepgram")).toBe("ada yang biru kak");
  expect(await heard("inworld")).toBe("halo");
  await expect(heard("cartesia")).rejects.toThrow("It cannot hear");
});

test("one sentence as a file", async () => {
  const sound = await Voice.say(connection("inworld"), "Ashley", {
    text: "Halo kak",
    language: "id",
  });
  expect(sound.length).toBe(8 * MS_A_CHARACTER * 16);
  const file = Buffer.from(toWav(sound));
  expect(file.toString("latin1", 0, 4)).toBe("RIFF");
  expect(file.readUInt32LE(24)).toBe(16_000);
  expect(file.readUInt32LE(40)).toBe(sound.byteLength);
});

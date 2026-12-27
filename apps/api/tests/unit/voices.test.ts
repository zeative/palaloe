import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import {
  DEFAULT_CALL_SETTINGS,
  HEARS_EARLY,
  type TCallLine,
  type TCallSettings,
  type TVoiceProvider,
  VOICE_PROVIDERS,
} from "@palaloe/contracts";
import { languageOf, languagesOf } from "$modules/crm/call-language";
import { chat } from "$pkg/ai";
import * as Voice from "$pkg/voice";
import { isEcho, isNoise, isStopping, withoutEcho } from "$pkg/voice/overheard";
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

test("the first words do not wait for the end of the sentence", () => {
  const first = new Sentences(true);
  const all =
    "Halo kak, terima kasih sudah menelepon, ada yang bisa dibantu? Oke, siap ya kak, sip."
      .split("")
      .flatMap((letter) => first.add(letter));
  expect([...all, ...first.rest()]).toEqual([
    "Halo kak, terima kasih sudah menelepon,",
    "ada yang bisa dibantu?",
    "Oke, siap ya kak, sip.",
  ]);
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

const BRAIN = {
  to: { provider: "openai", baseUrl: "", apiKey: "key" },
  model: "m",
} as const;
const speakingOf = (
  provider: TVoiceProvider,
  how: Partial<TCallSettings> = {},
  voice: string | null = "v1"
): Voice.TSpeaking => ({
  to: connection(provider),
  voice,
  brain: { ...BRAIN, to: { ...BRAIN.to, baseUrl: fake.url } },
  ear: null,
  how: { ...DEFAULT_CALL_SETTINGS, ...how },
});

/** A call, with a line that plays at the pace of `pending`. */
async function call(
  provider: TVoiceProvider,
  voice: string | null = "v1",
  how: Partial<TCallSettings> = {},
  more: { greeting?: string; ear?: Voice.TSpeaking["ear"] } = {}
) {
  const lines: TCallLine[] = [];
  const ran: string[] = [];
  const state = {
    ms: 0,
    pending: 0,
    isHeld: false,
    stops: 0,
    lost: null as string | null,
  };
  const open = await Voice.open(
    { ...speakingOf(provider, how, voice), ear: more.ear ?? null },
    {
      instructions: "You are on the phone",
      opening: "Greet them",
      greeting: more.greeting,
      language: "id",
      hears: ["id", "en"],
      tools: [],
    },
    {
      speak: (pcm) => {
        state.ms += pcm.length / 16;
      },
      interrupted: () => {
        const { pending } = state;
        if (pending > 0) state.stops++;
        state.pending = 0;
        return pending;
      },
      left: () => state.pending,
      hold: (isHeld) => {
        state.isHeld = isHeld;
      },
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

    fake.overhear("yang");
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

/** What was asked of the model last, as roles and words. */
const lastAsked = () =>
  (
    fake.asked.at(-1) as { messages: { role: string; content: string }[] }
  ).messages.map(({ role, content }) => `${role}: ${content}`);

describe.each([...HEARS_EARLY])("%s, before they are done", (provider) => {
  test("it thinks already, and says nothing until they are", async () => {
    fake.said.length = 0;
    fake.answer("Halo kak, selamat siang.", "Ada kak, tinggal dua.");
    const { lines, state, open } = await call(provider);
    await until(() => lines.length === 1);
    const { ms } = state;
    fake.overhear("yang biru");
    fake.suppose("Yang biru ada?");
    // Some write the same words down once more before they are sure.
    fake.suppose(null);
    await until(() => fake.said.length === 2);
    await Bun.sleep(50);
    // Thought of and spoken into a drawer.
    expect(state.ms).toBe(ms);
    expect(lines.length).toBe(1);
    const asked = fake.asked.length;
    fake.hear("yang biru, ada?");
    await until(() => lines.length === 3);
    expect(state.ms).toBeGreaterThan(ms);
    expect(fake.asked.length).toBe(asked);
    open.close();
  });

  test("what was thought too early is forgotten", async () => {
    fake.answer(
      "Halo kak, selamat siang.",
      "Ada kak, warna apa?",
      "Yang biru tinggal dua."
    );
    const { lines, state, open } = await call(provider);
    await until(() => lines.length === 1);
    const { ms } = state;
    fake.overhear("ada");
    fake.suppose("ada stok");
    await until(() => lastAsked().at(-1) === "user: ada stok");
    fake.suppose(null);
    fake.suppose("ada stok yang biru");
    fake.hear("ada stok yang biru?");
    await until(() => lines.length === 3);
    expect(lastAsked()).toEqual([
      "system: You are on the phone",
      "user: (Greet them)",
      "assistant: Halo kak, selamat siang.",
      "user: ada stok yang biru",
    ]);
    expect(lines.at(-1)?.text).toBe("Yang biru tinggal dua.");
    expect(state.ms - ms).toBe(
      "Yang biru tinggal dua.".length * MS_A_CHARACTER
    );
    open.close();
  });
});

test("another one can do the hearing", async () => {
  fake.answer("Halo kak, selamat siang.", "Ada kak.");
  const { lines, open } = await call(
    "elevenlabs",
    "v1",
    { pause: "long" },
    {
      ear: { to: connection("deepgram"), model: "flux-general-multi-v1.5" },
    }
  );
  await until(() => lines.length === 1);
  const query = new URLSearchParams(fake.ears.deepgram);
  expect(query.getAll("language_hint")).toEqual(["id", "en"]);
  expect(query.get("model")).toBe("flux-general-multi-v1.5");
  expect(query.get("eot_threshold")).toBe("0.85");
  fake.hear("ada stok?");
  await until(() => lines.length === 3);
  open.close();
});

test("the owner's own words come first, and no model is asked for them", async () => {
  fake.said.length = 0;
  const asked = fake.asked.length;
  fake.answer("Buka sampai jam sembilan.");
  const greeting = "Halo, ini Vera dari toko.";
  const { lines, open } = await call("cartesia", "v1", {}, { greeting });
  await until(() => lines.length === 1);
  expect(lines).toEqual([{ who: "us", text: greeting }]);
  expect(fake.asked.length).toBe(asked);
  fake.hear("buka sampai jam berapa?");
  await until(() => lines.length === 3);
  expect(lastAsked()).toEqual([
    "system: You are on the phone",
    "user: (Greet them)",
    `assistant: ${greeting}`,
    "user: buka sampai jam berapa?",
  ]);
  open.close();
});

test("how it speaks is as it was set", async () => {
  fake.said.length = 0;
  const how: Partial<TCallSettings> = {
    speech: {
      elevenlabs: "eleven_flash_v2_5",
      cartesia: "sonic-3.5",
      inworld: "inworld-tts-2-flash",
    },
    speed: 1.1,
    tone: { stability: 0.9, similarity: 0.8, style: 0.2 },
  };
  for (const provider of VOICE_PROVIDERS) {
    await Voice.say(
      connection(provider),
      "v1",
      { text: "Halo kak", language: "id" },
      { ...DEFAULT_CALL_SETTINGS, ...how }
    );
  }
  const bodies = Object.fromEntries(
    fake.said.map(({ who, body }) => [who, body])
  );
  expect(bodies).toMatchObject({
    elevenlabs: {
      model_id: "eleven_flash_v2_5",
      language_code: "id",
      voice_settings: {
        speed: 1.1,
        stability: 0.9,
        similarity_boost: 0.8,
        style: 0.2,
      },
    },
    cartesia: { model_id: "sonic-3.5", generation_config: { speed: 1.1 } },
    inworld: {
      modelId: "inworld-tts-2-flash",
      deliveryMode: "STABLE",
      audioConfig: { speakingRate: 1.1 },
    },
  });
  // Nothing set: the voice is as its owner made it.
  await Voice.say(
    connection("elevenlabs"),
    "v1",
    { text: "Halo kak", language: "id" },
    DEFAULT_CALL_SETTINGS
  );
  expect(fake.said.at(-1)?.body).not.toHaveProperty("voice_settings");
});

test("every ear is told the language and the patience", async () => {
  for (const provider of VOICE_PROVIDERS) {
    fake.answer("Halo kak, selamat siang.");
    const { open } = await call(provider, "v1", { pause: "short" });
    // This one is told in its first message.
    if (provider === "inworld") {
      await until(() => fake.ears.inworld?.startsWith("{") === true);
    }
    open.close();
  }
  const live = new URLSearchParams(fake.ears.elevenlabs);
  expect(Object.fromEntries(live)).toMatchObject({
    model_id: "scribe_v3_live",
    language_code: "id",
    secondary_languages: "en",
    filter_background_audio: "true",
    end_of_turn_silence_ms: "100",
    eager_end_of_turn_threshold: "0.5",
  });
  expect(new URLSearchParams(fake.ears.deepgram).get("model")).toBe(
    "flux-general-multi-v1.5"
  );
  expect(
    new URLSearchParams(fake.ears.cartesia).getAll("language_hint")
  ).toEqual(["id", "en"]);
  expect(JSON.parse(fake.ears.inworld ?? "{}")).toMatchObject({
    language: "id",
    endOfTurnConfidenceThreshold: 0.25,
  });
});

test("the models to speak with, the quick ones first", async () => {
  expect(await Voice.speech(connection("elevenlabs"))).toEqual([
    { id: "eleven_v4_turbo", name: "Eleven v4 Turbo", isQuick: true },
    { id: "eleven_flash_v2_5", name: "Eleven Flash v2.5", isQuick: true },
    { id: "eleven_v4", name: "Eleven v4" },
  ]);
  expect(await Voice.speech(connection("deepgram"))).toEqual([]);
});

test("a trial asks out loud and times the answer", async () => {
  fake.answer("Sampai jam sembilan malam kak.");
  const trial = Voice.trial(
    speakingOf("elevenlabs"),
    { instructions: "x", language: "id", hears: ["id"], tools: [] },
    "Buka?"
  );
  // The question is half a second of sound, and then it is quiet.
  await until(() => fake.listening === 1);
  await Bun.sleep(700);
  fake.hear("buka?");
  const { heard, answered, ms } = await trial;
  expect({ heard, answered }).toEqual({
    heard: "buka?",
    answered: "Sampai jam sembilan malam kak.",
  });
  expect(ms.total).toBeGreaterThan(100);
  expect(ms.total).toBeLessThan(1000);
  expect(ms.parts?.hear).toBeGreaterThan(100);
  await until(() => fake.listening === 0);
});

test("the language of a call", () => {
  expect(languageOf("6281234567890")).toBe("id");
  expect(languageOf("+351 912 345 678")).toBe("pt");
  expect(languageOf("12025550123")).toBeNull();
  const phone = "6281234567890";
  const auto = { language: "auto" } as const;
  expect(languagesOf(auto, { agent: null, phone })).toEqual({
    language: "id",
    hears: ["id", "en"],
  });
  // An agent that speaks English still hears where they are from.
  expect(languagesOf(auto, { agent: "en", phone })).toEqual({
    language: "en",
    hears: ["id", "en"],
  });
  expect(languagesOf({ language: "ms" }, { agent: "en", phone })).toEqual({
    language: "ms",
    hears: ["ms"],
  });
});

test("whoever is spoken over knows how much of it was heard", async () => {
  fake.answer("Kami buka jam sembilan. Hari Minggu libur.", "Baik kak.");
  const { lines, state, open } = await call("deepgram");
  await until(() => lines.length === 1);
  // The first sentence was played, the second was waiting.
  state.pending = "Hari Minggu libur.".length * MS_A_CHARACTER;
  fake.overhear("tunggu dulu");
  await until(() => state.isHeld);
  // Only silent so far: it may have been nothing.
  expect(state.stops).toBe(0);
  fake.hear("tunggu dulu, hari ini buka?");
  await until(() => lines.length === 3);
  expect(state).toMatchObject({ stops: 1, isHeld: false });
  expect(lastAsked().slice(-2)).toEqual([
    "assistant: Kami buka jam sembilan.…",
    "user: tunggu dulu, hari ini buka?",
  ]);
  open.close();
});

describe("what does not stop it", () => {
  const ANSWER = "Kami buka dari jam sembilan pagi. Hari Minggu libur ya kak.";
  /** On the phone, with the second sentence still to be said. */
  async function speaking(how: Partial<TCallSettings> = {}, left = 2_600) {
    fake.answer(ANSWER, "Ada kak, tinggal dua.");
    const on = await call("elevenlabs", "v1", { isEarly: false, ...how });
    await until(() => on.lines.length === 1);
    on.state.pending = left;
    return on;
  }

  test.each([
    ["a cough", "(coughs)"],
    ["a hum", "Hmm."],
    ["a nod", "Iya, iya kak."],
    ["a nod in English", "Okay, right."],
    ["its own voice from a speaker", "jam sembilan pagi hari Minggu"],
  ])("%s", async (_what, words) => {
    const asked = fake.asked.length;
    const { lines, state, open } = await speaking();
    fake.overhear(words);
    fake.hear(words);
    await Bun.sleep(40);
    expect(state).toMatchObject({ stops: 0, isHeld: false, pending: 2_600 });
    expect(lines).toHaveLength(1);
    expect(fake.asked.length).toBe(asked + 1);
    open.close();
  });

  test("words that lead to nothing: it goes on where it was", async () => {
    const { state, open } = await speaking();
    fake.overhear("yang biru");
    await until(() => state.isHeld);
    fake.hear("");
    await until(() => !state.isHeld);
    expect(state).toMatchObject({ stops: 0, pending: 2_600 });
    open.close();
  });

  test("one word over it: the sentence is finished, and then it answers", async () => {
    const { lines, state, open } = await speaking({}, 150);
    fake.overhear("besok");
    fake.hear("besok?");
    await Bun.sleep(60);
    expect(state).toMatchObject({ stops: 0, isHeld: false });
    expect(lines).toHaveLength(1);
    state.pending = 0;
    await until(() => lines.length === 3);
    expect(lines[1]).toEqual({ who: "customer", text: "besok?" });
    open.close();
  });

  test("an iya at the very end is the answer to what it asked", async () => {
    const { lines, state, open } = await speaking({}, 80);
    fake.hear("iya");
    state.pending = 0;
    await until(() => lines.length === 3);
    expect(lines[1]?.text).toBe("iya");
    open.close();
  });

  test("anything, when the owner wants it to finish", async () => {
    const { lines, state, open } = await speaking({ interrupt: "never" }, 120);
    fake.overhear("tunggu dulu kak");
    fake.hear("tunggu dulu kak");
    await Bun.sleep(50);
    expect(state).toMatchObject({ stops: 0, isHeld: false });
    state.pending = 0;
    await until(() => lines.length === 3);
    open.close();
  });

  test("one word is enough when it should stop easily, or when it means stop", async () => {
    for (const [interrupt, word] of [
      ["easily", "besok"],
      ["normal", "stop"],
    ] as const) {
      const { state, open } = await speaking({ interrupt });
      fake.overhear(word);
      await until(() => state.isHeld);
      open.close();
    }
  });

  test("a nod while it thinks does not make it think again", async () => {
    fake.answer("Halo kak, selamat siang.", "Ada kak, tinggal dua.");
    const { lines, open } = await call("deepgram", "v1", { isEarly: false });
    await until(() => lines.length === 1);
    const asked = fake.asked.length;
    fake.hear("ada yang biru?");
    fake.hear("iya");
    await until(() => lines.length === 3);
    expect(fake.asked.length).toBe(asked + 1);
    open.close();
  });
});

test("words over words, one by one", () => {
  const saying = "Yang biru tinggal dua kak, harganya seratus ribu.";
  const stops = (text: string, how: "easily" | "normal" = "normal") =>
    isStopping(text, saying, how);
  expect(stops("iya kak")).toBe(false);
  expect(stops("iya kak tapi")).toBe(false);
  expect(stops("iya kak tapi kemahalan")).toBe(true);
  expect(stops("biru tinggal dua")).toBe(false);
  expect(stops("biru tinggal dua ukuran apa")).toBe(true);
  expect(stops("bentar")).toBe(true);
  expect(stops("[music]", "easily")).toBe(false);
  expect(isEcho("biru tinggal tua kak", saying)).toBe(true);
  expect(isEcho("yang biru dua kak harga seratus", saying)).toBe(true);
  expect(isEcho("kalau yang biru harganya berapa", saying)).toBe(false);
  expect(
    withoutEcho("Yang biru tinggal dua, kak. Oh, kalau yang hitam?", saying)
  ).toBe("Oh, kalau yang hitam?");
  expect(withoutEcho("Kalau yang hitam?", saying)).toBe("Kalau yang hitam?");
  // Another language's letters are words too.
  expect(isNoise("ありがとう")).toBe(false);
  expect(isNoise("… (laughs) hmm")).toBe(true);
});

test("a cough does not leave them without an answer", async () => {
  fake.answer("Halo kak, selamat siang.", "Ada, kak, yang ini.");
  const { lines, open } = await call("cartesia", "v1", { isEarly: false });
  await until(() => lines.length === 1);
  fake.hear("ada stok?");
  fake.overhear("ada stok");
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
  const sound = await Voice.say(
    connection("inworld"),
    "Ashley",
    { text: "Halo kak", language: "id" },
    DEFAULT_CALL_SETTINGS
  );
  expect(sound.length).toBe(8 * MS_A_CHARACTER * 16);
  const file = Buffer.from(toWav(sound));
  expect(file.toString("latin1", 0, 4)).toBe("RIFF");
  expect(file.readUInt32LE(24)).toBe(16_000);
  expect(file.readUInt32LE(40)).toBe(sound.byteLength);
});

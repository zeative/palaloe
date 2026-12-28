import { beforeEach, describe, expect, test } from "bun:test";
import {
  apiUrl,
  BRAND_PICTURE_MAX_BYTES,
  DEFAULT_APPEARANCE,
  DEFAULT_CALL_SETTINGS,
  type TAiProviders,
  type TAppearance,
  type TCrmKnowledgeFound,
  type TCrmKnowledgeRead,
  type TCrmOverview,
  type TPage,
  type TVoiceList,
  type TVoiceModels,
} from "@palaloe/contracts";
import * as Providers from "$modules/crm/ai-providers.service";
import * as KnowledgeIndexer from "$modules/crm/knowledge.indexer";
import { prisma } from "$pkg/prisma";
import { fakeMailServer } from "../fake-mail-server";
import { openAiSays, stubFetch } from "../stub-fetch";
import {
  addPerson,
  app,
  as,
  receiveWhatsapp,
  signIn,
  useDatabase,
} from "./harness";

useDatabase();

let owner: ReturnType<typeof as>;
let admin: ReturnType<typeof as>;
beforeEach(async () => {
  Providers.forget();
  await addPerson("OWNER", "maya@shop.test");
  await addPerson("ADMIN", "dimas@shop.test");
  owner = (await signIn("maya@shop.test")).call;
  admin = (await signIn("dimas@shop.test")).call;
});

const { crm, appearance } = apiUrl;

describe("connecting an AI provider in the app", () => {
  const KEY = "sk-ant-very-secret-1234";
  const claude = () =>
    stubFetch(({ url }) => {
      if (url.pathname !== "/v1/models") throw new Error(url.href);
      return {
        data: [{ id: "claude-x", display_name: "Claude X", type: "model" }],
        has_more: false,
      };
    });

  test("the key is checked, locked away, and never shown again", async () => {
    claude();
    const { status, body } = await owner<TAiProviders>(
      "PUT",
      crm.aiProviderById("anthropic"),
      { key: KEY }
    );
    expect(status).toBe(200);
    expect(JSON.stringify(body)).not.toContain(KEY);
    const mine = body.content?.connections.find((c) => c.id === "anthropic");
    expect(mine).toMatchObject({
      source: "app",
      keyHint: "1234",
      models: [{ id: "claude-x", name: "Claude X" }],
      problem: null,
    });
    const row = await prisma.crmAiProvider.findFirstOrThrow();
    expect(row.encryptedKey).not.toContain(KEY);

    await owner("PUT", crm.aiConfig, { defaultModel: "anthropic:claude-x" });
    expect((await Providers.resolve(null))?.to.apiKey).toBe(KEY);
    // An agent whose provider is gone answers with the default.
    expect((await Providers.resolve("groq:llama"))?.model).toBe("claude-x");
  });

  test("a key the provider refuses is not stored", async () => {
    stubFetch(() =>
      Response.json({ error: { message: "no" } }, { status: 401 })
    );
    const { status, body } = await owner("PUT", crm.aiProviderById("groq"), {
      key: "gsk_wrong",
    });
    expect(status).toBe(422);
    expect(body.message).toBe("Groq refused the API key");
    expect(await prisma.crmAiProvider.count()).toBe(0);
  });

  test("only the owner adds or removes one; the team sees which", async () => {
    for (const [method, path, body] of [
      ["PUT", crm.aiProviderById("groq"), { key: "x" }],
      ["DELETE", crm.aiProviderById("openai"), undefined],
    ] as const) {
      expect((await admin(method, path, body)).status).toBe(403);
    }
    const { content } = await admin<TAiProviders>("GET", crm.aiProviders);
    // From the environment of the tests. How the key ends is the owner's.
    expect(content.connections).toMatchObject([
      { id: "openai", source: "server", keyHint: null },
    ]);
    const { content: whole } = await owner<TAiProviders>(
      "GET",
      crm.aiProviders
    );
    expect(whole.connections[0]?.keyHint).toBe("-key");
    expect(content).toMatchObject({
      ready: true,
      search: { choice: "auto", model: "openai:text-embedding-3-small" },
    });
  });

  test("a stored key does not follow a new address", async () => {
    const calls = stubFetch(() => ({ data: [{ id: "llama" }] }));
    const own = crm.aiProviderById("custom");
    await owner("PUT", own, {
      baseUrl: "http://one.test/v1",
      key: "k1-secret",
    });
    await owner("PUT", own, { baseUrl: "http://one.test/v1" });
    expect(calls[1]?.headers.get("authorization")).toBe("Bearer k1-secret");
    await owner("PUT", own, { baseUrl: "http://two.test/v1" });
    expect(calls[2]?.url.host).toBe("two.test");
    expect(calls[2]?.headers.get("authorization")).toBeNull();
  });

  test("taking it out clears what ran on it", async () => {
    stubFetch(() => ({ data: [{ id: "g1" }] }));
    await owner("PUT", crm.aiProviderById("groq"), { key: "gsk_1234567" });
    await owner("PUT", crm.aiConfig, { defaultModel: "groq:g1" });
    await owner("POST", crm.aiAgents, {
      name: "Night",
      systemPrompt: "Be kind",
      modelOverride: "groq:g1",
    });
    expect((await owner("DELETE", crm.aiProviderById("groq"))).status).toBe(
      200
    );
    const { entries } = (
      await owner<TPage<{ modelOverride: string | null }>>("GET", crm.aiAgents)
    ).content;
    expect(entries[0]?.modelOverride).toBeNull();
    // Back to the one in the environment, which cannot be removed here.
    expect((await Providers.resolve(null))?.to.provider).toBe("openai");
    expect((await owner("DELETE", crm.aiProviderById("openai"))).status).toBe(
      409
    );
  });
});

describe("a voice for the phone", () => {
  const voices = () =>
    stubFetch(({ url }) => {
      if (url.pathname.startsWith("/v1/text-to-speech/"))
        return new Response(new Uint8Array(3200));
      if (url.pathname !== "/v2/voices") throw new Error(url.href);
      return {
        voices: [
          { voice_id: "v-en", name: "Rachel", labels: { language: "en" } },
          { voice_id: "v-id", name: "Putri", labels: { language: "id" } },
        ],
        has_more: false,
      };
    });
  const connect = () =>
    owner<TAiProviders>("PUT", crm.aiProviderById("elevenlabs"), {
      key: "sk_voice_secret_9876",
    });

  test("speaks once it is connected, and is no model to answer with", async () => {
    // What speaks and thinks by itself does it until then.
    const before = await owner<TAiProviders>("GET", crm.aiProviders);
    expect(before.content.voice).toMatchObject({
      connections: [],
      choice: "auto",
      now: { speaker: "openai", voice: null },
      canRead: true,
    });
    const calls = voices();
    const { status, body, content } = await connect();
    expect(status).toBe(200);
    expect(JSON.stringify(body)).not.toContain("sk_voice");
    expect(calls[0]?.headers.get("xi-api-key")).toBe("sk_voice_secret_9876");
    expect(content.connections.map(({ id }) => id)).toEqual(["openai"]);
    expect(content.voice).toMatchObject({
      connections: [{ id: "elevenlabs", keyHint: "9876", problem: null }],
      now: { speaker: "elevenlabs", voice: null },
    });
    // The chat's own model does the thinking.
    const speaking = await Providers.speaking();
    expect(speaking?.brain?.to.provider).toBe("openai");
  });

  test("one is chosen after hearing it, by who may change the AI", async () => {
    voices();
    await connect();
    await owner("POST", crm.aiAgents, {
      name: "Toko",
      systemPrompt: "Ramah",
      language: "id",
    });
    const { content } = await owner<TVoiceList[]>("GET", crm.aiVoices);
    expect(content[0]).toEqual({
      speaker: "elevenlabs",
      voices: [
        { id: "v-id", name: "Putri", about: "Indonesian" },
        { id: "v-en", name: "Rachel", about: "English" },
      ],
      problem: null,
    });
    expect(content[1]?.speaker).toBe("openai");
    expect(content[1]?.voices[0]?.name).toBe("Marin");

    const voice = "elevenlabs:v-id";
    const file = await app.request(crm.aiVoiceTry, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${(await signIn("maya@shop.test")).token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ voice }),
    });
    expect(file.headers.get("content-type")).toBe("audio/wav");
    expect((await file.arrayBuffer()).byteLength).toBe(3244);

    const viewer = await addPerson("VIEWER", "rani@shop.test");
    const { call } = await signIn(viewer.email);
    for (const [method, path] of [
      ["PUT", crm.aiVoice],
      ["POST", crm.aiVoiceTry],
    ] as const) {
      expect((await call(method, path, { voice })).status).toBe(403);
    }
    expect((await owner("PUT", crm.aiVoice, { voice: "x:y" })).status).toBe(
      400
    );
    expect(
      (await owner("PUT", crm.aiVoice, { voice: "elevenlabs:gone" })).status
    ).toBe(422);
    const chosen = await owner<TAiProviders>("PUT", crm.aiVoice, { voice });
    expect(chosen.content.voice).toMatchObject({
      choice: voice,
      now: { speaker: "elevenlabs", voice: "v-id", name: "Putri" },
    });

    // Without it, whoever is left speaks.
    const gone = await owner<TAiProviders>(
      "DELETE",
      crm.aiProviderById("elevenlabs")
    );
    expect(gone.content.voice).toMatchObject({
      choice: "auto",
      now: { speaker: "openai", voice: null, name: null },
    });
  });
});

describe("how it is on the phone", () => {
  test("is changed one by one, and kept through what is gone", async () => {
    stubFetch(({ url }) => {
      if (url.pathname === "/v1/models") {
        return [
          { model_id: "eleven_v4", name: "v4", can_do_text_to_speech: true },
          {
            model_id: "eleven_flash_v2_5",
            name: "Flash",
            can_do_text_to_speech: true,
          },
        ];
      }
      return { voices: [], has_more: false };
    });
    await owner("PUT", crm.aiProviderById("elevenlabs"), { key: "sk_voice_1" });
    const change = async (body: unknown) =>
      owner<TAiProviders>("PUT", crm.aiCalls, body);
    const first = await change({ thinking: "little", pause: "short" });
    expect(first.content.voice.calls).toEqual({
      ...DEFAULT_CALL_SETTINGS,
      thinking: "little",
      pause: "short",
    });
    const ear = "elevenlabs:scribe_v2_realtime";
    const { content } = await change({
      ear,
      model: "openai:gpt-quick",
      speech: { elevenlabs: "eleven_flash_v2_5" },
    });
    expect(content.voice.calls).toMatchObject({ ear, thinking: "little" });
    const speaking = await Providers.speaking();
    expect(speaking).toMatchObject({
      brain: { model: "gpt-quick" },
      ear: { model: "scribe_v2_realtime" },
      how: { pause: "short", speech: { elevenlabs: "eleven_flash_v2_5" } },
    });

    const models = await owner<TVoiceModels>("GET", crm.aiCallModels);
    expect(models.content.speech[0]).toEqual({
      speaker: "elevenlabs",
      models: [
        { id: "eleven_flash_v2_5", name: "Flash", isQuick: true },
        { id: "eleven_v4", name: "v4" },
      ],
      usual: "eleven_flash_v2_5",
      problem: null,
    });
    expect(models.content.ears[0]).toMatchObject({
      provider: "elevenlabs",
      usual: "scribe_v3_live",
    });

    for (const [wrong, status] of [
      [{ speed: 3 }, 400],
      [{ language: "xx" }, 400],
      [{ ear: "openai:x" }, 400],
      [{ ear: "deepgram:flux-general-multi-v1.5" }, 422],
      [{ model: "anthropic:claude" }, 422],
    ] as const) {
      expect((await change(wrong)).status).toBe(status);
    }
    const viewer = await addPerson("VIEWER", "rani@shop.test");
    const { call } = await signIn(viewer.email);
    expect((await call("PUT", crm.aiCalls, { speed: 1.1 })).status).toBe(403);
    expect((await call("POST", crm.aiCallTry)).status).toBe(403);

    // The one who heard is gone; whoever speaks hears again.
    await owner("DELETE", crm.aiProviderById("elevenlabs"));
    expect((await Providers.speaking())?.ear).toBeNull();
  });
});

describe("knowledge", () => {
  test("is searched by its words when nothing can embed it", async () => {
    await prisma.crmKnowledgeDocument.create({
      data: {
        id: "faq-1",
        type: "FAQ",
        title: "Pengiriman",
        question: "Berapa lama pengiriman?",
        content: "2 sampai 3 hari di Jawa.",
      },
    });
    const { spyOn } = await import("bun:test");
    const none = spyOn(Providers, "embedder").mockResolvedValue(null);
    await KnowledgeIndexer.indexDocument("faq-1");
    const { hits } = await KnowledgeIndexer.search("kirim berapa hari?", {
      topK: 3,
      minScore: 0.3,
      withSample: false,
    });
    none.mockRestore();
    expect(hits[0]?.documentId).toBe("faq-1");
  });

  const embeds = (input: string[]) => ({
    data: input.map((text, index) => ({
      index,
      embedding: /kirim|sampai/i.test(text) ? [1, 0.1] : [0.1, 1],
    })),
  });
  const settle = async () => {
    const waiting = () =>
      prisma.crmKnowledgeDocument.count({ where: { vectorStatus: "PENDING" } });
    while ((await waiting()) > 0) await Bun.sleep(10);
  };

  test("another model reads everything again, and the answers run on theirs", async () => {
    const calls = stubFetch(({ url, body }) =>
      url.pathname.endsWith("/embeddings")
        ? embeds((body as { input: string[] }).input)
        : { data: [{ id: "qwen3:8b" }, { id: "bge-m3" }] }
    );
    KnowledgeIndexer.scheduleKnowledgeIndexer();
    await owner("PUT", crm.aiProviderById("custom"), {
      baseUrl: "http://own.test/v1",
    });
    await owner("PUT", crm.aiConfig, { defaultModel: "custom:qwen3:8b" });
    const { content: doc } = await owner<{ id: string }>(
      "POST",
      crm.knowledge,
      {
        type: "FAQ",
        title: "Pengiriman",
        question: "Berapa lama pengiriman?",
        content: "2 hari sampai.",
      }
    );
    await settle();
    const chunk = () =>
      prisma.crmKnowledgeChunk.findFirstOrThrow({
        where: { documentId: doc.id },
      });
    expect((await chunk()).embeddingModel).toStartWith(
      "openai:text-embedding-3-small@"
    );

    const { status, body } = await owner<TAiProviders>(
      "PUT",
      crm.aiEmbeddings,
      {
        model: "custom:bge-m3",
      }
    );
    expect(status).toBe(200);
    expect(body.content?.search).toEqual({
      choice: "custom:bge-m3",
      model: "custom:bge-m3",
    });
    expect(body.content?.defaultModel).toBe("custom:qwen3:8b");
    await settle();
    expect((await chunk()).embeddingModel).toStartWith("custom:bge-m3@");
    expect(calls.at(-1)?.url.host).toBe("own.test");

    const { content: found } = await owner<TCrmKnowledgeFound>(
      "POST",
      crm.knowledgeSearch,
      { question: "kapan sampai?" }
    );
    expect(found.passages[0]).toMatchObject({
      documentId: doc.id,
      isUsed: true,
    });

    // Gone with the server it ran on.
    await owner("DELETE", crm.aiProviderById("custom"));
    const { content: after } = await owner<TAiProviders>(
      "GET",
      crm.aiProviders
    );
    expect(after.search.choice).toBe("auto");
    await settle();
    Providers.whenEmbedderChanges(() => undefined);
  });

  test("a model that does not embed is not chosen", async () => {
    stubFetch(() =>
      Response.json({ error: { message: "no such model" } }, { status: 404 })
    );
    const { status, body } = await owner("PUT", crm.aiEmbeddings, {
      model: "openai:text-embedding-9",
    });
    expect(status).toBe(422);
    expect(body.message).toBe("OpenAI does not know this model");
    const { content } = await owner<TAiProviders>("GET", crm.aiProviders);
    expect(content.search.choice).toBe("auto");
  });

  test("a photo is written out by the model that answers", async () => {
    const calls = stubFetch(() =>
      openAiSays({ content: "## Harga\n\nSyal Rp 129.000" })
    );
    const picture = "data:image/jpeg;base64,AAAA";
    const { content } = await owner<TCrmKnowledgeRead>(
      "POST",
      crm.knowledgeRead,
      { picture }
    );
    expect(content.text).toContain("Syal Rp 129.000");
    expect(JSON.stringify(calls[0]?.body)).toContain(picture);
    expect(
      (await owner("POST", crm.knowledgeRead, { picture: "http://x/y.png" }))
        .status
    ).toBe(400);
  });
});

describe("how the install looks", () => {
  const PIXEL =
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

  test("anyone may see it, only the owner changes it", async () => {
    expect((await as()<TAppearance>("GET", appearance.root)).content).toEqual(
      DEFAULT_APPEARANCE
    );
    expect(
      (await admin("PUT", appearance.root, { accent: "#3451b2" })).status
    ).toBe(403);
    await owner("PUT", appearance.root, {
      name: "  Senja  ",
      accent: "#3451B2",
      tone: "mist",
    });
    expect(
      (await as()<TAppearance>("GET", appearance.root)).content
    ).toMatchObject({ name: "Senja", accent: "#3451b2", tone: "mist" });
    expect(
      (await owner("PUT", appearance.root, { accent: "red;}" })).status
    ).toBe(400);
  });

  test("what a link says, a mood of their own, and no GitHub button", async () => {
    const { content } = await owner<TAppearance>("PUT", appearance.root, {
      linkTitle: " Senja ",
      linkText: "Chat with us",
      tint: "#3451B2",
      showGithub: false,
    });
    expect(content).toMatchObject({
      linkTitle: "Senja",
      linkText: "Chat with us",
      tint: "#3451b2",
      showGithub: false,
    });
    expect(
      (await owner<TAppearance>("PUT", appearance.root, { linkTitle: "" }))
        .content.linkTitle
    ).toBeNull();
  });

  test("a picture is a PNG or a JPEG, served as one, and can go again", async () => {
    const logo = appearance.picture("logo");
    expect((await app.request(logo)).status).toBe(404);
    const svg = Buffer.from("<svg onload=alert(1)>").toString("base64");
    expect((await owner("PUT", logo, { picture: svg })).status).toBe(422);
    const { content } = await owner<TAppearance>("PUT", logo, {
      picture: PIXEL,
    });
    expect(content.logo).toBeTruthy();
    // Each has a place of its own.
    expect(content.preview).toBeNull();
    const served = await app.request(logo);
    expect(served.headers.get("content-type")).toBe("image/png");
    expect(Buffer.from(await served.arrayBuffer()).toString("base64")).toBe(
      PIXEL
    );
    const gone = await owner<TAppearance>("DELETE", logo);
    expect(gone.content.logo).toBeNull();

    const preview = appearance.picture("preview");
    const jpeg = (bytes: number) => {
      const file = Buffer.alloc(bytes);
      file.set([0xff, 0xd8, 0xff, 0xe0]);
      return { picture: file.toString("base64") };
    };
    expect((await owner("PUT", preview, jpeg(100))).status).toBe(200);
    expect((await app.request(preview)).headers.get("content-type")).toBe(
      "image/jpeg"
    );
    const { status, body } = await owner(
      "PUT",
      preview,
      jpeg(BRAND_PICTURE_MAX_BYTES.preview + 1)
    );
    expect(status).toBe(422);
    expect(body.message).toBe("The picture is too large");
  });

  test("its emails go by its own name", async () => {
    const server = fakeMailServer();
    try {
      await owner("PUT", appearance.root, { name: "Senja & <Co>" });
      const { status } = await owner("PUT", apiUrl.connections.byId("email"), {
        values: {
          host: "127.0.0.1",
          port: server.port,
          from: "hello@senja.test",
        },
      });
      expect(status).toBe(200);
      expect(server.mails[0]).toContain("Subject: Senja & <Co> can send email");
      await as()("POST", apiUrl.auth.forgotPassword, {
        email: "maya@shop.test",
      });
      for (let i = 0; i < 100 && server.mails.length < 2; i++)
        await Bun.sleep(20);
      expect(server.mails[1]).toContain("Reset your Senja & <Co> password");
      expect(server.mails[1]).toContain("your Senja &amp; &lt;Co&gt; account");
      expect(server.mails.join()).not.toContain("Palaloe");
    } finally {
      server.stop();
    }
  });

  test("there are no other pictures, and only the owner sets them", async () => {
    const other = appearance.picture("name" as "logo");
    expect((await app.request(other)).status).toBe(404);
    expect((await owner("PUT", other, { picture: PIXEL })).status).toBe(404);
    expect((await owner("DELETE", other)).status).toBe(404);
    expect(
      (await admin("PUT", appearance.picture("icon"), { picture: PIXEL }))
        .status
    ).toBe(403);
  });
});

describe("the dashboard's numbers", () => {
  test("count what came in, when, and what came before it", async () => {
    await receiveWhatsapp({ from: "6281200000001", text: "Hi" });
    await receiveWhatsapp({ from: "6281200000001", text: "Anyone?" });
    const { conversationId } = await prisma.crmMessage.findFirstOrThrow();
    await prisma.crmMessage.create({
      data: {
        id: "old",
        conversationId,
        sender: "USER",
        content: "Hello",
        createdAt: new Date(Date.now() - 10 * 86_400_000),
      },
    });
    const week = (
      await owner<TCrmOverview>("GET", `${crm.analyticsOverview}?range=7`)
    ).content;
    expect(week.kpis).toMatchObject({
      incomingMessages: 2,
      incomingBefore: 1,
      activeConversations: 1,
    });
    expect(week.trend).toHaveLength(7 * 24);
    expect(week.trend.reduce((sum, p) => sum + p.incoming, 0)).toBe(2);
    const now = Date.now();
    const at = week.trend.find((p) => p.incoming > 0)?.at ?? "";
    expect(now - Date.parse(at)).toBeLessThan(2 * 3_600_000);
    // The busy hours look further back than a week.
    expect(week.hours.flat().reduce((sum, n) => sum + n, 0)).toBe(3);
    expect(week.hasChats).toBe(true);

    const quarter = (
      await owner<TCrmOverview>("GET", `${crm.analyticsOverview}?range=90`)
    ).content;
    expect(quarter.trend).toHaveLength(90);
    expect(quarter.trend.at(-1)?.incoming).toBe(2);
  });
});

import { beforeEach, describe, expect, test } from "bun:test";
import {
  apiUrl,
  DEFAULT_APPEARANCE,
  type TAiProviders,
  type TAppearance,
  type TCrmOverview,
  type TPage,
} from "@palaloe/contracts";
import * as Providers from "$modules/crm/ai-providers.service";
import * as KnowledgeIndexer from "$modules/crm/knowledge.indexer";
import { prisma } from "$pkg/prisma";
import { stubFetch } from "../stub-fetch";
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

  test("only the owner adds, tries or removes one; the team sees which", async () => {
    for (const [method, path, body] of [
      ["PUT", crm.aiProviderById("groq"), { key: "x" }],
      ["DELETE", crm.aiProviderById("openai"), undefined],
      ["POST", crm.aiProviderTest, { model: "openai:a" }],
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
    expect(content).toMatchObject({ ready: true, searchBy: "openai" });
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

  test("a logo is a PNG, served as one, and can go again", async () => {
    expect((await app.request(appearance.logo)).status).toBe(404);
    const svg = Buffer.from("<svg onload=alert(1)>").toString("base64");
    expect((await owner("PUT", appearance.logo, { png: svg })).status).toBe(
      422
    );
    const { content } = await owner<TAppearance>("PUT", appearance.logo, {
      png: PIXEL,
    });
    expect(content.logo).toBeTruthy();
    const served = await app.request(appearance.logo);
    expect(served.headers.get("content-type")).toBe("image/png");
    expect(Buffer.from(await served.arrayBuffer()).toString("base64")).toBe(
      PIXEL
    );
    const gone = await owner<TAppearance>("DELETE", appearance.logo);
    expect(gone.content.logo).toBeNull();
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

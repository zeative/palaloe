import { beforeEach, describe, expect, spyOn, test } from "bun:test";
import {
  apiUrl,
  type TAuthStatus,
  type TCrmChannel,
  type TCrmConversation,
  type TCrmMessage,
  type TOnboarding,
  type TPage,
  type TUser,
} from "@palaloe/contracts";
import * as KnowledgeIndexer from "$modules/crm/knowledge.indexer";
import { isSample } from "$modules/crm/sample-id";
import { env } from "$pkg/config";
import { log } from "$pkg/logger";
import { prisma } from "$pkg/prisma";
import { stubFetch } from "../stub-fetch";
import {
  addPerson,
  as,
  PASSWORD,
  receiveWhatsapp,
  signIn,
  useDatabase,
} from "./harness";

useDatabase();

const { crm, onboarding } = apiUrl;
const setup = apiUrl.auth.setup;

describe("the first owner", () => {
  /** The code as someone reading the log sees it: written once, then kept. */
  let link = "";
  const askWho = async () => {
    const warn = spyOn(log, "warn").mockImplementation((message) => {
      link = message;
    });
    const { content } = await as()<TAuthStatus>("GET", setup);
    warn.mockRestore();
    return content;
  };
  const code = () => /#code=(\S+)/.exec(link)?.[1] ?? "";
  const maya = {
    fullName: "Maya",
    email: "Maya@Shop.test",
    password: PASSWORD,
  };

  test("whoever has the code from the log makes it, once", async () => {
    expect((await askWho()).needsOwner).toBe(true);
    expect(link).toContain("https://inbox.test/setup#code=");
    const mine = code();

    const made = await as()<TUser>("POST", setup, {
      ...maya,
      // Typed by hand: capitals and dashes do not matter.
      code: mine.toUpperCase().replaceAll("-", " "),
    });
    expect(made.status).toBe(201);
    expect(made.content).toMatchObject({
      email: "maya@shop.test",
      role: "OWNER",
    });
    expect((await signIn("maya@shop.test")).token).toBeTruthy();

    expect((await askWho()).needsOwner).toBe(false);
    const again = await as()("POST", setup, {
      ...maya,
      email: "eve@shop.test",
      code: mine,
    });
    expect(again.status).toBe(409);
    expect(await prisma.user.count()).toBe(1);
  });

  test("a stranger without it gets nowhere", async () => {
    await askWho();
    const guess = await as()("POST", setup, {
      ...maya,
      code: "aaaa-bbbb-cccc-dddd",
    });
    expect(guess.status).toBe(422);
    expect(guess.body.errors[0]?.field).toBe("code");
    expect(await prisma.user.count()).toBe(0);
    // Nor does the answer to who may set it up give the code away.
    const { body } = await as()("GET", setup);
    expect(JSON.stringify(body)).not.toContain(code());
  });

  test("two people at once make one owner", async () => {
    await askWho();
    const both = await Promise.all(
      ["a@shop.test", "b@shop.test"].map((email) =>
        as()("POST", setup, { ...maya, email, code: code() })
      )
    );
    expect(both.map(({ status }) => status).sort()).toEqual([201, 409]);
    expect(await prisma.user.count()).toBe(1);
  });

  test("SETUP_CODE is the code when it is set, and stays out of the log", async () => {
    // A copy of its own: the code is settled the first time somebody asks.
    const copy = "../../src/modules/auth/setup?with-a-code";
    const Setup: typeof import("$modules/auth/setup") = await import(copy);
    const warn = spyOn(log, "warn").mockImplementation(() => {});
    env.SETUP_CODE = "Warung-Maya-2026";
    try {
      expect(await Setup.status()).toMatchObject({
        data: { needsOwner: true, codeInEnvironment: true },
      });
      const said = String(warn.mock.calls[0]?.[0]);
      expect(said).toContain("https://inbox.test/setup and enter SETUP_CODE");
      expect(said.toLowerCase()).not.toContain("warung");

      const wrong = await Setup.createOwner({ ...maya, code: "warung-2026" });
      expect(wrong).toMatchObject({ ok: false, status: 422 });
      const made = await Setup.createOwner({ ...maya, code: "warungmaya2026" });
      expect(made.ok).toBe(true);
      expect(await Setup.status()).toMatchObject({
        data: { needsOwner: false, codeInEnvironment: false },
      });
    } finally {
      delete env.SETUP_CODE;
      warn.mockRestore();
    }
  });
});

describe("getting started", () => {
  let call: Awaited<ReturnType<typeof signIn>>["call"];
  const how = async () =>
    (await call<TOnboarding>("GET", onboarding.status)).content;
  const chats = async () =>
    (await call<TPage<TCrmConversation>>("GET", crm.conversations)).content
      .entries;
  const chatWith = async (name: string) => {
    const chat = (await chats()).find((c) => c.contact?.name === name);
    if (!chat) throw new Error(`No chat with ${name}`);
    return chat;
  };

  beforeEach(async () => {
    await addPerson("OWNER", "maya@shop.test");
    ({ call } = await signIn("maya@shop.test"));
  });

  test("only someone on the team sees it, and never a value", async () => {
    expect((await as()("GET", onboarding.status)).status).toBe(401);
    expect((await as()("POST", onboarding.sample)).status).toBe(401);
    const { body } = await call("GET", onboarding.status);
    expect(JSON.stringify(body)).not.toContain("test-whatsapp-token");
    expect(JSON.stringify(body)).not.toContain("test-openai-key");
  });

  test("steps tick themselves as the install fills up", async () => {
    // The tests' environment has WhatsApp and an OpenAI key.
    expect(await how()).toMatchObject({
      steps: { channel: true, message: false, ai: false, team: false },
      ai: { key: true, knowledge: false, answering: false },
      features: { whatsapp: true, instagram: false, email: false },
      reachable: false,
      sample: { loaded: false, available: true },
    });

    stubFetch(() => ({ data: [] }));
    await receiveWhatsapp({ from: "6281234567890", text: "Hi" });
    await addPerson("ADMIN", "budi@shop.test");
    await call("POST", crm.knowledge, {
      type: "FAQ",
      title: "Hours?",
      question: "Hours?",
      content: "9 to 6",
    });
    const [channel] = (await call<TPage<TCrmChannel>>("GET", crm.channels))
      .content.entries;
    await call("PATCH", crm.channelAutomation(channel?.id as string), {
      chatbotEnabled: true,
    });
    expect((await how()).steps).toEqual({
      channel: true,
      message: true,
      ai: true,
      team: true,
    });
  });

  test("the sample shop fills an empty inbox and leaves without a trace", async () => {
    stubFetch(() => ({ data: [] }));
    await call("POST", crm.snippets, {
      title: "Mine",
      shortcut: "mine",
      content: "Mine",
    });
    expect((await call("POST", onboarding.sample)).status).toBe(201);
    expect(await chats()).toHaveLength(6);
    expect(await prisma.crmDeal.count()).toBe(4);
    expect(await how()).toMatchObject({
      // Made-up customers, answers and channels finish no step.
      steps: { message: false, ai: false },
      ai: { knowledge: false, answering: false },
      sample: { loaded: true, available: false },
    });
    expect((await call("POST", onboarding.sample)).status).toBe(409);

    expect((await call("DELETE", onboarding.sample)).status).toBe(200);
    expect(await chats()).toHaveLength(0);
    expect((await how()).sample).toEqual({ loaded: false, available: true });
    // Nor what the shop knew of them beside their chats.
    expect(
      await Promise.all([
        prisma.crmDeal.count(),
        prisma.crmTask.count(),
        prisma.crmNote.count(),
        prisma.crmEvent.count(),
        prisma.crmCompany.count(),
      ])
    ).toEqual([0, 0, 0, 0, 0]);
    expect(
      await Promise.all([
        prisma.crmContact.count(),
        prisma.crmMessage.count(),
        prisma.crmAiAgent.count(),
        prisma.crmKnowledgeDocument.count(),
        prisma.crmSnippet.findMany({ select: { shortcut: true } }),
      ])
    ).toEqual([0, 0, 0, 0, [{ shortcut: "mine" }]]);
  });

  test("it is refused once a customer has written", async () => {
    stubFetch(() => ({ data: [] }));
    await receiveWhatsapp({ from: "6281234567890", text: "Hi" });
    expect((await how()).sample.available).toBe(false);
    expect((await call("POST", onboarding.sample)).status).toBe(409);
    expect(await chats()).toHaveLength(1);
  });

  test("replies in it are kept and never sent, with WhatsApp connected", async () => {
    const calls = stubFetch(() => ({ data: [] }));
    await call("POST", onboarding.sample);
    const sent = () =>
      calls.filter(({ url }) => url.host.endsWith("facebook.com"));

    const sari = await chatWith("Sari Wulandari");
    const reply = await call<TCrmMessage>(
      "POST",
      crm.conversationMessages(sari.id),
      { content: "No need, we'll pick it up." }
    );
    expect(reply.status).toBe(201);
    expect(reply.content.deliveryStatus).toBe("SENT");
    const reaction = await call(
      "POST",
      crm.messageReactions(sari.id, reply.content.id),
      { emoji: "👍" }
    );
    expect(reaction.status).toBe(200);
    const nadia = await chatWith("Nadia K.");
    expect(
      (
        await call("POST", crm.conversationMessages(nadia.id), {
          content: "It's back",
        })
      ).status
    ).toBe(201);
    expect(sent()).toEqual([]);

    // The rules of the real channels still show.
    for (const [name, why] of [
      ["dewi_lestari88", "Shopee"],
      ["Bagus Hidayat", "24-hour"],
    ] as const) {
      const { id } = await chatWith(name);
      const refused = await call("POST", crm.conversationMessages(id), {
        content: "Hi",
      });
      expect(refused.status).toBe(422);
      expect(refused.body.message).toContain(why);
    }
  });

  test("its contacts are in no campaign, and its channels take none", async () => {
    stubFetch(() => ({ data: [] }));
    await call("POST", onboarding.sample);
    await call("POST", crm.contacts, {
      name: "Real",
      category: "WHATSAPP",
      noWhatsapp: "6281234567890",
    });
    const channels = (await call<TPage<TCrmChannel>>("GET", crm.channels))
      .content.entries;
    const real = channels.find((c) => c.connected) as TCrmChannel;
    const sample = channels.find(
      (c) => c.type === "WHATSAPP" && c.sample
    ) as TCrmChannel;
    expect(real.sample).toBe(false);
    expect(sample.connected).toBe(false);

    const audience = await call<{ count: number }>(
      "GET",
      `${crm.broadcastPreview}?channelId=${real.id}`
    );
    expect(audience.content.count).toBe(1);
    expect(
      (await call("GET", `${crm.broadcastPreview}?channelId=${sample.id}`))
        .status
    ).toBe(422);
    const template = {
      name: "promo",
      displayName: "Promo",
      category: "MARKETING",
      language: "en",
      bodyText: "Hi",
    };
    const refused = await call("POST", crm.templates, {
      ...template,
      channelId: sample.id,
    });
    expect(refused.status).toBe(422);
    expect(
      (
        await call("POST", crm.templates, {
          ...template,
          channelId: real.id,
        })
      ).status
    ).toBe(201);
  });

  test("a real customer is never told what the sample shop says", async () => {
    stubFetch(({ body }) => ({
      data: (body as { input: string[] }).input.map((_, index) => ({
        index,
        embedding: [1, ...new Array(511).fill(0)],
      })),
    }));
    await call("POST", onboarding.sample);
    // Loading it queued both FAQs for the indexer.
    const waiting = () =>
      prisma.crmKnowledgeDocument.count({
        where: { vectorStatus: { not: "INDEXED" } },
      });
    while ((await waiting()) > 0) await Bun.sleep(10);
    const ask = (withSample: boolean) =>
      KnowledgeIndexer.search("Can I exchange it?", {
        topK: 5,
        minScore: 0,
        withSample,
      });
    expect((await ask(true)).hits).toHaveLength(2);
    expect((await ask(false)).hits).toHaveLength(0);
  });

  test("a correction made in it leaves with it", async () => {
    stubFetch(() => ({ data: [] }));
    await call("POST", onboarding.sample);
    const raka = await chatWith("Raka Pradana");
    const { messages } = (
      await call<TCrmConversation>("GET", crm.conversationById(raka.id))
    ).content;
    const answer = messages.find((m) => m.sender === "AI") as TCrmMessage;
    const corrected = await call(
      "POST",
      crm.messageCorrection(raka.id, answer.id),
      { question: "How long to Makassar?", answer: "Ten days" }
    );
    expect(corrected.status).toBeLessThan(300);
    const docs = await prisma.crmKnowledgeDocument.findMany();
    expect(docs).toHaveLength(3);
    expect(docs.every(({ id }) => isSample(id))).toBe(true);
  });
});

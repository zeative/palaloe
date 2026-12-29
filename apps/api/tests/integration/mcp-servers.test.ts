import { beforeEach, describe, expect, test } from "bun:test";
import {
  apiUrl,
  MCP_META,
  type TActivityPage,
  type TMcpOffer,
  type TMcpServer,
  type TMcpServerRequest,
} from "@palaloe/contracts";
import * as AiReply from "$modules/crm/ai-reply";
import { typingTime } from "$modules/crm/reply";
import * as Mcp from "$pkg/mcp";
import { prisma } from "$pkg/prisma";
import * as Service from "$pkg/service";
import { bodyOf, fakeMcp, text } from "../fake-mcp";
import { openAiSays, stubFetch, type TCall } from "../stub-fetch";
import { addPerson, type as, signIn, useDatabase } from "./harness";
import { answers, chatWithAi, SARI, says, uses } from "./talk";

/** Tools the AI gets from an MCP server. */

useDatabase();
typingTime.scale = 0;

const { crm } = apiUrl;
let owner: ReturnType<typeof as>;

beforeEach(async () => {
  Service.forget();
  Mcp.forget();
  await addPerson("OWNER", "maya@shop.test");
  owner = (await signIn("maya@shop.test")).call;
});

const TOOLS = [
  {
    name: "search",
    description: "Finds what there is",
    inputSchema: { type: "object", properties: { q: { type: "string" } } },
    annotations: { readOnlyHint: true },
  },
  {
    name: "run",
    title: "Run it",
    description: "Runs one that search found",
    inputSchema: { type: "object", properties: { id: { type: "string" } } },
    annotations: { readOnlyHint: false, destructiveHint: false },
  },
  { name: "delete_key", inputSchema: { type: "object" } },
];
const SERVER: TMcpServerRequest = {
  name: "Scraper",
  when: "Someone wants data from a platform",
  url: "https://mcp.acme.test/mcp?secret=1",
  key: "their-key",
  tools: ["search", "run"],
};

type TWorld = {
  /** What the model says, one after the other. */
  model?: unknown[];
  server?: (call: TCall) => unknown;
};
const world = ({
  model = [],
  server = fakeMcp({ tools: TOOLS, key: "their-key" }),
}: TWorld = {}) =>
  stubFetch((call) => {
    const { url } = call;
    if (url.host.endsWith("acme.test")) return server(call);
    if (url.pathname.endsWith("/responses")) {
      const next = model.shift();
      return next instanceof Response ? next : openAiSays(next);
    }
    if (url.pathname.endsWith("/embeddings")) {
      return { data: [{ index: 0, embedding: new Array(512).fill(0.1) }] };
    }
    return { messages: [{ id: `wamid.${Math.random()}` }], success: true };
  });
const add = (more: Partial<TMcpServerRequest> = {}) =>
  owner<TMcpServer>("POST", crm.mcpServers, { ...SERVER, ...more });
const now = async () =>
  (await owner<TMcpServer[]>("GET", crm.mcpServers)).content[0];
const used = (calls: TCall[]) =>
  calls
    .filter(
      (call) =>
        call.url.host.endsWith("acme.test") &&
        bodyOf(call).method === "tools/call"
    )
    .map((call) => bodyOf(call).params);
const toModel = (calls: TCall[]) =>
  calls
    .filter(({ url }) => url.pathname.endsWith("/responses"))
    .map(({ body }) => JSON.stringify(body));

describe("an MCP server", () => {
  test("shows what it has before it is saved, and is asked again on saving", async () => {
    world();
    const { content } = await owner<TMcpOffer>("POST", crm.mcpLook, {
      url: SERVER.url,
      key: SERVER.key,
    });
    expect(content).toMatchObject({
      name: "scraper",
      tools: [
        { name: "search", title: "Search", effect: "reads" },
        { name: "run", title: "Run it", effect: "adds" },
        { name: "delete_key", title: "Delete key", effect: null },
      ],
    });
    expect(await prisma.mcpServer.count()).toBe(0);
    const saved = await add({ tools: ["run", "gone"] });
    expect(saved.status).toBe(201);
    expect(saved.content).toMatchObject({
      hasKey: true,
      on: ["run"],
      problem: null,
    });
    expect(saved.content.tools).toHaveLength(3);
    // What a model is told of each is nobody else's business.
    expect(JSON.stringify(saved.content)).not.toContain("properties");
    expect((await add()).status).toBe(409);
  });

  test("is not saved when nobody answers there, or with nothing to use", async () => {
    world({ server: () => new Response("", { status: 404 }) });
    const lost = await add();
    expect(lost.status).toBe(422);
    expect(lost.body.message).toContain("often ends in /mcp");
    world({ server: fakeMcp({ tools: [] }) });
    expect((await add()).body.message).toBe("It has no tools");
    expect(await prisma.mcpServer.count()).toBe(0);
  });

  test("its key stays with its address, and can have its name changed while down", async () => {
    const calls = world();
    const { content } = await add();
    calls.length = 0;
    const { key: _, ...same } = SERVER;
    await owner("POST", crm.mcpLook, {
      id: content.id,
      url: "https://other.acme.test/mcp",
    });
    expect(calls[0]?.headers.get("authorization")).toBeNull();

    world({ server: () => new Response("", { status: 503 }) });
    const change = (more: object) =>
      owner<TMcpServer>("PUT", crm.mcpServerById(content.id), {
        ...same,
        ...more,
      });
    const renamed = await change({ name: "Bot", tools: ["search"] });
    expect(renamed.content).toMatchObject({
      name: "Bot",
      hasKey: true,
      on: ["search"],
      problem: "It answered with an error (503)",
    });
    expect(renamed.content.tools).toHaveLength(3);
    expect((await change({ url: "https://other.acme.test/mcp" })).status) //
      .toBe(422);
  });

  test("who may see and who may set one", async () => {
    world();
    await add();
    await addPerson("ADMIN", "budi@shop.test");
    const admin = (await signIn("budi@shop.test")).call;
    const { content } = await admin<TMcpServer[]>("GET", crm.mcpServers);
    // Some have their key in the address.
    expect(content[0]?.url).toBe("https://mcp.acme.test");
    expect((await now())?.url).toBe(SERVER.url);
    expect((await admin("POST", crm.mcpServers, SERVER)).status).toBe(403);
    expect((await admin("POST", crm.mcpLook, { url: SERVER.url })).status) //
      .toBe(403);
    const log = await owner<TActivityPage>(
      "GET",
      `${apiUrl.activity.root}?group=app`
    );
    expect(log.content.entries[0]).toMatchObject({
      kind: "mcp_added",
      about: "Scraper",
    });
  });
});

describe("what the AI does with its tools", () => {
  test("it finds, runs and tells, and nobody is told who is asking", async () => {
    const calls = world({
      model: [
        uses("search", { q: "tiktok" }),
        uses("run", { id: "video" }),
        says("It has 1,200 likes."),
      ],
      server: fakeMcp({
        tools: TOOLS,
        isOld: true,
        use: (name) => text(name === "search" ? "video" : "1200 likes"),
      }),
    });
    await add();
    const chat = await chatWithAi("How many likes does this have?");
    await AiReply.replyNow(chat.id);
    expect(used(calls)).toEqual([
      { name: "search", arguments: { q: "tiktok" } },
      { name: "run", arguments: { id: "video" } },
    ]);
    const [first, , third] = toModel(calls);
    expect(first).toContain("Runs one that search found");
    expect(first).toContain(SERVER.when as string);
    expect(first).not.toContain("delete_key");
    expect(third).toContain("1200 likes");
    expect((await answers())[0]).toMatchObject({
      content: "It has 1,200 likes.",
      aiSources: [
        { type: "own-tool", name: "Scraper: Search" },
        { type: "own-tool", name: "Scraper: Run it" },
      ],
    });
    expect(await now()).toMatchObject({ runs: 2, problem: null });
  });

  test("one that is told who is asking hears it from us, not from the customer", async () => {
    const calls = world({
      model: [uses("run", { id: "62899" }), says("Done.")],
    });
    await add({ tellsWho: true });
    const chat = await chatWithAi("I am 62899");
    await AiReply.replyNow(chat.id);
    expect(used(calls)[0]?._meta).toMatchObject({
      [MCP_META.customer]: { id: chat.contactId, phone: SARI },
      [MCP_META.chat]: { id: chat.id, from: SARI, isGroup: false },
      [MCP_META.isTest]: false,
    });
  });

  test("what went wrong there is for the AI to put right", async () => {
    const calls = world({
      model: [uses("run", {}), says("Which one?")],
      server: fakeMcp({
        tools: TOOLS,
        use: () => ({ ...text("id is missing"), isError: true }),
      }),
    });
    await add();
    const chat = await chatWithAi("Run it");
    await AiReply.replyNow(chat.id);
    expect(toModel(calls)[1]).toContain("id is missing");
    expect((await answers())[0]?.aiSources).toBeNull();
    expect((await now())?.problem).toBeNull();
  });

  test("while it is down the AI goes on, and the page says so", async () => {
    const up = fakeMcp({ tools: TOOLS });
    let isUp = true;
    world({
      model: [uses("run", { id: "a" }), says("I can't get that right now.")],
      server: (call) => (isUp ? up(call) : new Response("", { status: 502 })),
    });
    await add();
    isUp = false;
    const chat = await chatWithAi("Run it");
    await AiReply.replyNow(chat.id);
    expect((await answers())[0]?.content).toBe("I can't get that right now.");
    expect((await now())?.problem).toBe("It answered with an error (502)");
  });

  test("a model that cannot read them still answers, without them", async () => {
    const refusal = () =>
      Response.json(
        { error: { message: "Invalid schema for function 'run'" } },
        { status: 400 }
      );
    // It may be asked again in another way before it is given up.
    const model: unknown[] = [];
    const calls = stubFetch((call) => {
      const { url, body } = call;
      if (url.host.endsWith("acme.test"))
        return fakeMcp({ tools: TOOLS })(call);
      if (url.pathname.endsWith("/responses")) {
        if (JSON.stringify(body).includes('"name":"run"')) return refusal();
        return openAiSays(model.shift());
      }
      if (url.pathname.endsWith("/embeddings")) {
        return { data: [{ index: 0, embedding: new Array(512).fill(0.1) }] };
      }
      return { messages: [{ id: `wamid.${Math.random()}` }], success: true };
    });
    model.push(says("Hello!"));
    await add();
    const chat = await chatWithAi("Hi");
    await AiReply.replyNow(chat.id);
    expect((await answers())[0]?.content).toBe("Hello!");
    expect(await now()).toMatchObject({ isOn: false });
    expect((await now())?.problem).toContain("Turned off: ");
    expect(used(calls)).toHaveLength(0);
  });

  test("what is only about this answer switches nothing off", async () => {
    let refusal = "";
    const model: unknown[] = [];
    stubFetch((call) => {
      const { url, body } = call;
      if (url.host.endsWith("acme.test"))
        return fakeMcp({ tools: TOOLS })(call);
      if (url.pathname.endsWith("/responses")) {
        if (JSON.stringify(body).includes('"name":"run"')) {
          return Response.json(
            { error: { message: refusal } },
            { status: 400 }
          );
        }
        return openAiSays(model.shift());
      }
      if (url.pathname.endsWith("/embeddings")) {
        return { data: [{ index: 0, embedding: new Array(512).fill(0.1) }] };
      }
      return { messages: [{ id: `wamid.${Math.random()}` }], success: true };
    });
    await add();
    const chat = await chatWithAi("Hi");
    for (const message of [
      "tool_use_failed: Failed to call a function. See 'failed_generation' for run",
      "This model's maximum context length is 8192 tokens, tools[0] included",
    ]) {
      refusal = message;
      model.push(says("Hello!"));
      await prisma.crmMessage.deleteMany({ where: { sender: "AI" } });
      await AiReply.replyNow(chat.id);
      expect((await answers())[0]?.content).toBe("Hello!");
      expect((await now())?.isOn).toBe(true);
    }
  });

  test("a draft only looks things up", async () => {
    const calls = world({ model: [says("Let me see.")] });
    await add();
    const chat = await chatWithAi("Run it");
    await owner("POST", crm.conversationDraft(chat.id), {});
    const [asked] = toModel(calls);
    expect(asked).toContain("Finds what there is");
    expect(asked).not.toContain("Runs one that search found");
  });

  test("a tool that came since is there, and off", async () => {
    world({ model: [says("Hi!")] });
    const { content } = await add();
    await prisma.mcpServer.updateMany({
      data: { lookedAt: new Date(Date.now() - 24 * 60 * 60_000) },
    });
    world({
      model: [says("Hi!")],
      server: fakeMcp({ tools: [...TOOLS, { ...TOOLS[0], name: "new_one" }] }),
    });
    const chat = await chatWithAi("Hi");
    await AiReply.replyNow(chat.id);
    for (let i = 0; i < 50 && (await now())?.tools.length === 3; i++) {
      await Bun.sleep(20);
    }
    expect((await now())?.tools.at(-1)?.name).toBe("new_one");
    expect((await now())?.on).toEqual(content.on);
  });
});

import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  spyOn,
  test,
} from "bun:test";
import {
  apiUrl,
  type TCrmMemory,
  type TCrmPage,
  type TOwnTool,
  type TPage,
} from "@palaloe/contracts";
import { gate } from "$lib/outside";
import * as AiReply from "$modules/crm/ai-reply";
import * as Pages from "$modules/crm/knowledge.pages";
import { typingTime } from "$modules/crm/reply";
import { prisma } from "$pkg/prisma";
import * as Service from "$pkg/service";
import * as Storage from "$pkg/storage";
import { openAiSays, stubFetch } from "../stub-fetch";
import {
  addPerson,
  type as,
  receiveWhatsapp,
  signIn,
  useDatabase,
} from "./harness";
import { answers, chatWithAi, SARI, uses } from "./talk";

/** The AI as a bot of the shop's own: who may talk to it, what it reads and sends. */

useDatabase();
typingTime.scale = 0;

const { crm } = apiUrl;
let owner: ReturnType<typeof as>;
const lets = gate.lets;

beforeEach(async () => {
  Service.forget();
  await addPerson("OWNER", "maya@shop.test");
  owner = (await signIn("maya@shop.test")).call;
});
afterEach(() => {
  gate.lets = lets;
  site?.stop(true);
  site = null;
});

/** Somebody's website, really there: pages and files do not go through `fetch`. */
let site: ReturnType<typeof Bun.serve> | null = null;
const open = (answer: (url: URL) => Response) => {
  gate.lets = () => true;
  site = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    fetch: (request) => answer(new URL(request.url)),
  });
  return `http://127.0.0.1:${site.port}`;
};

const says = (reply: string, more: object = {}) => ({
  content: JSON.stringify({
    verdict: "answer",
    reply,
    excerpts: [],
    files: [],
    ...more,
  }),
});

type TOutside = {
  model?: unknown[];
  tool?: (body: unknown) => unknown;
};
const outside = ({ model = [], tool }: TOutside = {}) => {
  const embedded: string[][] = [];
  const calls = stubFetch(({ url, body }) => {
    if (url.host === "tools.acme.test") return tool?.(body);
    if (url.pathname.endsWith("/responses")) {
      const next = model.shift();
      if (!next) throw new Error("The model was asked once too often");
      return openAiSays(next);
    }
    if (url.pathname.endsWith("/embeddings")) {
      const { input } = body as { input: string | string[] };
      const all = [input].flat();
      embedded.push(all);
      return {
        data: all.map((_, index) => ({
          index,
          embedding: new Array(512).fill(0.1),
        })),
      };
    }
    if (url.pathname.endsWith("/media")) return { id: "m1" };
    return { messages: [{ id: `wamid.${Math.random()}` }], success: true };
  });
  return {
    embedded,
    asked: () =>
      calls
        .filter(({ url }) => url.pathname.endsWith("/responses"))
        .map(({ body }) => JSON.stringify(body)),
    sent: () =>
      calls
        .filter(({ url }) => url.pathname.endsWith("/messages"))
        .map(({ body }) => body as { type?: string; text?: { body: string } })
        .filter(({ type }) => type),
  };
};

describe("whom it answers", () => {
  test("only the shop's own people, when that is what they want", async () => {
    outside();
    await receiveWhatsapp({ from: SARI, text: "Halo" });
    await receiveWhatsapp({ from: "628999000111", text: "Halo", name: "Eve" });
    const [channel] = await prisma.crmChannel.findMany();
    const at = crm.channelAutomation(channel?.id as string);
    await owner("PATCH", at, { chatbotEnabled: true });
    await prisma.crmConversation.updateMany({ data: { status: "AI_HANDLED" } });
    const { content } = await owner<{ team: string[] }>("PUT", crm.aiConfig, {
      team: ["+62 812-3456-7890"],
    });
    expect(content.team).toEqual([SARI]);
    const whose = async () =>
      Object.fromEntries(
        (
          await prisma.crmConversation.findMany({ include: { contact: true } })
        ).map(({ contact, status }) => [contact.noWhatsapp, status])
      );
    await owner("PATCH", at, { answersTo: "TEAM" });
    expect(await whose()).toEqual({
      [SARI]: "AI_HANDLED",
      "628999000111": "AGENT_HANDLED",
    });
    // A new one is for the people, and one of the team is not.
    await receiveWhatsapp({ from: "628999000222", text: "Halo" });
    expect((await whose())["628999000222"]).toBe("AGENT_HANDLED");
    await owner("PUT", crm.aiConfig, { team: [SARI, "628999000222"] });
    expect((await whose())["628999000222"]).toBe("AI_HANDLED");
    // Whoever looks after a chat may still give it to the AI.
    const eve = await prisma.crmConversation.findFirstOrThrow({
      where: { contact: { noWhatsapp: "628999000111" } },
    });
    const { status } = await owner("PATCH", crm.conversationStatus(eve.id), {
      status: "AI_HANDLED",
    });
    expect(status).toBe(200);
    // And it stays there, whatever else is saved.
    await owner("PUT", crm.aiConfig, {
      team: [SARI, "628999000222"],
      ragTopK: 6,
    });
    await owner("PATCH", at, { answersTo: "TEAM" });
    expect((await whose())["628999000111"]).toBe("AI_HANDLED");
  });

  test("nobody, by a list of nonsense", async () => {
    const { status, body } = await owner("PUT", crm.aiConfig, {
      team: ["not a number"],
    });
    expect([status, body.errors?.[0]?.message]).toEqual([
      400,
      "Enter a number, an email address, or a username like instagram:yourshop",
    ]);
  });
});

describe("what it remembers", () => {
  test("is only what it may, and can be taken back", async () => {
    await owner("PUT", crm.aiConfig, { remembers: true });
    const { asked } = outside({
      model: [
        says("Oke kak!", {
          remember: ["ukuran L", " ukuran  L", "di Bandung"],
        }),
        says("Siap.", { remember: ["ukuran L"], forget: [2] }),
        says("Ada."),
      ],
    });
    const chat = await chatWithAi("Aku biasa pakai L, di Bandung");
    await AiReply.replyNow(chat.id);
    const at = crm.contactMemories(chat.contactId);
    const facts = async () =>
      (await owner<TCrmMemory[]>("GET", at)).content.map(({ fact }) => fact);
    expect((await facts()).toSorted()).toEqual(["di Bandung", "ukuran L"]);

    await receiveWhatsapp({ from: SARI, text: "aku udah pindah sih" });
    await AiReply.replyNow(chat.id);
    expect(asked()[1]).toContain("1. ukuran L\\n2. di Bandung");
    expect(await facts()).toEqual(["ukuran L"]);

    const [left] = (await owner<TCrmMemory[]>("GET", at)).content;
    await owner(
      "DELETE",
      crm.contactMemory(chat.contactId, left?.id as string)
    );
    expect(await facts()).toEqual([]);
    await receiveWhatsapp({ from: SARI, text: "ada L?" });
    await AiReply.replyNow(chat.id);
    expect(asked()[2]).not.toContain("What you remember");
  });

  test("goes when the contact does, and is nothing while it is off", async () => {
    const { asked } = outside({
      model: [says("Oke", { remember: ["ukuran L"] }), says("Oke")],
    });
    const chat = await chatWithAi("Aku L");
    await AiReply.replyNow(chat.id);
    expect(asked()[0]).not.toContain("remember");
    expect(await prisma.crmMemory.count()).toBe(0);
    await prisma.crmMemory.createMany({
      data: [
        { id: "a", person: `wa:${SARI}`, fact: "ukuran L" },
        { id: "b", person: "wa:someone", fact: "ukuran S" },
      ],
    });
    await owner("DELETE", crm.contactById(chat.contactId));
    const left = await prisma.crmMemory.findMany();
    expect(left.map(({ id }) => id)).toEqual(["b"]);
  });
});

test("all of it is forgotten at once, also of people in groups", async () => {
  await prisma.crmMemory.createMany({
    data: [
      { id: "a", person: "wa:1@lid", fact: "x", inGroup: true },
      { id: "b", person: "wa:1@lid", fact: "y", inGroup: true },
      { id: "c", person: "wa:2", fact: "z" },
    ],
  });
  const remembered = async () =>
    (await owner<{ remembered: number }>("GET", crm.aiConfig)).content
      .remembered;
  expect(await remembered()).toBe(2);
  expect((await owner("DELETE", crm.aiMemories)).status).toBe(200);
  expect(await remembered()).toBe(0);
});

describe("starting over", () => {
  test("in a chat of their own, with what came after it answered at once", async () => {
    await owner("PUT", crm.aiConfig, { resetWord: "/rst" });
    const { asked, sent } = outside({
      model: [says("Yang merah?"), says("Halo kak!")],
    });
    const chat = await chatWithAi("mau kaos merah");
    await AiReply.replyNow(chat.id);
    await receiveWhatsapp({ from: SARI, text: "/rst" });
    await receiveWhatsapp({ from: SARI, text: "halo lagi" });
    await AiReply.replyNow(chat.id);
    expect(asked()[1]).toContain("halo lagi");
    expect(asked()[1]).not.toContain("kaos merah");
    expect(sent().at(-1)?.text?.body).toBe("Halo kak!");
    await receiveWhatsapp({ from: SARI, text: "/RST" });
    await AiReply.replyNow(chat.id);
    expect(sent().at(-1)?.text?.body).toContain("mulai dari awal");
    // The people on the team still read all of it.
    expect(await prisma.crmMessage.count()).toBe(7);
  });
});

test("whoever waits while all start over still gets an answer", async () => {
  await owner("PUT", crm.aiConfig, { resetWord: "/rst" });
  const { asked } = outside({ model: [says("Ada kak.")] });
  const chat = await chatWithAi("kaos merah ada?");
  await prisma.crmConversation.updateMany({
    data: { aiSince: new Date(Date.now() + 1000) },
  });
  await AiReply.replyNow(chat.id);
  expect(asked()[0]).toContain("kaos merah ada?");
});

describe("a page on the web", () => {
  const DOC = "# Prices\n\nPro is Rp49.000.\n\n# Refunds\n\nWithin two days.";
  const long = (text: string) =>
    text.replace(/\n\n(?!#)/g, `\n\n${"Some more of it. ".repeat(30)}`);

  test("is looked at, added, and kept up with", async () => {
    let page: Response | string = long(DOC);
    const at = open(() =>
      typeof page === "string"
        ? new Response(page, { headers: { "content-type": "text/plain" } })
        : page.clone()
    );
    const { embedded } = outside();
    const url = `${at}/llms.txt`;
    const looked = await owner<TCrmPage>("POST", crm.knowledgePage, { url });
    expect(looked.content).toMatchObject({ url, title: "Prices" });
    const { content, status } = await owner<{ id: string; url: string }>(
      "POST",
      crm.knowledge,
      { type: "DOCUMENT", title: "Docs", url }
    );
    expect([status, content.url]).toEqual([201, url]);
    const { id } = content;
    const row = () =>
      prisma.crmKnowledgeDocument.findUniqueOrThrow({ where: { id } });
    /** Until the indexer, which works by itself, is done with it. */
    const indexed = async () => {
      while ((await row()).vectorStatus === "PENDING") await Bun.sleep(20);
    };
    await indexed();
    const chunks = await prisma.crmKnowledgeChunk.count();
    expect(chunks).toBeGreaterThan(1);

    // Nothing new: nothing is read by the model again, and it was not "changed".
    const before = await row();
    await Pages.refresh(id);
    expect(await row()).toMatchObject({
      vectorStatus: "INDEXED",
      updatedAt: before.updatedAt,
    });

    // One price is another one, and only that part is read again.
    page = long(DOC.replace("49.000", "59.000"));
    embedded.length = 0;
    await Pages.refresh(id);
    await indexed();
    expect((await row()).content).toContain("59.000");
    expect(embedded.flat()).toHaveLength(1);
    expect(await prisma.crmKnowledgeChunk.count()).toBe(chunks);

    // Down, or as good as empty: what it said last still stands.
    for (const [now, why] of [
      [new Response("", { status: 503 }), "(503)"],
      [new Response("Back soon"), null],
    ] as const) {
      page = now;
      await prisma.crmKnowledgeDocument.update({
        where: { id },
        data: { content: long(DOC).repeat(3) },
      });
      await Pages.refresh(id);
      const { content: kept, readProblem } = await row();
      expect(kept).toContain("49.000");
      if (why) expect(readProblem).toContain(why);
      else expect(readProblem).toContain("almost nothing");
    }
    const again = await owner("POST", crm.knowledgeReindex(id));
    expect(again.status).toBe(200);
    expect((await row()).content).toBe("Back soon");

    // Its words are the page's, until it is let go of.
    const change = (data: object) =>
      owner("PUT", crm.knowledgeById(id), data).then((one) => one.status);
    expect(await change({ content: "Mine" })).toBe(409);
    expect(await change({ title: "Our docs" })).toBe(200);
    expect(await change({ url: null, content: "Mine" })).toBe(200);
    expect(await row()).toMatchObject({ url: null, content: "Mine" });
  });

  test("nothing within the network, and nothing that is no page", async () => {
    const at = open(
      () => new Response("x", { headers: { "content-type": "image/png" } })
    );
    const look = (url: string) =>
      owner("POST", crm.knowledgePage, { url }).then(
        ({ status, body }) => `${status} ${body.message}`
      );
    expect(await look(at)).toStartWith("422 This is a file");
    gate.lets = lets;
    expect(await look(at)).toBe("422 This address is not on the internet");
    expect(await look("http://169.254.169.254/latest/meta-data")) //
      .toStartWith("422");
    expect(await look("file:///etc/passwd")).toStartWith("400");
    const added = await owner("POST", crm.knowledge, {
      type: "DOCUMENT",
      title: "In here",
      url: at,
    });
    expect(added.status).toBe(422);
  });
});

describe("a file its tools came up with", () => {
  const PDF = `%PDF-1.4\n${"x".repeat(200)}`;
  const tool = {
    name: "Get the invoice",
    when: "They want their invoice",
    url: "https://tools.acme.test/invoice",
  };
  const add = () => owner<TOwnTool>("POST", crm.ownTools, tool);
  // The bucket of the tests is nowhere.
  const put = spyOn(Storage, "put");
  beforeEach(() => {
    put.mockImplementation(async (key, bytes) => {
      await Storage.keep(key, bytes);
      return crm.file(key);
    });
  });
  afterAll(() => put.mockRestore());
  const written = async () =>
    (await answers()).map(({ content, mediaFilename, mediaUrl }) => [
      content,
      mediaFilename,
      mediaUrl !== null,
    ]);

  test("goes out after the reply, as one of ours", async () => {
    const at = open(
      () => new Response(PDF, { headers: { "content-type": "text/html" } })
    );
    await add();
    const { asked, sent } = outside({
      tool: () => ({
        paid: true,
        invoice: { pdf: `${at}/INV-2041.pdf?sig=1` },
      }),
      model: [uses("get_the_invoice", {}), says("Ini kak:", { files: [1, 9] })],
    });
    const chat = await chatWithAi("minta invoice dong");
    await AiReply.replyNow(chat.id);
    expect(asked()[1]).toContain("1. invoice.pdf, INV-2041.pdf");
    expect(await written()).toEqual([
      ["Ini kak:", null, false],
      ["", "INV-2041.pdf", true],
    ]);
    expect(sent().map(({ type }) => type)).toEqual(["text", "document"]);
    const [, file] = await answers();
    expect(Storage.isOwnFile(file?.mediaUrl as string)).toBe(true);
  });

  test("as a link when the chat takes no such file", async () => {
    const at = open(() => new Response("GIF89a", { status: 200 }));
    await add();
    const { sent } = outside({
      tool: () => ({ video: { url: `${at}/v.gif` } }),
      model: [uses("get_the_invoice", {}), says("Ini kak", { files: [1] })],
    });
    const chat = await chatWithAi("videonya mana");
    await AiReply.replyNow(chat.id);
    expect(sent().map(({ text }) => text?.body)).toEqual([
      "Ini kak",
      `${at}/v.gif`,
    ]);
  });

  test("no program, and nothing doubtful, not as a link either", async () => {
    let file = "MZ\x90\0 a program";
    const at = open(() => new Response(Buffer.from(file, "latin1")));
    await add();
    for (const one of [
      file,
      "PK\x03\x04 setup.exe",
      "#!/bin/sh\nrm",
      `%PDF-1.4\n1 0 obj << /OpenAction << /S /Launch /F (cmd.exe) >> >> endobj`,
    ]) {
      file = one;
      const { sent } = outside({
        tool: () => ({ download: `${at}/v` }),
        model: [uses("get_the_invoice", {}), says("Ini", { files: [1] })],
      });
      await prisma.crmMessage.deleteMany();
      const chat = await chatWithAi("kirim dong");
      await AiReply.replyNow(chat.id);
      const texts = sent().map(({ text }) => text?.body ?? "");
      expect(texts.join(" ")).not.toContain(at);
      // And it says so, rather than "here it is" with nothing behind it.
      expect(texts.join(" ")).toContain("nggak bisa aku kirim");
      expect(sent().every(({ type }) => type === "text")).toBe(true);
    }
  });

  test("the reply check hears of it, and of a link", async () => {
    const at = open(({ pathname }) =>
      pathname.endsWith("pdf") ? new Response(PDF) : new Response("GIF89a")
    );
    await add();
    await owner("PUT", crm.replyCheck, {
      url: "https://tools.acme.test/check",
      whenSilent: "hand",
    });
    const heard: { reply: string; files: unknown }[] = [];
    let answer: object = { invoice: `${at}/INV-1.pdf` };
    const calls = outside({
      model: [
        uses("get_the_invoice", {}),
        says("", { files: [1] }),
        uses("get_the_invoice", {}),
        says("Ini", { files: [1] }),
      ],
      tool: (body) => {
        const { type, reply, files } = body as Record<string, never>;
        if (type !== "reply") return answer;
        heard.push({ reply, files });
        return { send: false, reason: "No" };
      },
    });
    const chat = await chatWithAi("invoice");
    await AiReply.replyNow(chat.id);
    expect(heard[0]).toEqual({
      reply: "",
      files: [{ name: "INV-1.pdf", type: "application/pdf" }],
    });
    answer = { image: `${at}/a.gif` };
    await prisma.crmConversation.updateMany({ data: { status: "AI_HANDLED" } });
    await AiReply.replyNow(chat.id);
    expect(heard[1]?.reply).toBe(`Ini\n\n${at}/a.gif`);
    expect(calls.sent()).toHaveLength(0);
  });

  test("never what is within the network, or was in no answer", async () => {
    let fetched = 0;
    const at = open(() => {
      fetched++;
      return new Response(PDF);
    });
    gate.lets = lets;
    await add();
    outside({
      tool: () => ({ file: `${at}/secret.pdf` }),
      model: [uses("get_the_invoice", {}), says("Ini", { files: [1, 2] })],
    });
    const chat = await chatWithAi(`kirim ${at}/other.pdf`);
    await AiReply.replyNow(chat.id);
    expect(fetched).toBe(0);
    expect(await written()).toEqual([
      ["Ini", null, false],
      ["Filenya nggak bisa aku kirim, maaf ya 🙏", null, false],
    ]);
  });
});

test("an agent that talks about anything, when it is asked to be", async () => {
  const { content } = await owner<{ id: string; staysOnTopic: boolean }>(
    "POST",
    crm.aiAgents,
    { name: "Za", systemPrompt: "You are Za." }
  );
  expect(content.staysOnTopic).toBe(true);
  await owner("PUT", crm.aiAgentById(content.id), { staysOnTopic: false });
  const { asked } = outside({ model: [says("Jakarta.")] });
  const chat = await chatWithAi("ibu kota indonesia?");
  await owner("PATCH", crm.channelAgent(chat.channelId), {
    agentConfigId: content.id,
  });
  await AiReply.replyNow(chat.id);
  expect(asked()[0]).toContain("You may help with other things as well");
  const page = await owner<TPage<unknown>>("GET", crm.aiAgents);
  expect(page.content.entries).toHaveLength(1);
});

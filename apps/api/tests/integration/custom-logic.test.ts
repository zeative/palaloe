import { beforeEach, describe, expect, test } from "bun:test";
import { createHmac } from "node:crypto";
import {
  apiUrl,
  OPEN_BASE,
  type TActivityPage,
  type TApiKeyRequest,
  type TApiKeys,
  type TDelivery,
  type TNewApiKey,
  type TOpenContact,
  type TOpenDeal,
  type TOpenError,
  type TOpenEvent,
  type TOpenList,
  type TOpenMessage,
  type TOpenOptions,
  type TOpenTask,
  type TOwnTool,
  type TOwnToolRequest,
  type TReplyCheck,
  type TServiceTry,
  type TTimelinePage,
  type TWebhook,
  type TWebhookEvent,
} from "@palaloe/contracts";
import * as AiReply from "$modules/crm/ai-reply";
import { typingTime } from "$modules/crm/reply";
import * as Webhooks from "$modules/developers/webhooks.service";
import { prisma } from "$pkg/prisma";
import * as Service from "$pkg/service";
import { openAiSays, stubFetch, type TCall } from "../stub-fetch";
import {
  addPerson,
  app,
  type as,
  receiveWhatsapp,
  signIn,
  useDatabase,
} from "./harness";

/** The four doors to a company's own systems: tools, the reply check, webhooks, the API. */

useDatabase();
typingTime.scale = 0;

const { crm, developers } = apiUrl;
const SARI = "6281234567890";
let owner: ReturnType<typeof as>;

beforeEach(async () => {
  Service.forget();
  Webhooks.forget();
  await addPerson("OWNER", "maya@shop.test");
  owner = (await signIn("maya@shop.test")).call;
});

/** Their own check, as docs/custom-logic.md says to do it. */
async function isFromUs({ headers, body }: TCall) {
  const { content } = await owner<{ key: string }>("GET", developers.signing);
  const secret = Buffer.from(content.key.replace("whsec_", ""), "base64");
  const id = headers.get("webhook-id");
  const at = headers.get("webhook-timestamp");
  const signature = createHmac("sha256", secret)
    .update(`${id}.${at}.${JSON.stringify(body)}`)
    .digest("base64");
  return headers.get("webhook-signature") === `v1,${signature}`;
}
const to = (calls: TCall[], host: string) =>
  calls.filter(({ url }) => url.host === host);

type TWorld = {
  /** What the model says, one after the other. */
  model?: unknown[];
  service?: (call: TCall) => unknown;
};
/** Meta, the model, and the company's own service. */
const world = ({ model = [], service = () => ({}) }: TWorld = {}) =>
  stubFetch((call) => {
    const { url } = call;
    if (url.host.endsWith("acme.test")) return service(call);
    if (url.pathname.endsWith("/responses")) {
      return openAiSays(model.shift());
    }
    if (url.pathname.endsWith("/embeddings")) {
      return { data: [{ index: 0, embedding: new Array(512).fill(0.1) }] };
    }
    return { messages: [{ id: `wamid.${Math.random()}` }], success: true };
  });
const uses = (name: string, args: unknown) => ({
  content: null,
  tool_calls: [
    {
      id: `t-${name}`,
      type: "function",
      function: { name, arguments: JSON.stringify(args) },
    },
  ],
});
const says = (reply: string) => ({
  content: JSON.stringify({ verdict: "answer", reply, excerpts: [] }),
});
const chatWithAi = async (text: string) => {
  await receiveWhatsapp({ from: SARI, text });
  await prisma.crmChannel.updateMany({ data: { chatbotEnabled: true } });
  const chat = await prisma.crmConversation.findFirstOrThrow();
  await prisma.crmConversation.update({
    where: { id: chat.id },
    data: { status: "AI_HANDLED" },
  });
  return chat;
};
const answers = () =>
  prisma.crmMessage.findMany({
    where: { sender: "AI" },
    orderBy: { createdAt: "asc" },
  });

describe("what the AI asks of the company's service", () => {
  const MEMBER: TOwnToolRequest = {
    name: "Check membership",
    when: "The customer asks whether they are a member, or since when",
    url: "https://acme.test/membership",
    key: "their-key",
    inputs: [
      { name: "Member number", kind: "text", about: "Like A-102" },
      { name: "since", kind: "date", isRequired: false },
    ],
  };
  const add = (tool: TOwnToolRequest) =>
    owner<TOwnTool>("POST", crm.ownTools, tool);

  test("it is asked with what the customer said, and who they really are", async () => {
    const calls = world({
      model: [
        uses("check_membership", { member_number: "A-102" }),
        says("You are a member since 2024."),
      ],
      service: () => ({ member: true, since: 2024 }),
    });
    const { content } = await add(MEMBER);
    expect(content).toMatchObject({
      key: "check_membership",
      hasKey: true,
      inputs: [{ name: "member_number", isRequired: true }, { name: "since" }],
    });
    const chat = await chatWithAi("Am I a member? My number is A-102");
    await AiReply.replyNow(chat.id);

    const [asked] = to(calls, "acme.test");
    expect(asked?.headers.get("authorization")).toBe("Bearer their-key");
    expect(await isFromUs(asked as TCall)).toBe(true);
    expect(asked?.body).toMatchObject({
      type: "tool",
      tool: "check_membership",
      arguments: { member_number: "A-102" },
      customer: { id: chat.contactId, phone: SARI, channel: "whatsapp" },
      chat: {
        id: chat.id,
        channel: "whatsapp",
        from: SARI,
        isCall: false,
        isGroup: false,
      },
      isTest: false,
    });
    const [first, second] = calls.filter(({ url }) =>
      url.pathname.endsWith("/responses")
    );
    expect(JSON.stringify(first?.body)).toContain(MEMBER.when);
    expect(JSON.stringify(second?.body)).toContain('\\"since\\":2024');
    const [answer] = await answers();
    expect(answer).toMatchObject({
      content: "You are a member since 2024.",
      aiSources: [{ type: "own-tool", name: "Check membership" }],
    });
    expect(
      (await owner<TOwnTool[]>("GET", crm.ownTools)).content[0]
    ).toMatchObject({ runs: 1, problem: null });
  });

  test("what is missing is asked of the customer, not made up", async () => {
    const calls = world({
      model: [
        uses("check_membership", {}),
        says("What is your member number?"),
      ],
    });
    await add(MEMBER);
    const chat = await chatWithAi("Am I a member?");
    await AiReply.replyNow(chat.id);
    expect(to(calls, "acme.test")).toHaveLength(0);
    expect((await answers())[0]?.content).toBe("What is your member number?");
  });

  test("it can want a person to go on with this", async () => {
    world({
      model: [
        uses("check_membership", { member_number: "A-1" }),
        says("A colleague takes over."),
      ],
      service: () => ({ handOver: "A VIP, call them" }),
    });
    await add(MEMBER);
    const chat = await chatWithAi("Hi, A-1 here");
    await AiReply.replyNow(chat.id);
    expect(
      await prisma.crmConversation.findUniqueOrThrow({ where: { id: chat.id } })
    ).toMatchObject({
      status: "ESCALATED",
      escalationReason: "A VIP, call them",
    });
  });

  test("while it is down the AI goes on, and the page says so", async () => {
    world({
      model: [
        uses("check_membership", { member_number: "A-1" }),
        says("I can't see that right now."),
      ],
      service: () => new Response("no", { status: 502 }),
    });
    await add(MEMBER);
    const chat = await chatWithAi("Hi, A-1 here");
    await AiReply.replyNow(chat.id);
    const [answer] = await answers();
    expect(answer?.content).toBe("I can't see that right now.");
    expect(answer?.aiSources).toBeNull();
    expect(
      (await owner<TOwnTool[]>("GET", crm.ownTools)).content[0]?.problem
    ).toBe("It answered with an error (502)");
  });

  test("a draft is only being tried out: nothing is changed for it", async () => {
    const calls = world({ model: [says("Shall I book you in?")] });
    await add({ ...MEMBER, name: "Book a meeting", isAction: true });
    const chat = await chatWithAi("I want to meet");
    const { status } = await owner("POST", crm.conversationDraft(chat.id), {});
    expect(status).toBe(200);
    const asked = calls.find(({ url }) => url.pathname.endsWith("/responses"));
    expect(JSON.stringify(asked?.body)).not.toContain("book_a_meeting");
  });

  test("a key does not go along to another address", async () => {
    const calls = world({ service: () => ({ ok: true }) });
    const { content } = await add(MEMBER);
    const { key: _, ...same } = MEMBER;
    const attempt = (url: string) =>
      owner<TServiceTry>("POST", crm.ownToolTry, {
        id: content.id,
        tool: { ...same, url },
        arguments: { member_number: "A-1" },
        phone: "0812-0000-0001",
      });
    expect((await attempt(MEMBER.url)).content).toMatchObject({
      isFine: true,
      status: 200,
      answer: '{"ok":true}',
    });
    await attempt("https://other-acme.test/membership");
    const [here, there] = calls;
    expect(here?.headers.get("authorization")).toBe("Bearer their-key");
    expect(here?.body).toMatchObject({
      isTest: true,
      customer: { phone: "6281200000001" },
    });
    expect(there?.headers.get("authorization")).toBeNull();
    // Saved with another address, it is gone for good.
    const moved = await owner<TOwnTool>("PUT", crm.ownToolById(content.id), {
      ...same,
      url: "https://other-acme.test/membership",
    });
    expect(moved.content.hasKey).toBe(false);
  });

  test("where it may not lead, and who may set one", async () => {
    const no = async (url: string) =>
      (await add({ ...MEMBER, url })).body.errors[0]?.message;
    expect(await no("http://acme.test/x")).toContain("https://");
    expect(await no("http://169.254.169.254/latest")).toContain("not allowed");
    expect(await no("http://0xA9FEA9FE/latest")).toContain("not allowed");
    expect(await no("https://me:secret@acme.test/x")).toContain("own field");
    expect(await no("ftp://acme.test")).toContain("https://");
    expect((await add({ ...MEMBER, url: "http://crm-service:3000/x" })).status) //
      .toBe(201);
    expect((await add(MEMBER)).status).toBe(409);
    expect((await add({ ...MEMBER, name: "Search products" })).status).toBe(
      409
    );

    await addPerson("ADMIN", "budi@shop.test");
    const admin = (await signIn("budi@shop.test")).call;
    expect((await admin("GET", crm.ownTools)).status).toBe(200);
    expect((await admin("POST", crm.ownTools, MEMBER)).status).toBe(403);
    expect((await admin("GET", developers.keys)).status).toBe(403);
    const { content } = await owner<TActivityPage>(
      "GET",
      `${apiUrl.activity.root}?group=app`
    );
    expect(content.entries[0]).toMatchObject({ kind: "tool_added" });
  });
});

describe("the company's own say on a reply", () => {
  const set = (extra: object = {}) =>
    owner<TReplyCheck>("PUT", crm.replyCheck, {
      url: "https://acme.test/check",
      ...extra,
    });
  const talk = async (service: TWorld["service"]) => {
    const calls = world({
      model: [says("You will surely make 10% a month!")],
      service,
    });
    const chat = await chatWithAi("Is it a good investment?");
    await AiReply.replyNow(chat.id);
    return {
      asked: to(calls, "acme.test"),
      sent: (await answers()).map(({ content }) => content),
      chat: await prisma.crmConversation.findUniqueOrThrow({
        where: { id: chat.id },
      }),
    };
  };

  test("it lets one go", async () => {
    await set();
    const { asked, sent, chat } = await talk(() => ({ send: true }));
    expect(sent).toEqual(["You will surely make 10% a month!"]);
    expect(chat.status).toBe("AI_HANDLED");
    expect(await isFromUs(asked[0] as TCall)).toBe(true);
    expect(asked[0]?.body).toMatchObject({
      type: "reply",
      reply: "You will surely make 10% a month!",
      question: "Is it a good investment?",
      agent: "Customer service",
      history: [{ from: "customer", text: "Is it a good investment?" }],
      customer: { phone: SARI },
    });
  });

  test("or says it another way", async () => {
    await set();
    const { sent } = await talk(() => ({
      send: true,
      reply: "Nobody can promise a return.",
    }));
    expect(sent).toEqual(["Nobody can promise a return."]);
  });

  test("or keeps it back for a person", async () => {
    await set();
    const { sent, chat } = await talk(() => ({
      send: false,
      reason: "Promises a profit",
    }));
    expect(sent).toEqual([]);
    expect(chat).toMatchObject({
      status: "ESCALATED",
      escalationReason: "Held back by the reply check: Promises a profit",
    });
  });

  test("silent, a person takes it, unless the shop would rather send it", async () => {
    await set();
    const down = () => new Response("", { status: 500 });
    const held = await talk(down);
    expect(held.sent).toEqual([]);
    expect(held.chat.status).toBe("ESCALATED");
    expect(
      (await owner<TReplyCheck>("GET", crm.replyCheck)).content.problem
    ).toContain("500");

    await prisma.crmMessage.deleteMany();
    await set({ whenSilent: "send" });
    // Something that is no answer at all counts as silence too.
    const sent = await talk(() => ({ ok: true }));
    expect(sent.sent).toHaveLength(1);
  });

  test("off, nobody is asked", async () => {
    await set();
    await owner("PATCH", crm.replyCheck, { isOn: false });
    const { asked, sent } = await talk(() => ({ send: false }));
    expect(asked).toHaveLength(0);
    expect(sent).toHaveLength(1);
  });

  test("it is tried before it is kept", async () => {
    world({ service: () => ({ fine: true }) });
    const { content } = await owner<TServiceTry>("POST", crm.replyCheckTry, {
      check: { url: "https://acme.test/check" },
      reply: "Hello",
    });
    expect(content.isFine).toBe(false);
    expect(content.answer).toContain('{"send": true}');
    expect(await prisma.replyCheck.count()).toBe(0);
  });
});

describe("what the company's systems are told", () => {
  const add = (events: TWebhookEvent[], url = "https://acme.test/hook") =>
    owner<TWebhook>("POST", developers.webhooks, { url, events });
  const told = (calls: TCall[]) =>
    to(calls, "acme.test").map(({ body }) => body as TOpenEvent);

  test("someone writes: a contact, a message, signed", async () => {
    const calls = world();
    await add(["contact.created", "message.received"]);
    await receiveWhatsapp({ from: SARI, text: "Halo", name: "Sari" });
    await Webhooks.settled();
    const all = told(calls);
    expect(all.map(({ type }) => type).toSorted()).toEqual([
      "contact.created",
      "message.received",
    ]);
    const message = all.find(({ type }) => type === "message.received");
    expect(message).toMatchObject({
      by: { type: "customer", name: null },
      data: {
        message: { from: "customer", text: "Halo", status: null },
        chat: { channel: "whatsapp", status: "team" },
        contact: { name: "Sari", phone: SARI },
      },
    });
    expect(await isFromUs(to(calls, "acme.test")[0] as TCall)).toBe(true);
    // Once each, whatever else is looked up on the way.
    await Webhooks.deliver();
    await Webhooks.settled();
    expect(to(calls, "acme.test")).toHaveLength(2);
  });

  test("the team changes something: what, and who did it", async () => {
    const calls = world();
    await receiveWhatsapp({ from: SARI, text: "Halo", name: "Sari" });
    const contact = await prisma.crmContact.findFirstOrThrow();
    await prisma.crmDealStage.create({
      data: { id: "d1", name: "Talking", colour: "blue", position: 0 },
    });
    await add([
      "contact.updated",
      "deal.created",
      "deal.updated",
      "deal.won",
      "task.done",
      "chat.updated",
    ]);
    await owner("PUT", crm.contactById(contact.id), {
      name: contact.name,
      tags: ["vip"],
    });
    const deal = await owner<{ id: string }>("POST", crm.deals, {
      name: "20 shirts",
      contactId: contact.id,
      amount: 3_000_000,
    });
    await owner("PUT", crm.dealById(deal.content.id), { status: "won" });
    const task = await owner<{ id: string }>("POST", crm.tasks, {
      title: "Send it",
      contactId: contact.id,
    });
    await owner("PUT", crm.taskById(task.content.id), { isDone: true });
    const chat = await prisma.crmConversation.findFirstOrThrow();
    await owner("PATCH", crm.conversationStatus(chat.id), {
      status: "RESOLVED",
    });
    await Webhooks.settled();
    const all = told(calls);
    const of = (type: string) => all.filter((one) => one.type === type);
    const by = { type: "team", name: "maya@shop.test" };
    expect(of("contact.updated")).toHaveLength(1);
    expect(of("contact.updated")[0]).toMatchObject({
      by,
      data: { changed: ["tags"], contact: { tags: ["vip"] } },
    });
    expect(of("deal.created")[0]?.data).toMatchObject({
      deal: { name: "20 shirts", amount: 3_000_000, status: "open" },
      contact: { phone: SARI },
    });
    // Won is won, and not a change as well.
    expect(of("deal.updated")).toHaveLength(0);
    expect(of("deal.won")[0]).toMatchObject({
      by,
      data: { deal: { status: "won", currency: "IDR" } },
    });
    expect(of("task.done")).toHaveLength(1);
    expect(of("chat.updated")[0]?.data).toMatchObject({
      chat: { status: "ended" },
    });
  });

  test("a file full of people is told one by one", async () => {
    const calls = world();
    await add(["contact.created"]);
    await owner("POST", crm.contactsImport, {
      rows: Array.from({ length: 60 }, (_, i) => ({
        name: `Person ${i}`,
        phone: `62812000000${String(i).padStart(2, "0")}`,
      })),
    });
    await Webhooks.settled();
    const all = told(calls);
    expect(new Set(all.map(({ id }) => id)).size).toBe(60);
    expect(all[0]?.by).toEqual({ type: "team", name: "maya@shop.test" });
  });

  test("what an automation writes is not whoever set it off", async () => {
    const calls = world();
    await receiveWhatsapp({ from: SARI, text: "Halo", name: "Sari" });
    await add(["message.sent"]);
    await owner("POST", crm.automations, {
      trigger: "tag",
      conditions: [],
      actions: [{ type: "message", text: "Welcome!" }],
    });
    const { id, name } = await prisma.crmContact.findFirstOrThrow();
    await owner("PUT", crm.contactById(id), { name, tags: ["vip"] });
    for (let i = 0; i < 100 && told(calls).length === 0; i++) {
      await Bun.sleep(20);
    }
    expect(told(calls)[0]).toMatchObject({
      by: { type: "automation", name: null },
      data: { message: { from: "automation", text: "Welcome!" } },
    });
  });

  test("one that is down is told later, in the same words", async () => {
    let isUp = false;
    const calls = world({
      service: () =>
        isUp ? { ok: true } : new Response("down", { status: 503 }),
    });
    const { content: hook } = await add(["contact.created"]);
    await receiveWhatsapp({ from: SARI, text: "Halo" });
    await Webhooks.settled();
    const waiting = await prisma.webhookDelivery.findFirstOrThrow();
    expect(waiting).toMatchObject({
      state: "waiting",
      attempts: 1,
      status: 503,
    });
    expect(
      (await owner<TWebhook[]>("GET", developers.webhooks)).content[0]?.problem
    ).toBe("It answered with an error (503)");

    isUp = true;
    // Not before its time.
    await Webhooks.deliver();
    await Webhooks.settled();
    expect(to(calls, "acme.test")).toHaveLength(1);
    await prisma.webhookDelivery.updateMany({ data: { nextAt: new Date() } });
    await Webhooks.deliver();
    await Webhooks.settled();
    const [first, second] = to(calls, "acme.test");
    expect(second?.body).toEqual(first?.body);
    expect(second?.headers.get("webhook-id")).toBe(
      first?.headers.get("webhook-id") as string
    );
    const { content } = await owner<TDelivery[]>(
      "GET",
      developers.deliveries(hook.id)
    );
    expect(content).toHaveLength(1);
    expect(content[0]).toMatchObject({ state: "done", attempts: 2 });
    expect(
      (await owner<TWebhook[]>("GET", developers.webhooks)).content[0]?.problem
    ).toBeNull();
  });

  test("a slow one holds up nobody else, and one that is gone is let go", async () => {
    const calls = world({
      service: ({ url }) =>
        url.host === "old.acme.test"
          ? new Response("", { status: 410 })
          : { ok: true },
    });
    await add(["contact.created"], "https://old.acme.test/hook");
    await add(["contact.created"]);
    await receiveWhatsapp({ from: SARI, text: "Halo" });
    await Webhooks.settled();
    expect(to(calls, "acme.test")).toHaveLength(1);
    const { content } = await owner<TWebhook[]>("GET", developers.webhooks);
    expect(content.map(({ isOn }) => isOn)).toEqual([false, true]);
  });

  test("it is tried, and sent again when someone asks", async () => {
    const calls = world();
    const { content: hook } = await add(["contact.created"]);
    const test = await owner<TDelivery>(
      "POST",
      developers.webhookTest(hook.id)
    );
    expect(test.content).toMatchObject({ event: "test", state: "done" });
    await owner("POST", developers.deliveryById(test.content.id));
    expect(to(calls, "acme.test")).toHaveLength(2);
    // Off, nothing goes out, and nothing piles up either.
    await owner("PATCH", developers.webhookById(hook.id), { isOn: false });
    await receiveWhatsapp({ from: SARI, text: "Halo" });
    await Webhooks.settled();
    expect(await prisma.webhookDelivery.count()).toBe(1);
  });

  test("another signing key, and the one before is worth nothing", async () => {
    const calls = world();
    const { content: hook } = await add(["contact.created"]);
    await owner("POST", developers.webhookTest(hook.id));
    await owner("POST", developers.signing);
    await owner("POST", developers.webhookTest(hook.id));
    const [before, after] = to(calls, "acme.test");
    expect(await isFromUs(before as TCall)).toBe(false);
    expect(await isFromUs(after as TCall)).toBe(true);
  });
});

describe("the open API", () => {
  const EVERYTHING = {
    contacts: "edit",
    deals: "edit",
    tasks: "edit",
    inbox: "edit",
  } as const;
  const keyWith = async (access: TApiKeyRequest["access"]) =>
    (
      await owner<TNewApiKey>("POST", developers.keys, {
        name: "Webshop",
        access,
      })
    ).content;
  const asking =
    (key: string, extra: Record<string, string> = {}) =>
    async <T = Record<string, unknown>>(
      method: string,
      path: string,
      body?: unknown
    ) => {
      const response = await app.request(`${OPEN_BASE}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json",
          ...extra,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const text = await response.text();
      return {
        status: response.status,
        headers: response.headers,
        content: JSON.parse(text) as T,
      };
    };
  let shop: ReturnType<typeof asking>;
  let key: TNewApiKey;
  beforeEach(async () => {
    await prisma.crmStage.createMany({
      data: [
        { id: "new", name: "New", colour: "blue", position: 0 },
        { id: "member", name: "Member", colour: "lime", position: 1 },
      ],
    });
    await prisma.crmDealStage.createMany({
      data: [
        { id: "d1", name: "Talking", colour: "blue", position: 0 },
        { id: "d2", name: "Offer sent", colour: "lime", position: 1 },
      ],
    });
    key = await keyWith(EVERYTHING);
    shop = asking(key.key);
  });

  test("a key is seen once, does what it may, and is gone at once", async () => {
    const me = await shop("GET", "/me");
    expect(me.content).toMatchObject({ name: "Webshop", access: EVERYTHING });
    const { content } = await owner<TApiKeys>("GET", developers.keys);
    expect(JSON.stringify(content)).not.toContain(key.key);
    expect(content.keys[0]).toMatchObject({ hint: key.key.slice(-4) });

    const reader = asking((await keyWith({ contacts: "view" })).key);
    expect((await reader("GET", "/contacts")).status).toBe(200);
    expect(
      (await reader("POST", "/contacts", { phone: SARI })).content
    ).toMatchObject({
      error: "This key may not do that. It needs contacts: edit",
    });
    expect((await reader("GET", "/deals")).status).toBe(403);

    expect((await asking("plk_nonsense")("GET", "/me")).status).toBe(401);
    expect((await shop("GET", "/nowhere")).status).toBe(404);
    // A session is no key, and a key no session.
    const session = await signIn("maya@shop.test");
    expect((await asking(session.token)("GET", "/me")).status).toBe(401);
    const inside = await app.request(crm.contacts, {
      headers: { Authorization: `Bearer ${key.key}` },
    });
    expect(inside.status).toBe(401);

    await owner("DELETE", developers.keyById(key.id));
    expect((await shop("GET", "/me")).status).toBe(401);
  });

  test("nobody gives a key more than they have", async () => {
    const role = await owner<{ id: string }>("POST", apiUrl.team.roles, {
      name: "Integrator",
      access: { connections: "edit", contacts: "view" },
    });
    await addPerson(role.content.id, "budi@shop.test");
    const budi = (await signIn("budi@shop.test")).call;
    const ask = (access: object) =>
      budi("POST", developers.keys, { name: "Mine", access });
    expect((await ask({ contacts: "view" })).status).toBe(201);
    expect((await ask({ contacts: "edit" })).status).toBe(403);
    expect((await ask({ deals: "view" })).status).toBe(403);
  });

  test("a contact is saved by what is known of them", async () => {
    await owner("POST", crm.fields, {
      subject: "contact",
      name: "Batch",
      kind: "choice",
      options: ["12", "13"],
    });
    const first = await shop<TOpenContact>("POST", "/contacts", {
      externalId: "M-1",
      phone: "0812-3456-7890",
      instagram: "@sari.w",
      name: "Sari",
      stage: "member",
      addTags: ["batch-12"],
      company: "Acme",
      owner: "maya@shop.test",
      fields: { batch: "12" },
    });
    expect(first.status).toBe(201);
    expect(first.content).toMatchObject({
      externalId: "M-1",
      phone: SARI,
      instagram: "sari.w",
      stage: "Member",
      tags: ["batch-12"],
      company: "Acme",
      owner: "maya@shop.test",
      fields: { Batch: "12" },
    });
    // A new number, the same person.
    const second = await shop<TOpenContact>("POST", "/contacts", {
      externalId: "M-1",
      phone: "6281299990000",
      addTags: ["paid"],
      removeTags: ["batch-12"],
    });
    expect(second.status).toBe(200);
    expect(second.content).toMatchObject({
      id: first.content.id,
      phone: "6281299990000",
      name: "Sari",
      tags: ["paid"],
    });
    const found = await shop<TOpenList<TOpenContact>>(
      "GET",
      "/contacts?phone=%2B62812-9999-0000"
    );
    expect(found.content.entries).toHaveLength(1);

    const no = async (body: object) =>
      (await shop<{ error: string }>("POST", "/contacts", body)).content.error;
    expect(await no({ name: "Nobody" })).toContain("Say who it is");
    expect(await no({ externalId: "M-9" })).toContain("Give a phone");
    expect(await no({ phone: SARI, stage: "Gold" })).toBe(
      'There is no stage "Gold". There is: New, Member'
    );
    expect(await no({ phone: SARI, fields: { Shoe: 42 } })).toContain(
      'There is no field "Shoe"'
    );
    expect(await no({ phone: SARI, fields: { Batch: "99" } })).toContain(
      "Pick one"
    );
    expect(await no({ phone: "6281299990000", externalId: "M-2" })).toBe(
      "Sari is M-1, not M-2"
    );
    expect(await no({ phone: SARI, shoe: 1 })).toContain("not accepted");
  });

  test("someone who wrote first is the same one", async () => {
    world();
    await receiveWhatsapp({ from: SARI, text: "Halo", name: "Sari" });
    const { status, content } = await shop<TOpenContact>("POST", "/contacts", {
      externalId: "M-1",
      phone: SARI,
    });
    expect(status).toBe(200);
    expect(content).toMatchObject({ name: "Sari", externalId: "M-1" });
    expect(await prisma.crmContact.count()).toBe(1);
  });

  test("a list is kept in step, page by page", async () => {
    const people = Array.from({ length: 5 }, (_, i) => ({
      externalId: `M-${i}`,
      phone: `628120000000${i}`,
    }));
    const { content } = await shop<{
      results: { id?: string; error?: string }[];
    }>("POST", "/contacts/batch", { contacts: [...people, { phone: "12" }] });
    expect(content.results.slice(0, 5).every(({ id }) => id)).toBe(true);
    expect(content.results[5]).toEqual({
      error: "phone: Not a phone number. Like 6281234567890",
    });
    const seen: string[] = [];
    let after = "";
    for (;;) {
      const page = await shop<TOpenList<TOpenContact>>(
        "GET",
        `/contacts?limit=2${after && `&after=${after}`}`
      );
      seen.push(
        ...page.content.entries.map(({ externalId }) => `${externalId}`)
      );
      if (!page.content.next) break;
      after = page.content.next;
    }
    expect(seen).toEqual(people.map(({ externalId }) => externalId));
  });

  test("an order is a deal, and is won when it is paid", async () => {
    await shop("POST", "/contacts", { phone: SARI, name: "Sari" });
    const order = {
      externalId: "INV-1",
      name: "Linen shirt",
      amount: 289_000,
      contact: { phone: SARI },
      stage: "offer sent",
    };
    const made = await shop<TOpenDeal>("POST", "/deals", order);
    expect(made.status).toBe(201);
    expect(made.content).toMatchObject({
      stage: "Offer sent",
      status: "open",
      currency: "IDR",
    });
    const paid = await shop<TOpenDeal>("POST", "/deals", {
      ...order,
      status: "won",
    });
    expect(paid.status).toBe(200);
    expect(paid.content).toMatchObject({ id: made.content.id, status: "won" });
    // Only what is new, by the shop's own ID: the rest stays.
    const back = await shop<TOpenDeal>("POST", "/deals", {
      externalId: "INV-1",
      status: "open",
    });
    expect(back.status).toBe(200);
    expect(back.content).toMatchObject({
      id: made.content.id,
      name: "Linen shirt",
      amount: 289_000,
      status: "open",
    });
    await shop("POST", "/deals", { externalId: "INV-1", status: "won" });
    const nameless = await shop<TOpenError>("POST", "/deals", {
      externalId: "INV-9",
      status: "won",
    });
    expect(nameless.status).toBe(400);
    expect(nameless.content.error).toContain("INV-9 yet");
    expect(nameless.content.fields[0]?.field).toBe("name");
    const late = await shop<TOpenDeal>("POST", "/deals", {
      name: "From last year",
      externalId: "INV-0",
      status: "lost",
      lostReason: "Too expensive",
    });
    expect(late.content).toMatchObject({
      status: "lost",
      lostReason: "Too expensive",
    });
    expect(
      (
        await shop<{ error: string }>("POST", "/deals", {
          name: "X",
          contact: { phone: "6281100000000" },
        })
      ).content.error
    ).toContain("Save them first");

    // Who did it is on their page.
    const contact = await prisma.crmContact.findFirstOrThrow();
    const { content } = await owner<TTimelinePage>(
      "GET",
      crm.contactTimeline(contact.id)
    );
    expect(content.entries[0]).toMatchObject({
      kind: "event",
      event: "deal-won",
      doer: { by: "api", name: "Webshop" },
    });
  });

  test("tasks and notes", async () => {
    expect((await shop<TOpenError>("POST", "/tasks", {})).content.error).toBe(
      "title: This is missing"
    );
    const { content: contact } = await shop<TOpenContact>("POST", "/contacts", {
      phone: SARI,
    });
    const task = await shop<TOpenTask>("POST", "/tasks", {
      title: "Call back",
      contact: { phone: SARI },
      dueAt: "2030-01-15T14:00:00+07:00",
      assignedTo: "maya@shop.test",
    });
    expect(task.content).toMatchObject({
      contactId: contact.id,
      dueAt: "2030-01-15T07:00:00.000Z",
      assignedTo: "maya@shop.test",
    });
    const done = await shop<TOpenTask>("PATCH", `/tasks/${task.content.id}`, {
      isDone: true,
    });
    expect(done.content.doneAt).not.toBeNull();
    expect(done.content.assignedTo).toBe("maya@shop.test");
    expect(
      (await shop("POST", `/contacts/${contact.id}/notes`, { text: "Paid" }))
        .status
    ).toBe(201);
    expect(await prisma.crmNote.findFirstOrThrow()).toMatchObject({
      text: "Paid\n\nWebshop",
      authorId: null,
    });
    expect((await shop("DELETE", `/contacts/${contact.id}`)).status).toBe(200);
    expect(await prisma.crmTask.count()).toBe(0);
  });

  test("it writes to a customer, and reads the chat", async () => {
    const calls = world();
    await receiveWhatsapp({ from: SARI, text: "Halo", name: "Sari" });
    const sent = await shop<TOpenMessage>("POST", "/messages", {
      to: { phone: SARI },
      text: "Your order is on its way",
    });
    expect(sent.status).toBe(201);
    expect(sent.content).toMatchObject({ from: "automation", status: "sent" });
    expect(
      calls.filter(({ url }) => url.pathname.endsWith("/messages")).length
    ).toBeGreaterThan(0);
    const { content } = await shop<TOpenList<TOpenMessage>>(
      "GET",
      `/chats/${sent.content.chatId}/messages`
    );
    expect(content.entries.map(({ text }) => text)).toEqual([
      "Your order is on its way",
      "Halo",
    ]);
    const chat = await shop("PATCH", `/chats/${sent.content.chatId}`, {
      status: "ended",
      assignedTo: "maya@shop.test",
    });
    expect(chat.content).toMatchObject({
      status: "ended",
      assignedTo: "maya@shop.test",
    });
    // A day later only a template gets through.
    await prisma.crmConversation.updateMany({
      data: { lastInboundAt: new Date(Date.now() - 25 * 60 * 60_000) },
    });
    const late = await shop<{ error: string }>("POST", "/messages", {
      to: { phone: SARI },
      text: "Hello?",
    });
    expect(late.status).toBe(422);
    expect(late.content.error).toContain("24-hour");
  });

  test("a template reaches someone who never wrote", async () => {
    const calls = world();
    const channel = await prisma.crmChannel.findFirstOrThrow({
      where: { type: "WHATSAPP" },
    });
    await prisma.crmTemplate.create({
      data: {
        id: "t1",
        name: "order_shipped",
        displayName: "Order shipped",
        category: "UTILITY",
        language: "id",
        status: "APPROVED",
        bodyText: "Pesanan {{order}} sudah dikirim",
        bodyVariables: ["order"],
        channelId: channel.id,
      },
    });
    await shop("POST", "/contacts", { phone: SARI, name: "Sari" });
    const send = (variables: object) =>
      shop<TOpenMessage & { error?: string }>("POST", "/messages", {
        to: { phone: SARI },
        template: { name: "order_shipped", variables },
      });
    expect((await send({})).content.error).toBe(
      'The template wants a value for "order"'
    );
    const { content } = await send({ order: "INV-1" });
    expect(content).toMatchObject({
      text: "Pesanan INV-1 sudah dikirim",
      status: "sent",
    });
    expect(
      calls.find(({ url }) => url.pathname.endsWith("/messages"))?.body
    ).toMatchObject({
      type: "template",
      template: { name: "order_shipped", language: { code: "id" } },
    });
  });

  test("asked twice, it is done once", async () => {
    const again = asking(key.key, { "Idempotency-Key": "order-1" });
    const one = await again("POST", "/deals", { name: "Shirt" });
    const two = await again("POST", "/deals", { name: "Shirt" });
    expect(two).toMatchObject({ status: 201, content: one.content });
    expect(await prisma.crmDeal.count()).toBe(1);
    // What was refused may be tried again with the same one.
    const fixed = asking(key.key, { "Idempotency-Key": "order-2" });
    expect((await fixed("POST", "/deals", {})).status).toBe(400);
    expect((await fixed("POST", "/deals", { name: "Hat" })).status).toBe(201);
  });

  test("what it changes sets off automations and webhooks too", async () => {
    const calls = world();
    await receiveWhatsapp({ from: SARI, text: "Halo", name: "Sari" });
    await owner("POST", crm.automations, {
      trigger: "tag",
      conditions: [{ field: "tag", is: true, values: ["paid"] }],
      actions: [{ type: "message", text: "Thanks {name}, we got it!" }],
    });
    await owner("POST", developers.webhooks, {
      url: "https://acme.test/hook",
      events: ["contact.updated", "message.sent"],
    });
    await shop("POST", "/contacts", { phone: SARI, addTags: ["paid"] });
    for (let i = 0; i < 100; i++) {
      if (await prisma.crmMessage.count({ where: { isAutomatic: true } }))
        break;
      await Bun.sleep(10);
    }
    await Bun.sleep(50);
    await Webhooks.settled();
    const all = to(calls, "acme.test").map(({ body }) => body as TOpenEvent);
    expect(all.find(({ type }) => type === "contact.updated")).toMatchObject({
      by: { type: "api", name: "Webshop" },
      data: { changed: ["tags"] },
    });
    expect(all.find(({ type }) => type === "message.sent")?.data).toMatchObject(
      { message: { text: "Thanks Sari, we got it!" } }
    );
  });

  test("it says what there is, and describes itself", async () => {
    const { content } = await shop<TOpenOptions>("GET", "/options");
    expect(content).toMatchObject({
      stages: ["New", "Member"],
      dealStages: ["Talking", "Offer sent"],
      currency: "IDR",
      team: [{ name: "maya", email: "maya@shop.test" }],
    });
    const response = await app.request(`${OPEN_BASE}/openapi.json`);
    const file = (await response.json()) as {
      openapi: string;
      paths: Record<string, unknown>;
      components: { schemas: Record<string, unknown> };
    };
    expect(file.openapi).toBe("3.1.0");
    // Whatever is referred to is there.
    const named = [
      ...JSON.stringify(file).matchAll(/#\/components\/schemas\/(\w+)/g),
    ].map(([, name]) => name as string);
    expect(named.length).toBeGreaterThan(20);
    for (const name of named)
      expect(file.components.schemas).toHaveProperty(name);
  });

  test("too much at once is slowed down", async () => {
    const answers = await Promise.all(
      Array.from({ length: 320 }, () => shop("GET", "/me"))
    );
    const refused = answers.filter(({ status }) => status === 429);
    expect(refused.length).toBeGreaterThan(5);
    expect(Number(refused[0]?.headers.get("retry-after"))).toBeGreaterThan(0);
  });
});

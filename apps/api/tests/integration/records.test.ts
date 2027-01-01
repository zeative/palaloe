import { beforeEach, describe, expect, test } from "bun:test";
import {
  apiUrl,
  type TAutomation,
  type TAutomationRequest,
  type TCompany,
  type TContactFill,
  type TCrmContact,
  type TCrmConversation,
  type TCrmImportResult,
  type TCrmOverview,
  type TDeal,
  type TDealBoard,
  type TDealPage,
  type TField,
  type TNote,
  type TPage,
  type TTask,
  type TTaskCounts,
  type TTimelineEntry,
  type TTimelinePage,
} from "@palaloe/contracts";
import * as AiReply from "$modules/crm/ai-reply";
import { typingTime } from "$modules/crm/reply";
import * as Tasks from "$modules/crm/tasks.service";
import { prisma } from "$pkg/prisma";
import { openAiSays, stubFetch } from "../stub-fetch";
import {
  addPerson,
  app,
  type as,
  receiveWhatsapp,
  signIn,
  useDatabase,
} from "./harness";

/** What is known of customers beside their chats. */

useDatabase();
typingTime.scale = 0;

const { crm } = apiUrl;
let owner: ReturnType<typeof as>;
let ownerId = "";
let token = "";

beforeEach(async () => {
  await prisma.crmStage.createMany({
    data: [
      { id: "new", name: "New lead", colour: "blue", position: 0 },
      { id: "talking", name: "In contact", colour: "orange", position: 1 },
    ],
  });
  await prisma.crmDealStage.createMany({
    data: [
      { id: "first", name: "New", colour: "blue", position: 0 },
      { id: "offer", name: "Offer sent", colour: "violet", position: 1 },
    ],
  });
  ownerId = (await addPerson("OWNER", "maya@shop.test")).id;
  ({ call: owner, token } = await signIn("maya@shop.test"));
});

const addContact = async (name = "Sari", more: Record<string, unknown> = {}) =>
  (
    await owner<TCrmContact>("POST", crm.contacts, {
      name,
      category: "WHATSAPP",
      noWhatsapp: "+6281234567890",
      ...more,
    })
  ).content;
const addDeal = async (data: Record<string, unknown> = {}) =>
  (await owner<TDeal>("POST", crm.deals, { name: "Uniforms", ...data }))
    .content;
const addTask = async (data: Record<string, unknown> = {}) =>
  (await owner<TTask>("POST", crm.tasks, { title: "Call them", ...data }))
    .content;
const story = async (path: string, call = owner) =>
  (await call<TTimelinePage>("GET", path)).content.entries;
/** What happened, in a word each, the newest first. */
const said = (entries: TTimelineEntry[]) =>
  entries.map((one) => (one.kind === "event" ? one.event : one.kind));
/** Until what runs beside the request is through. */
async function soon<T>(look: () => Promise<T | null | undefined | false>) {
  for (let i = 0; i < 100; i++) {
    const found = await look();
    if (found) return found;
    await Bun.sleep(20);
  }
  throw new Error("It never came");
}

describe("fields of the shop's own", () => {
  const addField = async (data: Record<string, unknown>) =>
    (await owner<TField>("POST", crm.fields, { subject: "contact", ...data }))
      .content;

  test("hold what fits them, and nothing else", async () => {
    const size = await addField({
      name: "Size",
      kind: "choice",
      options: ["S", "M", "M"],
    });
    expect(size.options).toEqual(["S", "M"]);
    const budget = await addField({ name: "Budget", kind: "number" });
    const { id } = await addContact("Sari", {
      fields: { [size.id]: "m", [budget.id]: "Rp 1.250.000" },
    });
    const read = async () =>
      (await owner<TCrmContact>("GET", crm.contactById(id))).content.fields;
    expect(await read()).toEqual({ [size.id]: "M", [budget.id]: 1_250_000 });

    const wrong = await owner("PUT", crm.contactById(id), {
      fields: { [size.id]: "XXL" },
    });
    expect(wrong.status).toBe(422);
    expect(wrong.body.errors[0]?.message).toBe("Size: Pick one of the choices");

    // One is taken out, one is left as it is, one is not there at all.
    await owner("PUT", crm.contactById(id), {
      fields: { [budget.id]: null, gone: "x" },
    });
    expect(await read()).toEqual({ [size.id]: "M" });

    // With the field goes what was in it.
    await owner("DELETE", crm.fieldById(size.id));
    expect(await read()).toEqual({});
  });

  test("keep the order they are given, each subject its own", async () => {
    const a = await addField({ name: "A", kind: "text" });
    const b = await addField({ name: "B", kind: "text" });
    const other = await addField({ subject: "deal", name: "C", kind: "date" });
    await owner("PUT", crm.fieldOrder, {
      subject: "contact",
      ids: [b.id, a.id],
    });
    const { content } = await owner<TField[]>("GET", crm.fields);
    expect(content.map(({ id }) => id)).toEqual([b.id, a.id, other.id]);
    const empty = await owner("POST", crm.fields, {
      subject: "deal",
      name: "Size",
      kind: "choice",
    });
    expect(empty.status).toBe(400);
  });
});

describe("companies", () => {
  test("have people, who stay when it goes", async () => {
    const { content: company } = await owner<TCompany>("POST", crm.companies, {
      name: "Hotel Senja",
      website: "senja.example",
    });
    const twice = await owner("POST", crm.companies, { name: "hotel senja" });
    expect(twice.status).toBe(409);
    const contact = await addContact("Sari", { companyId: company.id });
    expect(contact.company).toEqual({ id: company.id, name: "Hotel Senja" });

    const page = await owner<TPage<TCompany>>(
      "GET",
      `${crm.companies}?search=senja`
    );
    expect(page.content.entries[0]?.contacts).toBe(1);
    const found = await owner<TPage<TCrmContact>>(
      "GET",
      `${crm.contacts}?filters=${encodeURIComponent(JSON.stringify({ company: company.id }))}`
    );
    expect(found.content.totalData).toBe(1);

    expect((await owner("DELETE", crm.companyById(company.id))).status).toBe(
      200
    );
    const { content } = await owner<TCrmContact>(
      "GET",
      crm.contactById(contact.id)
    );
    expect(content.company).toBeNull();
  });
});

describe("the story of a contact", () => {
  test("has everything in it, the newest first", async () => {
    await receiveWhatsapp({ from: "6281234567890", text: "Hi" });
    await receiveWhatsapp({ from: "6281234567890", text: "Is it in stock?" });
    const [chat] = (
      await owner<TPage<TCrmConversation>>("GET", crm.conversations)
    ).content.entries;
    const id = chat!.contactId;
    await owner("PUT", crm.contactById(id), {
      stageId: "talking",
      tags: ["vip"],
      ownerId,
    });
    await owner<TNote>("POST", crm.contactNotes(id), { text: "Likes linen" });
    const task = await addTask({ contactId: id });
    await owner("PUT", crm.taskById(task.id), { isDone: true });
    const deal = await addDeal({ contactId: id });
    await owner("POST", crm.dealNotes(deal.id), { text: "Wants 20" });

    const entries = await story(crm.contactTimeline(id));
    expect(said(entries)).toEqual([
      "note",
      "deal-added",
      "task",
      "note",
      "owner",
      "tags",
      "stage",
      "chat",
      "added",
    ]);
    expect(entries.find(({ kind }) => kind === "chat")).toMatchObject({
      conversationId: chat!.id,
      theirs: 2,
      ours: 0,
      hasAi: false,
      last: "Is it in stock?",
    });
    expect(entries.at(-3)).toMatchObject({
      event: "stage",
      doer: { by: "team", userId: ownerId },
      from: { name: "New lead", colour: "blue" },
      to: { name: "In contact", colour: "orange" },
    });
    expect(entries[0]).toMatchObject({
      note: { text: "Wants 20", authorId: ownerId },
      deal: { id: deal.id },
    });

    // Each part is only for who may see it.
    await prisma.teamRole.create({
      data: { id: "front", name: "Front", access: { contacts: "view" } },
    });
    await addPerson("front", "ani@shop.test");
    const { call } = await signIn("ani@shop.test");
    expect(said(await story(crm.contactTimeline(id), call))).toEqual([
      "note",
      "owner",
      "tags",
      "stage",
      "added",
    ]);
  });

  test("comes in parts, and none of it twice or not at all", async () => {
    const { id } = await addContact();
    await prisma.crmNote.createMany({
      data: Array.from({ length: 70 }, (_, i) => ({
        id: `note-${String(i).padStart(3, "0")}`,
        text: `${i}`,
        contactId: id,
        // Two at every moment, the way an import would leave them.
        createdAt: new Date(Date.now() - 60_000 - Math.floor(i / 2) * 1000),
      })),
    });
    const seen: string[] = [];
    let next: string | null = null;
    do {
      const query: string = next ? `?before=${encodeURIComponent(next)}` : "";
      const page = await owner<TTimelinePage>(
        "GET",
        crm.contactTimeline(id) + query
      );
      seen.push(...page.content.entries.map((one) => one.id));
      next = page.content.next;
    } while (next);
    expect(seen).toHaveLength(71);
    expect(new Set(seen).size).toBe(71);
  });

  test("a note is changed by who wrote it, and deleted by them or the owner", async () => {
    const { id } = await addContact();
    await addPerson("AGENT", "budi@shop.test");
    const { call: budi } = await signIn("budi@shop.test");
    const { content: note } = await budi<TNote>("POST", crm.contactNotes(id), {
      text: "Prefers mornings",
    });
    const theirs = await owner("PUT", crm.noteById(note.id), { text: "No" });
    expect(theirs.status).toBe(403);
    const own = await budi<TNote>("PUT", crm.noteById(note.id), {
      text: "Prefers evenings",
    });
    expect(own.content.editedAt).not.toBeNull();
    expect((await owner("DELETE", crm.noteById(note.id))).status).toBe(200);
    const empty = await budi("POST", crm.contactNotes(id), { text: "  " });
    expect(empty.status).toBe(400);
  });
});

describe("deals", () => {
  const board = async () =>
    (await owner<TDealBoard>("GET", crm.dealBoard)).content;

  test("start at the first stage, with whoever made it", async () => {
    const { content: company } = await owner<TCompany>("POST", crm.companies, {
      name: "Hotel Senja",
    });
    const contact = await addContact("Sari", { companyId: company.id });
    const deal = await addDeal({
      contactId: contact.id,
      amount: 4_500_000,
      closeOn: "2027-01-31",
    });
    expect(deal).toMatchObject({
      stageId: "first",
      status: "open",
      amount: 4_500_000,
      closeOn: "2027-01-31",
      ownerId,
      isAutomatic: false,
      contact: { name: "Sari" },
      company: { name: "Hotel Senja" },
    });
    await addDeal({ name: "Aprons", amount: 500_000.5 });
    const { currency, columns } = await board();
    expect(currency).toBe("IDR");
    expect(columns.map(({ id, count, amount }) => [id, count, amount])).toEqual(
      [
        ["first", 2, 5_000_000.5],
        ["offer", 0, 0],
      ]
    );
  });

  test("move along, end, and go on again", async () => {
    const { id } = await addDeal({ amount: 100 });
    const change = async (data: Record<string, unknown>) =>
      (await owner<TDeal>("PUT", crm.dealById(id), data)).content;
    expect(await change({ stageId: "offer" })).toMatchObject({
      stageId: "offer",
      status: "open",
    });
    const lost = await change({ status: "lost", lostReason: "Too expensive" });
    expect(lost).toMatchObject({
      status: "lost",
      lostReason: "Too expensive",
      stageId: "offer",
    });
    expect(lost.closedAt).not.toBeNull();
    expect((await board()).columns[1]?.count).toBe(0);
    expect(await change({ stageId: "first" })).toMatchObject({
      status: "open",
      closedAt: null,
      lostReason: null,
    });
    await change({ status: "won" });
    const won = await owner<TDealPage>("GET", `${crm.deals}?status=won`);
    expect(won.content).toMatchObject({ count: 1, amount: 100, next: null });
    expect(said(await story(crm.dealTimeline(id)))).toEqual([
      "deal-won",
      "deal-reopened",
      "deal-lost",
      "deal-stage",
      "deal-added",
    ]);
  });

  test("outlive their stage and whom they were with", async () => {
    const contact = await addContact();
    const deal = await addDeal({ contactId: contact.id, stageId: "offer" });
    expect((await owner("DELETE", crm.dealStageById("offer"))).status).toBe(
      200
    );
    await owner("DELETE", crm.contactById(contact.id));
    const { content } = await owner<TDeal>("GET", crm.dealById(deal.id));
    expect(content).toMatchObject({ stageId: "first", contact: null });
    const last = await owner("DELETE", crm.dealStageById("first"));
    expect(last.status).toBe(422);
    const nobody = await owner("POST", crm.deals, {
      name: "X",
      contactId: contact.id,
    });
    expect(nobody.status).toBe(409);
  });

  test("are not for everyone", async () => {
    const deal = await addDeal();
    await prisma.teamRole.create({
      data: { id: "front", name: "Front", access: { inbox: "edit" } },
    });
    await addPerson("front", "ani@shop.test");
    const { call } = await signIn("ani@shop.test");
    expect((await call("GET", crm.dealBoard)).status).toBe(403);
    expect((await call("GET", crm.dealById(deal.id))).status).toBe(403);
    expect((await call("GET", crm.tasks)).status).toBe(403);
  });

  test("are on the dashboard of whoever may see them", async () => {
    const seen = async (call = owner) =>
      (await call<TCrmOverview>("GET", `${crm.analyticsOverview}?range=7`))
        .content.deals;
    expect(await seen()).toBeNull();
    await addDeal({ amount: 300 });
    const won = await addDeal({ amount: 200 });
    await owner("PUT", crm.dealById(won.id), { status: "won" });
    expect(await seen()).toMatchObject({
      won: { count: 1, amount: 200 },
      wonBefore: 0,
      lost: 0,
      stages: [
        { id: "first", count: 1, amount: 300 },
        { id: "offer", count: 0, amount: 0 },
      ],
    });

    // Nor is what one is called for someone who only has tasks.
    await addTask({ title: "Call", dealId: won.id });
    await prisma.teamRole.create({
      data: {
        id: "front",
        name: "Front",
        access: { dashboard: "view", tasks: "view" },
      },
    });
    await addPerson("front", "ani@shop.test");
    const { call } = await signIn("ani@shop.test");
    expect(await seen(call)).toBeNull();
    const tasks = await call<TTask[]>("GET", crm.tasks);
    expect(tasks.content[0]).toMatchObject({ title: "Call", deal: null });
  });

  test("are in the currency the shop picks", async () => {
    await owner("PUT", crm.dealSettings, { currency: "SGD" });
    expect((await board()).currency).toBe("SGD");
    const wrong = await owner("PUT", crm.dealSettings, { currency: "RP" });
    expect(wrong.status).toBe(400);
  });
});

describe("tasks", () => {
  const HOUR = 60 * 60_000;
  const at = (ms: number) => new Date(Date.now() + ms).toISOString();

  test("are for whoever made it, and with whom the deal is", async () => {
    const contact = await addContact();
    const deal = await addDeal({ contactId: contact.id });
    const late = await addTask({ dealId: deal.id, dueAt: at(-HOUR) });
    expect(late).toMatchObject({
      assignedTo: ownerId,
      contact: { id: contact.id },
      deal: { id: deal.id },
    });
    await addTask({ title: "Later", dueAt: at(1000) });
    await addTask({ title: "Someone", assignedTo: null });

    const next = await owner<TDeal>("GET", crm.dealById(deal.id));
    expect(next.content.nextTask?.id).toBe(late.id);
    const query = new URLSearchParams({ from: at(-12 * HOUR), to: at(HOUR) });
    const counts = async () =>
      (await owner<TTaskCounts>("GET", `${crm.taskCounts}?${query}`)).content;
    expect(await counts()).toEqual({ overdue: 1, today: 1 });

    await owner("PUT", crm.taskById(late.id), { isDone: true });
    expect(await counts()).toEqual({ overdue: 0, today: 1 });
    const mine = await owner<TTask[]>("GET", `${crm.tasks}?who=${ownerId}`);
    expect(mine.content.map(({ title }) => title)).toEqual(["Later"]);
    const done = await owner<TTask[]>("GET", `${crm.tasks}?done=true`);
    expect(done.content.map(({ id }) => id)).toEqual([late.id]);
  });

  test("remind once, and again when they are put off", async () => {
    const task = await addTask({ dueAt: at(-1000) });
    expect(await Tasks.remind()).toBe(1);
    expect(await Tasks.remind()).toBe(0);
    await owner("PUT", crm.taskById(task.id), { dueAt: at(-500) });
    expect(await Tasks.remind()).toBe(1);
  });

  test("go back to nobody when someone leaves the team", async () => {
    const { id } = await addPerson("AGENT", "budi@shop.test");
    const task = await addTask({ assignedTo: id });
    const deal = await addDeal({ ownerId: id });
    await owner("DELETE", apiUrl.team.byId(id));
    const { content } = await owner<TTask[]>("GET", crm.tasks);
    expect(content.find((one) => one.id === task.id)?.assignedTo).toBeNull();
    expect(
      (await owner<TDeal>("GET", crm.dealById(deal.id))).content.ownerId
    ).toBeNull();
  });
});

describe("what happens by itself", () => {
  const automate = (data: TAutomationRequest) =>
    owner<TAutomation>("POST", crm.automations, data);

  test("a deal at a stage leaves a task for whoever has it", async () => {
    const { status } = await automate({
      trigger: "deal-stage",
      conditions: [{ field: "deal-stage", is: true, values: ["offer"] }],
      actions: [
        { type: "task", title: "Ask {name} about it", days: 3, userId: null },
      ],
    });
    expect(status).toBe(201);
    const contact = await addContact("Sari Wulandari");
    const deal = await addDeal({ contactId: contact.id });
    await owner("PUT", crm.dealById(deal.id), { stageId: "offer" });
    const task = await soon(() => prisma.crmTask.findFirst());
    expect(task).toMatchObject({
      title: "Ask Sari about it",
      dealId: deal.id,
      assignedTo: ownerId,
      isAutomatic: true,
      isAllDay: true,
    });
    const inUse = await owner("DELETE", crm.dealStageById("offer"));
    expect(inUse.status).toBe(409);
  });

  test("a first message becomes one deal, however often they write", async () => {
    await automate({
      trigger: "message",
      conditions: [{ field: "words", is: true, values: ["order"] }],
      actions: [{ type: "deal", stageId: "offer" }],
    });
    await receiveWhatsapp({ from: "6281234567890", text: "I want to order" });
    await receiveWhatsapp({ from: "6281234567890", text: "order 20 please" });
    const deal = await soon(() => prisma.crmDeal.findFirst());
    await soon(async () => {
      const row = await prisma.crmAutomation.findFirstOrThrow();
      return row.runs > 0 && row.problem === null;
    });
    expect(deal).toMatchObject({
      name: "Sari",
      stageId: "offer",
      isAutomatic: true,
      ownerId: null,
    });
    expect(await prisma.crmDeal.count()).toBe(1);
  });
});

describe("the AI", () => {
  const model = (...replies: unknown[]) =>
    stubFetch(({ url }) =>
      url.pathname.endsWith("/responses")
        ? openAiSays(replies.shift())
        : url.pathname.endsWith("/embeddings")
          ? { data: [{ index: 0, embedding: new Array(512).fill(0.1) }] }
          : { messages: [{ id: `wamid.${Math.random()}` }], success: true }
    );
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
  const chatWithAi = async (text: string) => {
    await receiveWhatsapp({ from: "6281234567890", text });
    await prisma.crmChannel.updateMany({ data: { chatbotEnabled: true } });
    const chat = await prisma.crmConversation.findFirstOrThrow();
    await prisma.crmConversation.update({
      where: { id: chat.id },
      data: { status: "AI_HANDLED" },
    });
    return chat;
  };

  test("writes down a sale and a reminder while it answers", async () => {
    model(
      uses("save_deal", { name: "20 linen shirts", amount: 3_000_000 }),
      uses("remind_team", { what: "Send the offer", when: "2030-01-15 14:00" }),
      {
        content: JSON.stringify({
          verdict: "answer",
          reply: "The team sends you an offer on Tuesday.",
          excerpts: [],
        }),
      }
    );
    const chat = await chatWithAi("I need 20 linen shirts by Tuesday");
    await AiReply.replyNow(chat.id);
    const deal = await prisma.crmDeal.findFirstOrThrow();
    expect(deal).toMatchObject({
      name: "20 linen shirts",
      contactId: chat.contactId,
      isAutomatic: true,
    });
    expect(await prisma.crmTask.findFirstOrThrow()).toMatchObject({
      title: "Send the offer",
      dealId: deal.id,
      isAutomatic: true,
      isAllDay: false,
      dueAt: new Date("2030-01-15T07:00:00Z"),
    });
    const [last] = await prisma.crmMessage.findMany({
      orderBy: { createdAt: "desc" },
      take: 1,
    });
    // Neither is something the answer was based on.
    expect(last?.aiSources).toBeNull();
    const entries = await story(crm.contactTimeline(chat.contactId));
    expect(
      entries.find((one) => said([one])[0] === "deal-added")
    ).toMatchObject({ doer: { by: "ai" } });
  });

  test("finds in a chat what nobody wrote down yet, and changes nothing", async () => {
    const { content: size } = await owner<TField>("POST", crm.fields, {
      subject: "contact",
      name: "Size",
      kind: "choice",
      options: ["S", "M"],
    });
    const calls = model({
      content: `Here:\n${JSON.stringify({
        name: "Sari",
        email: "sari@senja.example",
        company: "Hotel Senja",
        fields: [
          { id: size.id, value: "m" },
          { id: "made-up", value: "x" },
        ],
        deal: { name: "20 shirts", amount: 3_000_000 },
        tasks: [
          { title: "Send the offer", when: "2030-01-15" },
          { title: "Check the stock", when: "yesterday" },
        ],
        note: "Buys for the hotel's staff.",
      })}`,
    });
    await receiveWhatsapp({
      from: "6281234567890",
      text: "Hi, I'm Sari of Hotel Senja, we need 20 shirts in M",
    });
    const { contactId } = await prisma.crmConversation.findFirstOrThrow();
    const { content, status } = await owner<TContactFill>(
      "POST",
      crm.contactFill(contactId)
    );
    expect(status).toBe(200);
    expect(content).toEqual({
      // They are called that already.
      name: null,
      email: "sari@senja.example",
      company: "Hotel Senja",
      fields: [{ id: size.id, value: "M" }],
      deal: { name: "20 shirts", amount: 3_000_000 },
      tasks: [
        {
          title: "Send the offer",
          dueAt: "2030-01-15T02:00:00.000Z",
          isAllDay: true,
        },
        { title: "Check the stock", dueAt: null, isAllDay: false },
      ],
      note: "Buys for the hotel's staff.",
    });
    const asked = calls.find(({ url }) => url.pathname.endsWith("/responses"));
    expect(JSON.stringify(asked?.body)).toContain(`${size.id}: Size`);
    expect(await prisma.crmDeal.count()).toBe(0);
    expect(await prisma.crmCompany.count()).toBe(0);

    // Nothing in it is nothing to show, however a model says so.
    model({
      content: JSON.stringify({
        name: "",
        email: "none",
        company: "",
        fields: [],
        deal: { name: "", amount: 0 },
        tasks: [],
        note: "",
      }),
    });
    const none = await owner("POST", crm.contactFill(contactId));
    expect(none.status).toBe(200);
    expect(none.content).toBeNull();
  });
});

test("a file brings companies and fields along, and takes them out again", async () => {
  const { content: city } = await owner<TField>("POST", crm.fields, {
    subject: "contact",
    name: "City",
    kind: "text",
  });
  const { content } = await owner<TCrmImportResult>(
    "POST",
    crm.contactsImport,
    {
      rows: [
        {
          name: "Sari",
          phone: "+62 812-3456-7890",
          company: "Hotel Senja",
          fields: { [city.id]: "Malang" },
        },
        {
          name: "Raka",
          phone: "+62 812-3456-7891",
          company: "hotel senja",
          fields: { [city.id]: "=1+1" },
        },
      ],
    }
  );
  expect(content.added).toBe(2);
  expect(await prisma.crmCompany.count()).toBe(1);

  const file = await app.request(crm.contactsExport, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const [header, ...rest] = (await file.text()).trim().split("\r\n");
  const lines = rest.toSorted().toReversed();
  expect(header).toEndWith("Stage,Company,Added,City,TikTok,Discord,Threads");
  expect(lines[0]).toContain("Hotel Senja");
  expect(lines[0]).toEndWith(",Malang,,,");
  // Never a formula: whoever fills it in is not always one of us.
  expect(lines[1]).toEndWith(",'=1+1,,,");
});

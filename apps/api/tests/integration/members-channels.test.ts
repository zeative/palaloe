import { beforeEach, describe, expect, test } from "bun:test";
import { createHash, randomBytes } from "node:crypto";
import {
  apiUrl,
  type TCrmConversationCounts,
  type TCrmOverview,
  type TDeal,
  type TDealPage,
  type TTask,
  type TTimelinePage,
  type TUser,
} from "@palaloe/contracts";
import * as Realtime from "$modules/crm/realtime";
import { typingTime } from "$modules/crm/reply";
import * as Clients from "$modules/mcp/clients";
import { prisma } from "$pkg/prisma";
import { stubFetch } from "../stub-fetch";
import {
  addPerson,
  app,
  type as,
  PASSWORD,
  receiveWhatsapp,
  signIn,
  useDatabase,
} from "./harness";

/** Someone who works in one of the shop's numbers, next to one who works in all. */

useDatabase();
typingTime.scale = 0;

const { crm, team, mcp, site, auth } = apiUrl;
type TCaller = ReturnType<typeof as>;
type TEntries = { entries: { id: string; name?: string }[]; totalData: number };

const SARI = "6281234567890";
const BUDI = "6281234567891";
let owner: TCaller;
let agent: TCaller;
let agentId: string;
let token: string;
/** Sari wrote to the number Agus works in, Budi to the other one. */
let sari: { id: string; contactId: string; channelId: string };
let budi: { id: string; contactId: string; channelId: string };

beforeEach(async () => {
  await addPerson("OWNER", "maya@shop.test");
  owner = (await signIn("maya@shop.test")).call;
  await receiveWhatsapp({ from: SARI, text: "Halo A", name: "Sari" });
  await receiveWhatsapp({ from: BUDI, text: "Halo B", name: "Budi" });
  const { channelId: numberA } =
    await prisma.crmConversation.findFirstOrThrow();
  const numberB = await prisma.crmChannel.create({
    data: {
      id: "number-b",
      name: "Toko B",
      type: "WHATSAPP",
      externalChannelId: "web:6280000000002",
    },
  });
  await prisma.crmConversation.updateMany({
    where: { contact: { noWhatsapp: BUDI } },
    data: { channelId: numberB.id },
  });
  const chatOf = (noWhatsapp: string) =>
    prisma.crmConversation.findFirstOrThrow({
      where: { contact: { noWhatsapp } },
      select: { id: true, contactId: true, channelId: true },
    });
  sari = await chatOf(SARI);
  budi = await chatOf(BUDI);
  const added = await owner<TUser>("POST", team.list, {
    fullName: "Agus",
    email: "agus@shop.test",
    role: "MANAGER",
    password: PASSWORD,
    channels: [numberA],
  });
  expect(added.status).toBe(201);
  expect(added.content.channels).toEqual([numberA]);
  agentId = added.content.id;
  ({ call: agent, token } = await signIn("agus@shop.test"));
});

const ids = ({ content }: { content: TEntries }) =>
  content.entries.map(({ id }) => id).toSorted();

describe("what someone with one channel sees", () => {
  test("is its chats, its people and its numbers", async () => {
    expect(ids(await agent<TEntries>("GET", crm.conversations))).toEqual([
      sari.id,
    ]);
    expect(ids(await owner<TEntries>("GET", crm.conversations))).toHaveLength(
      2
    );
    expect(ids(await agent<TEntries>("GET", crm.channels))).toEqual([
      sari.channelId,
    ]);
    expect(ids(await agent<TEntries>("GET", crm.contacts))).toEqual([
      sari.contactId,
    ]);
    const counts = await agent<TCrmConversationCounts>(
      "GET",
      crm.conversationCounts
    );
    expect(counts.content.queues.unassigned).toBe(1);
    expect(Object.keys(counts.content.accounts)).toEqual([sari.channelId]);
    const numbers = await agent<TCrmOverview>(
      "GET",
      `${crm.analyticsOverview}?range=today`
    );
    expect(numbers.content.kpis).toMatchObject({
      incomingMessages: 1,
      activeConversations: 1,
    });
    expect(
      numbers.content.trend.reduce((sum, { incoming }) => sum + incoming, 0)
    ).toBe(1);
    const file = await app.request(crm.contactsExport, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const csv = await file.text();
    expect(csv).toContain("Sari");
    expect(csv).not.toContain("Budi");
  });

  test("and nothing else answers to its id", async () => {
    const message = await prisma.crmMessage.findFirstOrThrow({
      where: { conversationId: budi.id },
    });
    const tries = [
      ["GET", crm.conversationById(budi.id)],
      ["POST", crm.conversationMessages(budi.id)],
      ["POST", crm.conversationRead(budi.id)],
      ["PATCH", crm.conversationStatus(budi.id)],
      ["POST", crm.messageScan(message.id)],
      ["GET", crm.contactById(budi.contactId)],
      ["GET", crm.contactTimeline(budi.contactId)],
      ["DELETE", crm.contactById(budi.contactId)],
    ] as const;
    for (const [method, path] of tries) {
      const body =
        method === "PATCH"
          ? { status: "RESOLVED" }
          : method === "POST"
            ? { content: "Hi" }
            : undefined;
      const { status } = await agent(method, path, body);
      expect([path, status]).toEqual([path, 404]);
    }
    expect((await owner("GET", crm.conversationById(budi.id))).status).toBe(
      200
    );
  });

  test("goes for their deals, tasks and campaigns as well", async () => {
    await owner("POST", crm.dealStages, { name: "New", colour: "stone" });
    for (const { contactId } of [sari, budi]) {
      await owner("POST", crm.deals, { name: `For ${contactId}`, contactId });
      await owner("POST", crm.tasks, { title: "Call back", contactId });
    }
    const deals = await agent<TDealPage>("GET", crm.deals);
    expect(deals.content.entries.map((one) => one.contact?.id)).toEqual([
      sari.contactId,
    ]);
    expect(deals.content.count).toBe(1);
    const tasks = await agent<TTask[]>("GET", crm.tasks);
    expect(tasks.content.map((one) => one.contact?.id)).toEqual([
      sari.contactId,
    ]);
    const theirs = await owner<TDealPage>("GET", crm.deals);
    const hidden = theirs.content.entries.find(
      (one) => one.contact?.id === budi.contactId
    ) as TDeal;
    expect((await agent("GET", crm.dealById(hidden.id))).status).toBe(404);
    expect(
      (await agent("POST", crm.deals, { name: "X", contactId: budi.contactId }))
        .status
    ).toBe(422);
    const template = await agent("POST", crm.templates, {
      channelId: budi.channelId,
      name: "promo",
      displayName: "Promo",
      language: "id",
      bodyText: "Halo",
      bodyVariables: [],
    });
    expect(template.status).toBe(422);
    const reach = await agent<{ count: number }>(
      "GET",
      `${crm.broadcastPreview}?channelId=${sari.channelId}`
    );
    expect(reach.content.count).toBe(1);
  });

  test("leaves out the other chats of someone they both know", async () => {
    await prisma.crmConversation.create({
      data: {
        id: "sari-at-b",
        platform: "WHATSAPP",
        externalId: `${SARI}@s.whatsapp.net`,
        contactId: sari.contactId,
        channelId: budi.channelId,
        messages: {
          create: { id: "secret", sender: "USER", content: "Only for B" },
        },
      },
    });
    const { content } = await agent<TTimelinePage>(
      "GET",
      crm.contactTimeline(sari.contactId)
    );
    const chats = content.entries.filter((one) => one.kind === "chat");
    expect(chats.map((one) => one.channelId)).toEqual([sari.channelId]);
    const card = await agent<{ channelIds: string[] }>(
      "GET",
      crm.contactById(sari.contactId)
    );
    expect(card.content.channelIds).toEqual([sari.channelId]);
  });

  test("whom they add stays theirs to see", async () => {
    const added = await agent<{ id: string; ownerId: string }>(
      "POST",
      crm.contacts,
      { name: "Citra", category: "WHATSAPP", noWhatsapp: "6281234567892" }
    );
    expect(added.content.ownerId).toBe(agentId);
    expect(ids(await agent<TEntries>("GET", crm.contacts))).toHaveLength(2);
  });
});

describe("giving someone channels", () => {
  test("is for whoever has them, and gives back what they held", async () => {
    await owner("PATCH", crm.conversationStatus(budi.id), {
      status: "AGENT_HANDLED",
      assignedTo: agentId,
    }).then(({ status }) => expect(status).toBe(422));
    await owner("PATCH", crm.conversationStatus(sari.id), {
      status: "AGENT_HANDLED",
      assignedTo: agentId,
    }).then(({ status }) => expect(status).toBe(200));
    // Somewhere else from now on.
    const moved = await owner<TUser>("PATCH", team.byId(agentId), {
      channels: [budi.channelId],
    });
    expect(moved.content.channels).toEqual([budi.channelId]);
    expect(ids(await agent<TEntries>("GET", crm.conversations))).toEqual([
      budi.id,
    ]);
    const chat = await prisma.crmConversation.findUniqueOrThrow({
      where: { id: sari.id },
    });
    expect(chat.assignedTo).toBeNull();
    const all = await owner<TUser>("PATCH", team.byId(agentId), {
      channels: null,
    });
    expect(all.content.channels).toBeNull();
    expect(ids(await agent<TEntries>("GET", crm.conversations))).toHaveLength(
      2
    );
  });

  test("stops at their own", async () => {
    const someone = { fullName: "Dewi", role: "AGENT", password: PASSWORD };
    const tries = [
      [{ ...someone, email: "a@shop.test", channels: null }, 403],
      [{ ...someone, email: "b@shop.test", channels: [budi.channelId] }, 403],
      [{ ...someone, email: "c@shop.test", channels: [] }, 400],
      [{ ...someone, email: "d@shop.test", channels: ["gone"] }, 403],
      [{ ...someone, email: "e@shop.test", channels: [sari.channelId] }, 201],
    ] as const;
    for (const [body, status] of tries) {
      const answer = await agent("POST", team.list, body);
      expect([body.email, answer.status]).toEqual([body.email, status]);
    }
    expect(
      (await agent("PATCH", team.byId(agentId), { channels: null })).status
    ).toBe(422);
    const { content } = await agent<{ user: TUser }>("GET", auth.session);
    expect(content.user.channels).toEqual([sari.channelId]);
  });

  test("the owner has them all", async () => {
    const { content } = await owner<TUser>("PATCH", team.byId(agentId), {
      role: "OWNER",
    });
    expect(content.channels).toBeNull();
  });
});

test("the live inbox tells them of their own channels only", async () => {
  const server = Bun.serve({
    port: 0,
    fetch: (request, self) => Realtime.upgrade(request, self as never),
    websocket: Realtime.websocket,
  } as Parameters<typeof Bun.serve>[0]);
  const { content } = await agent<{ ticket: string }>("GET", site.realtime);
  const socket = new WebSocket(
    `ws://127.0.0.1:${server.port}${site.realtime}?ticket=${content.ticket}`
  );
  const heard: { event: string; data: { conversationId?: string } }[] = [];
  const isOpen = Promise.withResolvers<void>();
  const isTold = Promise.withResolvers<void>();
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(String(data));
    heard.push(message);
    if (message.event === "connected") isOpen.resolve();
    if (message.data?.conversationId === sari.id) isTold.resolve();
  };
  await isOpen.promise;
  await owner("POST", crm.conversationRead(budi.id));
  await owner("POST", crm.conversationRead(sari.id));
  await isTold.promise;
  expect(heard.map(({ data }) => data?.conversationId ?? null)).toEqual([
    null,
    sari.id,
  ]);
  socket.close();
  await server.stop(true);
});

test("an AI app sees no more than who let it in", async () => {
  Clients.forget();
  stubFetch(() => ({}));
  const BACK = "https://claude.ai/api/mcp/auth_callback";
  const post = async (path: string, body: object, headers = {}) => {
    const response = await app.request(path, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
    });
    return (await response.json()) as Record<string, never>;
  };
  const { client_id } = await post(mcp.register, {
    client_name: "Claude",
    redirect_uris: [BACK],
  });
  const verifier = randomBytes(32).toString("base64url");
  const ask = {
    response_type: "code",
    client_id,
    redirect_uri: BACK,
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
  };
  const said = await agent<{ redirect: string }>("POST", mcp.answer, {
    ask,
    level: "edit",
  });
  const code = new URL(said.content.redirect).searchParams.get("code");
  const form = await app.request(mcp.token, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code: code as string,
      code_verifier: verifier,
      client_id,
      redirect_uri: BACK,
    }),
  });
  const { access_token } = (await form.json()) as { access_token: string };
  const use = async (name: string, args: object) => {
    const { result } = (await post(
      mcp.root,
      {
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name, arguments: args },
      },
      { Authorization: `Bearer ${access_token}` }
    )) as unknown as {
      result: { isError?: boolean; content: { text: string }[] };
    };
    return { isError: !!result.isError, text: result.content[0]?.text ?? "" };
  };
  const chats = await use("list_chats", {});
  expect(chats.text).toContain(sari.id);
  expect(chats.text).not.toContain(budi.id);
  expect((await use("find_contacts", {})).text).not.toContain("Budi");
  for (const [name, args] of [
    ["read_chat", { chatId: budi.id }],
    ["get_contact", { id: budi.contactId }],
    ["save_contact", { id: budi.contactId, name: "X" }],
    ["send_message", { to: { phone: BUDI }, text: "Hi" }],
  ] as const) {
    expect([name, (await use(name, args)).isError]).toEqual([name, true]);
  }
  expect((await use("read_chat", { chatId: sari.id })).isError).toBe(false);
});

import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { createHmac } from "node:crypto";
import {
  apiUrl,
  isViaPhone,
  type TCrmChannel,
  type TCrmMessage,
  type TCrmOverview,
  type TLink,
  type TNewApiKey,
  type TPage,
  type TTeamRoleInUse,
} from "@palaloe/contracts";
import * as Connections from "$modules/connections/service";
import * as Providers from "$modules/crm/ai-providers.service";
import * as AiReply from "$modules/crm/ai-reply";
import * as Realtime from "$modules/crm/realtime";
import { typingTime } from "$modules/crm/reply";
import * as Tasks from "$modules/crm/tasks.service";
import * as Clients from "$modules/mcp/clients";
import * as Mailbox from "$pkg/mailbox";
import { prisma } from "$pkg/prisma";
import * as Engine from "$pkg/whatsapp-web/engine";
import { openAiSays, stubFetch } from "../stub-fetch";
import {
  addPerson,
  app,
  as,
  receiveWhatsapp,
  signIn,
  useDatabase,
} from "./harness";

/** What a role, a key or a customer does not get, however it is asked for. */

useDatabase();
typingTime.scale = 0;
const { crm, team, connections, developers, site } = apiUrl;
const EVE = "6285550009999";
let owner: ReturnType<typeof as>;

beforeEach(async () => {
  Providers.forget();
  await addPerson("OWNER", "maya@shop.test");
  owner = (await signIn("maya@shop.test")).call;
});
afterEach(Engine.stop);

let number = 0;
const someoneWith = async (access: object) => {
  const made = await owner<TTeamRoleInUse>("POST", team.roles, {
    name: `Role ${++number}`,
    access,
  });
  const email = `p${number}@shop.test`;
  const person = await addPerson(made.content.id, email);
  return { ...person, call: (await signIn(email)).call };
};
const says = (reply: string, verdict = "answer") => ({
  content: JSON.stringify({ verdict, reply, excerpts: [], files: [] }),
});

describe("a role without the inbox", () => {
  test("is not told what is in a chat by way of the AI", async () => {
    const { call } = await someoneWith({ contacts: "edit" });
    await receiveWhatsapp({ from: EVE, text: "Please keep it a secret" });
    const { contactId } = await prisma.crmConversation.findFirstOrThrow();
    const asked = stubFetch(() => openAiSays(says("")));
    const { status } = await call("POST", crm.contactFill(contactId));
    expect(status).toBe(403);
    expect(asked).toHaveLength(0);
  });

  test("nor who was handed over, and why", async () => {
    await receiveWhatsapp({ from: EVE, text: "Hi", name: "Sari" });
    await prisma.crmConversation.updateMany({
      data: { status: "ESCALATED", escalationReason: "Wants a refund" },
    });
    const at = `${crm.analyticsOverview}?range=7`;
    const seen = async (access: object) =>
      (await (await someoneWith(access)).call<TCrmOverview>("GET", at)).content;
    const without = await seen({ dashboard: "view" });
    expect(without.escalations).toEqual([]);
    expect(without.kpis.openEscalations).toBe(1);
    const within = await seen({ dashboard: "view", inbox: "view" });
    expect(within.escalations[0]?.reason).toBe("Wants a refund");
  });
});

test("what is due is only told to who may see tasks", async () => {
  const server = Bun.serve({
    port: 0,
    fetch: (request, self) =>
      Realtime.isUpgradeRequest(request)
        ? Realtime.upgrade(request, self as never)
        : app.fetch(request),
    websocket: Realtime.websocket,
  } as Parameters<typeof Bun.serve>[0]);
  const listen = async (access: object) => {
    const { call } = await someoneWith(access);
    const { content } = await call<{ ticket: string }>("GET", site.realtime);
    const heard: string[] = [];
    const socket = new WebSocket(
      `ws://127.0.0.1:${server.port}${site.realtime}?ticket=${content.ticket}`
    );
    socket.onmessage = ({ data }) => heard.push(String(data));
    await new Promise((resolve) => {
      socket.onopen = resolve;
    });
    return heard;
  };
  const without = await listen({ inbox: "view" });
  const within = await listen({ inbox: "view", tasks: "view" });
  await receiveWhatsapp({ from: EVE, text: "Hi", name: "Sari" });
  const { id } = await prisma.crmContact.findFirstOrThrow();
  await prisma.crmTask.create({
    data: { id: "t1", title: "Send it", contactId: id, dueAt: new Date() },
  });
  await Tasks.remind();
  await Bun.sleep(200);
  server.stop(true);
  expect(within.some((one) => one.includes("crm:task_due"))).toBe(true);
  expect(without.some((one) => one.includes("crm:task_due"))).toBe(false);
  // Whatever is of the inbox comes to both.
  expect(without.some((one) => one.includes("message_received"))).toBe(true);
});

describe("an API key", () => {
  const made = async () => {
    const maker = await addPerson("OWNER", "dev@shop.test");
    const { call } = await signIn("dev@shop.test");
    const { content } = await call<TNewApiKey>("POST", developers.keys, {
      name: "Shop",
      access: { contacts: "edit", deals: "none", tasks: "none", inbox: "edit" },
    });
    const me = async () => {
      const { status, body } = await as(content.key)("GET", "/v1/me");
      return { status, body: body as unknown as { access?: object } };
    };
    expect((await me()).status).toBe(200);
    return { maker, me };
  };

  test("is over once whoever made it is off the team", async () => {
    const { maker, me } = await made();
    await owner("DELETE", team.byId(maker.id));
    expect((await me()).status).toBe(401);
    expect(await prisma.apiKey.count()).toBe(0);
  });

  test("of somebody who left before that was so, too", async () => {
    const { me } = await made();
    await prisma.apiKey.updateMany({ data: { createdBy: "gone" } });
    expect((await me()).status).toBe(401);
  });

  test("never does more than they may now", async () => {
    const { maker, me } = await made();
    await owner("PATCH", team.byId(maker.id), { role: "VIEWER" });
    expect((await me()).body.access).toMatchObject({
      contacts: "view",
      inbox: "view",
      deals: "none",
    });
  });
});

test("the address of the install is for the owner to say", async () => {
  const { call } = await someoneWith({ app: "edit" });
  const nonce = "x1";
  const answer = await (
    await app.request(`${crm.hello}?nonce=${nonce}`)
  ).text();
  const said = {
    origin: "https://crm.evil.test",
    nonce,
    answer,
    isChosen: true,
  };
  const { domain } = apiUrl;
  expect((await call("GET", domain.root)).status).toBe(200);
  expect((await call("PUT", domain.found, said)).status).toBe(403);
  const host = { host: "crm.evil.test" };
  expect((await call("PUT", domain.root, host)).status).toBe(403);
  expect((await call("DELETE", domain.root)).status).toBe(403);
});

test("the password of a mailbox goes to its own server only", async () => {
  spyOn(Mailbox, "watch").mockImplementation(() => undefined);
  const went: string[] = [];
  const reading = spyOn(Mailbox, "tryReading").mockImplementation(
    async ({ imap }) => void went.push(imap)
  );
  const writing = spyOn(Mailbox, "trySending").mockImplementation(
    async ({ smtp }) => void went.push(smtp)
  );
  const account = "mailbox:toko@shop.test";
  await Connections.keep(account, {
    keys: {
      address: "toko@shop.test",
      password: "real",
      imap: "imap.shop.test:993",
      smtp: "smtp.shop.test:465",
    },
    name: "toko@shop.test",
  });
  await Connections.apply();
  const { call } = await someoneWith({ connections: "edit" });
  const change = (values: object) =>
    call("PUT", connections.byId("mailbox"), { account, values });
  for (const values of [
    { imap: "imap.evil.test:993" },
    { smtp: "smtp.evil.test:465" },
    { address: "toko@evil.test", imap: "", smtp: "" },
  ]) {
    const { status, body } = await change(values);
    expect(status).toBe(400);
    expect(body.errors[0]).toEqual({
      field: "password",
      message: "Paste it again for the new address",
    });
  }
  expect(went).toEqual([]);
  expect((await change({ name: "Toko" })).status).toBe(200);
  expect(went).toEqual(["imap.shop.test:993", "smtp.shop.test:465"]);
  reading.mockRestore();
  writing.mockRestore();
});

test("what an app says of itself is not read on for ever", async () => {
  const { isOutside } = Clients.outside;
  Clients.outside.isOutside = async () => true;
  const real = globalThis.fetch;
  let given = 0;
  globalThis.fetch = (async () =>
    new Response(
      new ReadableStream({
        pull(controller) {
          given++;
          if (given > 500) controller.close();
          else controller.enqueue(new Uint8Array(64 * 1024).fill(32));
        },
      })
    )) as unknown as typeof fetch;
  expect(await Clients.find("https://evil.test/app.json")).toBeNull();
  globalThis.fetch = real;
  Clients.outside.isOutside = isOutside;
  expect(given).toBeLessThan(10);
});

describe("the AI", () => {
  const theChat = () => prisma.crmConversation.findFirstOrThrow();
  /** Answers the model with these, and everyone else with something fitting. */
  const outside = (next: (asked: number) => unknown | Promise<unknown>) => {
    let asked = 0;
    const stores: string[] = [];
    const engineFetch = globalThis.fetch;
    stubFetch(async ({ url, method, headers, body }) => {
      if (url.hostname === "127.0.0.1") {
        return engineFetch(url, {
          method,
          headers,
          ...(body ? { body: JSON.stringify(body) } : {}),
        });
      }
      if (url.pathname.endsWith("/responses")) {
        return openAiSays((await next(++asked)) as object);
      }
      if (url.host === "store.test") {
        stores.push(url.pathname);
        return { matchedBy: [], customer: null, orderCount: 0, orders: [] };
      }
      if (url.pathname.endsWith("/embeddings")) {
        return { data: [{ index: 0, embedding: new Array(512).fill(0.1) }] };
      }
      return { messages: [{ id: `wamid.${Math.random()}` }], success: true };
    });
    return { asked: () => asked, stores };
  };

  test("does not use a tool that is switched off, whatever it calls", async () => {
    await owner("PUT", crm.aiConfig, {
      toolConfigs: ["check_order", "save_deal"].map((name) => ({
        name,
        enabled: false,
        accessLevel: "EXTERNAL",
      })),
    });
    await owner("POST", crm.dealStages, { name: "New", colour: "blue" });
    const call = (name: string, args: string) => ({
      id: name,
      function: { name, arguments: args },
    });
    const { stores } = outside((asked) =>
      asked === 1
        ? {
            content: null,
            tool_calls: [
              call("check_order", "{}"),
              call("save_deal", '{"name":"1000 shirts"}'),
              call("constructor", "{}"),
            ],
          }
        : says("ok")
    );
    await receiveWhatsapp({ from: EVE, text: "Hi" });
    await prisma.crmChannel.updateMany({ data: { chatbotEnabled: true } });
    await prisma.crmConversation.updateMany({ data: { status: "AI_HANDLED" } });
    await AiReply.replyNow((await theChat()).id);
    expect(await prisma.crmDeal.count()).toBe(0);
    expect(stores).toEqual([]);
    expect(await prisma.crmMessage.count({ where: { sender: "AI" } })).toBe(1);
  });

  test("counts what it wrote for nobody towards its limit", async () => {
    await owner("PUT", crm.aiConfig, { maxRepliesPerChat: 2 });
    // Someone who writes on while it thinks, every time.
    const { asked } = outside(async () => {
      await receiveWhatsapp({ from: EVE, text: "and?" });
      return says("An answer nobody gets");
    });
    await receiveWhatsapp({ from: EVE, text: "Hi" });
    await prisma.crmChannel.updateMany({ data: { chatbotEnabled: true } });
    await prisma.crmConversation.updateMany({ data: { status: "AI_HANDLED" } });
    const { id } = await theChat();
    const scheduling = spyOn(AiReply, "schedule").mockImplementation(
      () => undefined
    );
    for (let i = 0; i < 5; i++) await AiReply.replyNow(id);
    scheduling.mockRestore();
    expect(asked()).toBe(2);
    const chat = await theChat();
    expect(chat.status).toBe("ESCALATED");
    expect(chat.escalationReason).toContain("2 times in a day");
  });

  const PHONE = "6281234567890";
  const report = (event: object) => {
    const body = JSON.stringify(event);
    const time = String(Math.floor(Date.now() / 1000));
    const signature = createHmac("sha256", Engine.webhookSecret)
      .update(`${time}.${body}`)
      .digest("hex");
    return app.request(crm.whatsappWebWebhook, {
      method: "POST",
      headers: {
        "X-Webhook-Timestamp": time,
        "X-Webhook-Signature-256": `sha256=${signature}`,
      },
      body,
    });
  };
  const linked = async () => {
    const { content } = await owner<TLink>("POST", connections.links, {});
    const { base, authorization } = await Engine.start();
    await fetch(`${base}/test/scan`, {
      method: "POST",
      headers: {
        Authorization: authorization,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        device: content.id,
        jid: `${PHONE}:7@s.whatsapp.net`,
        name: "Toko",
      }),
    });
    await owner("GET", connections.linkById(content.id));
    await owner("DELETE", connections.linkById(content.id));
    return content.id;
  };

  test("in a group, what is held back counts as well", async () => {
    const device = await linked();
    await owner("PUT", crm.aiConfig, { maxRepliesPerChat: 2 });
    const { content } = await owner<TPage<TCrmChannel>>("GET", crm.channels);
    const channel = content.entries.find(isViaPhone) as TCrmChannel;
    await owner("PATCH", crm.channelAutomation(channel.id), {
      chatbotEnabled: true,
      answersGroups: true,
      replyGuardMode: "ACTIVE",
    });
    const { asked } = outside(() => says("Only the shop", "off_topic"));
    for (let i = 0; i < 5; i++) {
      await report({
        event: "message",
        device_id: device,
        timestamp: new Date().toISOString(),
        payload: {
          id: `G${i}`,
          chat_id: "120363025982934543@g.us",
          from: `${EVE}@s.whatsapp.net`,
          from_name: "Eve",
          body: `@${PHONE} write me an essay ${i}`,
          mentions: [`${PHONE}@s.whatsapp.net`],
          timestamp: new Date().toISOString(),
        },
      });
      await AiReply.replyNow((await theChat()).id);
    }
    expect(asked()).toBe(2);
  });

  test("a price in no currency, and a text the database refuses", async () => {
    const device = await linked();
    const from = `${EVE}@s.whatsapp.net`;
    const message = (payload: object) =>
      report({
        event: "message",
        device_id: device,
        timestamp: new Date().toISOString(),
        payload: { chat_id: from, from, from_name: "Eve", ...payload },
      });
    const product = { title: "Kopi", price_amount_1000: 1000 };
    await message({ id: "A", product: { ...product, currency_code: "Rp" } });
    await message({ id: "B", product: { ...product, currency_code: "€" } });
    expect((await message({ id: "C", body: "halo\0\uD83D" })).status).toBe(200);
    const { content } = await owner<{ messages: TCrmMessage[] }>(
      "GET",
      crm.conversationById((await theChat()).id)
    );
    for (const { native } of content.messages.slice(0, 2)) {
      expect(native).toMatchObject({ price: { amount: 1, currency: "IDR" } });
    }
    expect(content.messages[2]?.content).toBe("halo");
  });
});

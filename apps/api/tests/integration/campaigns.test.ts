import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { createHmac } from "node:crypto";
import {
  apiUrl,
  isViaPhone,
  type TCrmChannel,
  type TCrmConversation,
  type TCrmMessage,
  type TLink,
  type TPage,
} from "@palaloe/contracts";
import * as Queue from "$modules/crm/broadcast.queue";
import { prisma } from "$pkg/prisma";
import * as Engine from "$pkg/whatsapp-web/engine";
import { stubFetch } from "../stub-fetch";
import { addPerson, app, type as, signIn, useDatabase } from "./harness";

/** Campaigns and templates, from a number linked by its QR code and through Meta. */

useDatabase();

const { connections, crm } = apiUrl;
const PHONE = "6281234567890";
const SARI = "6285550001111";
let owner: ReturnType<typeof as>;
let device = "";
let number: TCrmChannel;

const engine = async <T>(path: string, body?: object): Promise<T> => {
  const { base, authorization } = await Engine.start();
  const response = await fetch(`${base}${path}`, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: authorization,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body && JSON.stringify(body),
  });
  return (await response.json()) as T;
};
type TCall = { at: string; body: Record<string, string> };
const sent = async () =>
  (await engine<TCall[]>("/test/calls"))
    .filter(({ at }) => at.startsWith("POST /send/"))
    .map(
      ({ at, body }): Record<string, string | undefined> => ({
        ...body,
        at: at.slice(5),
      })
    );

const report = (event: string, payload: object) => {
  const body = JSON.stringify({
    event,
    device_id: device,
    timestamp: new Date().toISOString(),
    payload,
  });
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
const writes = (phone: string, name: string) =>
  report("message", {
    id: `IN${phone}`,
    chat_id: `${phone}@s.whatsapp.net`,
    from: `${phone}@s.whatsapp.net`,
    from_name: name,
    body: "Halo",
  });
const addContact = (name: string, noWhatsapp: string) =>
  owner("POST", crm.contacts, { name, category: "WHATSAPP", noWhatsapp });

beforeEach(async () => {
  Queue.phonePace.scale = 0;
  await addPerson("OWNER", "maya@shop.test");
  owner = (await signIn("maya@shop.test")).call;
  const { content } = await owner<TLink>("POST", connections.links, {});
  device = content.id;
  await engine("/test/scan", {
    device,
    jid: `${PHONE}:7@s.whatsapp.net`,
    name: "Toko Kopi",
  });
  await owner("GET", connections.linkById(device));
  await owner("DELETE", connections.linkById(device));
  const { entries } = (await owner<TPage<TCrmChannel>>("GET", crm.channels))
    .content;
  number = entries.find(isViaPhone) as TCrmChannel;
});
afterEach(Engine.stop);

const template = async (parts: object = {}, channelId = number.id) =>
  (
    await owner<{ id: string; status: string }>("POST", crm.templates, {
      name: "promo",
      displayName: "Promo",
      language: "id",
      channelId,
      bodyText: "Hai {{name}}, kopi baru udah ada",
      bodyVariables: ["name"],
      ...parts,
    })
  ).content;
type TCampaign = {
  id: string;
  status: string;
  problem: string | null;
  totalRecipients: number;
  sentCount: number;
  deliveredCount: number;
  readCount: number;
  failedCount: number;
};
const campaign = async (parts: object = {}) =>
  owner<TCampaign>("POST", crm.broadcasts, {
    name: "Desember",
    channelId: number.id,
    variableMapping: { name: "{{contact.name}}" },
    ...parts,
  });
const look = async (id: string) =>
  (await owner<TCampaign>("GET", crm.broadcastById(id))).content;
const until = async (id: string, ...wanted: string[]) => {
  for (const end = Date.now() + 8_000; Date.now() < end; await Bun.sleep(40)) {
    const now = await look(id);
    if (wanted.includes(now.status)) return now;
  }
  throw new Error(`It stayed ${(await look(id)).status}`);
};
const start = (id: string) => owner("POST", crm.broadcastStart(id));

describe("from a number linked by its QR code", () => {
  test("a template is ready as soon as it is saved, and stays ours", async () => {
    const { id } = await template();
    const submitted = await owner("POST", crm.templateSubmit(id));
    expect(submitted.status).toBe(422);
    const changed = await owner<{ bodyText: string }>(
      "PUT",
      crm.templateById(id),
      {
        name: "promo",
        displayName: "Promo",
        language: "id",
        channelId: number.id,
        bodyText: "Hai!",
      }
    );
    expect(changed.content.bodyText).toBe("Hai!");
  });

  test("it goes out as a message of its own, and its ticks are counted", async () => {
    await writes(SARI, "Sari");
    const { id: templateId } = await template({
      headerType: "TEXT",
      headerText: "Kopi Senja",
      footerText: "Balas STOP kalau nggak mau",
    });
    const { content, status } = await campaign({ templateId });
    expect(status).toBe(201);
    expect((await start(content.id)).status).toBe(200);
    expect(await until(content.id, "COMPLETED")).toMatchObject({
      sentCount: 1,
      failedCount: 0,
    });
    const text =
      "*Kopi Senja*\n\nHai Sari, kopi baru udah ada\n\n_Balas STOP kalau nggak mau_";
    expect((await sent()).at(-1)).toMatchObject({
      at: "/send/message",
      phone: `${SARI}@s.whatsapp.net`,
      message: text,
    });

    const [chat] = (
      await owner<TPage<TCrmConversation>>("GET", crm.conversations)
    ).content.entries;
    const { messages } = (
      await owner<{ messages: TCrmMessage[] }>(
        "GET",
        crm.conversationById(chat?.id as string)
      )
    ).content;
    expect(messages.at(-1)?.content).toBe(
      `[📢 BROADCAST: Desember]\n\n${text}`
    );

    const tick = (type: string) =>
      report("message.ack", {
        ids: ["SENT1"],
        from: `${SARI}@s.whatsapp.net`,
        chat_id: `${SARI}@s.whatsapp.net`,
        receipt_type: type,
      });
    await tick("delivered");
    expect(await look(content.id)).toMatchObject({
      sentCount: 0,
      deliveredCount: 1,
    });
    await tick("read");
    expect(await look(content.id)).toMatchObject({
      deliveredCount: 0,
      readCount: 1,
    });
  });

  test("who never wrote is counted apart, and can be left out", async () => {
    await writes(SARI, "Sari");
    await addContact("Budi", "6285550002222");
    await addContact("Citra", "6285550003333");
    const at = `${crm.broadcastPreview}?channelId=${number.id}`;
    expect((await owner("GET", at)).content).toMatchObject({
      count: 3,
      strangers: 2,
    });
    expect((await owner("GET", `${at}&onlyKnown=true`)).content).toMatchObject({
      count: 1,
      strangers: 0,
    });
    const listed = await owner("POST", crm.broadcastPreviewImport, {
      channelId: number.id,
      contacts: [{ phone: SARI }, { phone: "6285550009999" }],
    });
    expect(listed.content).toMatchObject({
      total: 2,
      matched: 1,
      strangers: 1,
    });

    const { id: templateId } = await template();
    const few = await campaign({ templateId, onlyKnown: true });
    expect(few.content.totalRecipients).toBe(1);
    const all = await campaign({ templateId });
    await start(all.content.id);
    await until(all.content.id, "COMPLETED");
    expect((await sent()).map(({ phone }) => phone).toSorted()).toEqual([
      `${SARI}@s.whatsapp.net`,
      "6285550002222@s.whatsapp.net",
      "6285550003333@s.whatsapp.net",
    ]);
  });

  test("a number nobody has fails on its own", async () => {
    await addContact("Landline", "6285550404001");
    await addContact("Budi", "6285550002222");
    const { id: templateId } = await template();
    const { content } = await campaign({ templateId });
    await start(content.id);
    expect(await until(content.id, "COMPLETED")).toMatchObject({
      sentCount: 1,
      failedCount: 1,
    });
    const { recipients } = (
      await owner<{ recipients: { errorMessage: string }[] }>(
        "GET",
        `${crm.broadcastRecipients(content.id)}?status=FAILED`
      )
    ).content;
    expect(recipients[0]?.errorMessage).toBe("This number is not on WhatsApp");
  });

  test("it stops when WhatsApp holds the number back, and says why", async () => {
    await addContact("Budi", "6285550002222");
    await addContact("Citra", "6285550003333");
    const { id: templateId } = await template();
    const { content } = await campaign({ templateId });
    await engine("/test/refuse", { status: 429, code: "WA_REACHOUT_TIMELOCK" });
    await start(content.id);
    const paused = await until(content.id, "PAUSED");
    expect(paused.problem).toContain("starting new chats");
    expect(paused).toMatchObject({ sentCount: 0, failedCount: 0 });

    // Nobody was skipped: the same people get it once that is over.
    await engine("/test/refuse", {});
    await start(content.id);
    expect(await until(content.id, "COMPLETED")).toMatchObject({
      sentCount: 2,
      problem: null,
    });
  });

  test("it does not begin while the number is in trouble", async () => {
    await addContact("Budi", "6285550002222");
    const { id: templateId } = await template();
    const { content } = await campaign({ templateId });
    const hold = (isActive: boolean) =>
      report("device.reachout_timelock", { is_active: isActive });
    await hold(true);
    const refused = await start(content.id);
    expect(refused.status).toBe(422);
    expect(refused.body.message).toContain("starting new chats");
    await hold(false);
    expect((await start(content.id)).status).toBe(200);
    await until(content.id, "COMPLETED");
  });

  test("when one after another fails, it stops before everyone did", async () => {
    for (let i = 0; i < 8; i++) {
      await addContact(`Nr ${i}`, `628555001000${i}`);
    }
    const { id: templateId } = await template();
    const { content } = await campaign({ templateId });
    await engine("/test/refuse", { status: 500, code: "INTERNAL" });
    await start(content.id);
    const paused = await until(content.id, "PAUSED");
    expect(paused.failedCount).toBe(5);
    expect(paused.problem).toContain("in a row");
  });

  test("a slow number holds up nobody else, and stops when told to", async () => {
    // Two seconds between strangers.
    Queue.phonePace.scale = 100;
    await addContact("Budi", "6285550002222");
    await addContact("Citra", "6285550003333");
    const { id: templateId } = await template();
    const slow = (await campaign({ templateId })).content;
    await start(slow.id);
    while ((await look(slow.id)).sentCount === 0) await Bun.sleep(30);

    let count = 0;
    stubFetch(({ url }) =>
      url.pathname.endsWith("/messages")
        ? { messages: [{ id: `wamid.${++count}` }] }
        : { quality_rating: "GREEN" }
    );
    const meta = await prisma.crmChannel.findFirstOrThrow({
      where: { type: "WHATSAPP", externalChannelId: "100200300" },
    });
    const { id: reviewed } = await template({}, meta.id);
    const early = await campaign({
      channelId: meta.id,
      templateId: reviewed,
    });
    expect(early.status).toBe(422);
    await prisma.crmTemplate.update({
      where: { id: reviewed },
      data: { status: "APPROVED" },
    });
    const fast = await campaign({ channelId: meta.id, templateId: reviewed });
    await start(fast.content.id);
    expect((await until(fast.content.id, "COMPLETED")).sentCount).toBe(2);
    expect((await look(slow.id)).status).toBe("RUNNING");

    await owner("POST", crm.broadcastPause(slow.id));
    expect(await look(slow.id)).toMatchObject({
      status: "PAUSED",
      sentCount: 1,
      problem: null,
    });
    await Bun.sleep(2_100);
    expect((await look(slow.id)).sentCount).toBe(1);
  }, 20_000);
});

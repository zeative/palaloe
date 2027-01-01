import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { createHmac } from "node:crypto";
import {
  apiUrl,
  isViaPhone,
  type TConnections,
  type TCrmChannel,
  type TCrmContact,
  type TCrmConversation,
  type TCrmConversationCounts,
  type TCrmGroup,
  type TCrmImportResult,
  type TCrmMessage,
  type TCrmPhoneBook,
  type TCrmUpload,
  type TLink,
  type TOwnTool,
  type TPage,
} from "@palaloe/contracts";
import { Client } from "pg";
import * as Links from "$modules/connections/links";
import * as AiReply from "$modules/crm/ai-reply";
import { typingTime } from "$modules/crm/reply";
import { env } from "$pkg/config";
import { accountOf } from "$pkg/connections";
import { prisma } from "$pkg/prisma";
import * as Storage from "$pkg/storage";
import * as Engine from "$pkg/whatsapp-web/engine";
import { openAiSays, restoreFetch, stubFetch } from "../stub-fetch";
import { addPerson, app, type as, signIn, useDatabase } from "./harness";

/** Numbers linked by their QR code, with a stand-in for the engine. */

useDatabase();
typingTime.scale = 0;

const { connections, crm } = apiUrl;
const PHONE = "6281234567890";
const JID = `${PHONE}:7@s.whatsapp.net`;
const CUSTOMER = "6285550001111@s.whatsapp.net";
let owner: ReturnType<typeof as>;

beforeEach(async () => {
  await addPerson("OWNER", "maya@shop.test");
  owner = (await signIn("maya@shop.test")).call;
});
afterEach(Engine.stop);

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
type TCall = { at: string; device: string; body: Record<string, string> };
const calls = (): Promise<TCall[]> => engine("/test/calls");

const link = async (phone = PHONE, name = "Toko Kopi") => {
  const { content } = await owner<TLink>("POST", connections.links, {});
  const jid = `${phone}:7@s.whatsapp.net`;
  await engine("/test/scan", { device: content.id, jid, name });
  const done = await owner<TLink>("GET", connections.linkById(content.id));
  await owner("DELETE", connections.linkById(content.id));
  return { device: content.id, connection: done.content.connection as string };
};

const report = (event: object, secret = Engine.webhookSecret, age = 0) => {
  const body = JSON.stringify(event);
  const time = String(Math.floor(Date.now() / 1000) - age);
  const signature = createHmac("sha256", secret)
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
const message = (device: string, payload: object) =>
  report({
    event: "message",
    device_id: device,
    timestamp: new Date().toISOString(),
    payload: {
      chat_id: CUSTOMER,
      from: CUSTOMER,
      from_name: "Sari",
      ...payload,
    },
  });

const chats = async () =>
  (await owner<TPage<TCrmConversation>>("GET", crm.conversations)).content
    .entries;
const messages = async (id: string) =>
  (await owner<{ messages: TCrmMessage[] }>("GET", crm.conversationById(id)))
    .content.messages;

describe("linking a number", () => {
  test("a QR code, a yes from the phone, and it is a channel", async () => {
    const { status, content } = await owner<TLink>(
      "POST",
      connections.links,
      {}
    );
    expect(status).toBe(201);
    expect(content).toMatchObject({ state: "waiting", code: null });
    expect(content.qr).toStartWith("data:image/png;base64,");

    const at = connections.linkById(content.id);
    expect((await owner<TLink>("GET", at)).content.state).toBe("waiting");
    await engine("/test/scan", {
      device: content.id,
      jid: JID,
      name: "Toko Kopi",
    });
    expect((await owner<TLink>("GET", at)).content).toMatchObject({
      state: "linked",
      qr: null,
      connection: `whatsapp-web:${PHONE}`,
    });
    const { entries } = (await owner<TPage<TCrmChannel>>("GET", crm.channels))
      .content;
    expect(entries.find(isViaPhone)).toMatchObject({
      name: "Toko Kopi",
      type: "WHATSAPP",
      phone: PHONE,
      connected: true,
    });
  });

  test("is called what its phone says, once WhatsApp has told it", async () => {
    const name = async () =>
      (
        await owner<TPage<{ name: string; phone: string | null }>>(
          "GET",
          crm.channels
        )
      ).content.entries.find(({ phone }) => phone === "6281200000001")?.name;
    // Right after the yes there is no name yet.
    const { device } = await link("6281200000001", "");
    expect(await name()).toBe("WhatsApp +62 812-0000-0001");
    const rename = (to: string) =>
      engine("/test/scan", {
        device,
        jid: "6281200000001:7@s.whatsapp.net",
        name: to,
      });
    await rename("Kopi Senja");
    await Links.learnNames();
    expect(await name()).toBe("Kopi Senja");
    // It still sends and receives, and follows the next one.
    await rename("Kopi Senja Bandung");
    await Links.learnNames();
    expect(await name()).toBe("Kopi Senja Bandung");
    await rename("");
    await Links.learnNames();
    expect(await name()).toBe("Kopi Senja Bandung");
    expect((await prisma.connection.findFirstOrThrow()).stopped).toBe(false);
  });

  test("a code to type, for someone with only the one phone", async () => {
    const { content } = await owner<TLink>("POST", connections.links, {
      phone: "+62 812-3456-7890",
    });
    expect(content).toMatchObject({ code: "ABCD-1234", qr: null });
    expect((await calls()).at(-1)?.body).toEqual({ phone: PHONE });
    await owner("DELETE", connections.linkById(content.id));
    expect(
      (await owner("POST", connections.links, { phone: "0812" })).status
    ).toBe(400);
  });

  test("the engine runs only while there is something to run it for", async () => {
    expect(Engine.isRunning()).toBe(false);
    const { content } = await owner<TLink>("POST", connections.links, {});
    expect(Engine.isRunning()).toBe(true);
    await owner("DELETE", connections.linkById(content.id));
    expect(Engine.isRunning()).toBe(false);

    const { connection } = await link();
    expect(Engine.isRunning()).toBe(true);
    await owner("DELETE", connections.byId(connection));
    for (let i = 0; i < 40 && Engine.isRunning(); i++) await Bun.sleep(50);
    expect(Engine.isRunning()).toBe(false);
  });

  test("it is told none of our secrets, and nobody else can use it", async () => {
    const environment = await engine<Record<string, string>>("/test/env");
    expect(JSON.stringify(environment)).not.toContain("test-openai-key");
    expect(environment.DB_URI).toContain("search_path=whatsapp_web");
    // It comes into the database as itself, and finds only its own things.
    const itself = new Client({ connectionString: environment.DB_URI });
    await itself.connect();
    await itself.query("CREATE TABLE IF NOT EXISTS whatsapp_web.kept (id int)");
    const look = itself.query('SELECT 1 FROM public."User"');
    await expect(look).rejects.toThrow("permission denied");
    await itself.end();
    const { base } = await Engine.start();
    expect((await fetch(`${base}/devices`)).status).toBe(401);
  });

  test("linking the same number again replaces its old session", async () => {
    const first = await link();
    const second = await link();
    expect(second.connection).toBe(first.connection);
    expect(accountOf("whatsapp-web", PHONE)?.deviceId).toBe(second.device);
    expect(await prisma.connection.count()).toBe(1);
    expect((await calls()).map(({ at }) => at)).toContain(
      `DELETE /devices/${first.device}`
    );
  });

  test("only the owner links one", async () => {
    await addPerson("ADMIN", "dimas@shop.test");
    const { call } = await signIn("dimas@shop.test");
    expect((await call("POST", connections.links, {})).status).toBe(403);
  });
});

describe("a linked number's chats", () => {
  test("come in, are answered from it, and show how far they got", async () => {
    const { device } = await link();
    expect(
      (await message(device, { id: "A1", body: "Is it open?" })).status
    ).toBe(200);
    // Delivered twice, stored once.
    await message(device, { id: "A1", body: "Is it open?" });
    const [chat] = await chats();
    if (!chat) throw new Error("no chat");
    expect(chat.contact).toMatchObject({
      name: "Sari",
      noWhatsapp: "6285550001111",
    });
    expect(await messages(chat.id)).toHaveLength(1);

    await owner("POST", crm.conversationMessages(chat.id), {
      content: "Until eight",
      senderType: "AGENT",
    });
    expect(
      (await calls()).find(({ at }) => at === "POST /send/message")
    ).toMatchObject({
      device,
      body: { phone: CUSTOMER, message: "Until eight" },
    });
    await report({
      event: "message.ack",
      device_id: device,
      payload: { ids: ["SENT1"], from: CUSTOMER, receipt_type: "read" },
    });
    // A late one does not take it back.
    await report({
      event: "message.ack",
      device_id: device,
      payload: { ids: ["SENT1"], from: CUSTOMER, receipt_type: "delivered" },
    });
    expect((await messages(chat.id)).at(-1)?.deliveryStatus).toBe("READ");
  });

  test("have no 24-hour window, and take campaigns", async () => {
    const { device } = await link();
    const old = new Date(Date.now() - 72 * 3_600_000).toISOString();
    await message(device, { id: "A1", body: "Hi", timestamp: old });
    const [chat] = await chats();
    const reply = await owner(
      "POST",
      crm.conversationMessages(chat?.id as string),
      { content: "Sorry, late", senderType: "AGENT" }
    );
    expect(reply.status).toBe(201);
    const preview = await owner<{ count: number; strangers: number }>(
      "GET",
      `${crm.broadcastPreview}?channelId=${chat?.channelId}`
    );
    expect(preview.content).toMatchObject({ count: 1, strangers: 0 });
  });

  test("what is written or read on the phone counts here too", async () => {
    const { device } = await link();
    await message(device, { id: "A1", body: "Hi" });
    expect((await chats())[0]?.unreadCount).toBe(1);
    await report({
      event: "message.ack",
      device_id: device,
      payload: {
        ids: ["A1"],
        from: `${PHONE}@s.whatsapp.net`,
        receipt_type: "read",
      },
    });
    expect((await chats())[0]?.unreadCount).toBe(0);
    await message(device, { id: "A2", body: "Hello!", is_from_me: true });
    const [chat] = await chats();
    expect((await messages(chat?.id as string)).at(-1)).toMatchObject({
      sender: "AGENT",
      content: "Hello!",
    });
    // The customer is still called what they call themselves.
    expect(chat?.contact?.name).toBe("Sari");
  });

  test("files are fetched when looked at, and not kept", async () => {
    const { device } = await link();
    await message(device, {
      id: "A1",
      body: "This one?",
      image: { url: "https://mmg.whatsapp.net/x", caption: "This one?" },
    });
    const [chat] = await chats();
    const [photo] = await messages(chat?.id as string);
    expect(photo).toMatchObject({ mediaType: "image", content: "This one?" });
    const { token } = await signIn("maya@shop.test");
    const file = await app.request(photo?.mediaUrl as string, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(await file.text()).toBe("a photo");
    expect(file.headers.get("content-type")).toContain("image/png");
    expect(
      await Bun.file(`${Engine.folder}/statics/media/photo.png`).exists()
    ).toBe(false);
  });

  test("a page someone sent is saved, never opened", async () => {
    const { device } = await link();
    await message(device, {
      id: "PAGE",
      document: { url: "https://mmg.whatsapp.net/x", filename: "bill.html" },
    });
    const [chat] = await chats();
    const [page] = await messages(chat?.id as string);
    const { token } = await signIn("maya@shop.test");
    const file = await app.request(page?.mediaUrl as string, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(file.headers.get("content-type")).toBe("application/octet-stream");
    expect(file.headers.get("content-disposition")).toBe(
      "attachment; filename*=UTF-8''bill.html"
    );
  });

  test("a customer changes their own messages, not ours", async () => {
    const { device } = await link();
    await message(device, { id: "A1", body: "How much?" });
    await message(device, { id: "OURS", body: "50.000", is_from_me: true });
    const theirs = { chat_id: CUSTOMER, from: CUSTOMER };
    await report({
      event: "message.edited",
      device_id: device,
      payload: { ...theirs, original_message_id: "OURS", body: "5.000" },
    });
    await report({
      event: "message.revoked",
      device_id: device,
      payload: { ...theirs, revoked_message_id: "OURS" },
    });
    const [chat] = await chats();
    expect((await messages(chat?.id as string)).at(-1)).toMatchObject({
      content: "50.000",
      isDeleted: false,
    });
  });

  test("a file from anywhere but the bucket is not sent", async () => {
    const { device } = await link();
    await message(device, { id: "A1", body: "Hi" });
    const [chat] = await chats();
    const { status } = await owner(
      "POST",
      crm.conversationMessages(chat?.id as string),
      {
        mediaUrl: "https://169.254.169.254/latest/meta-data",
        mediaType: "image",
        senderType: "AGENT",
      }
    );
    expect(status).toBe(422);
    expect((await calls()).map(({ at }) => at)).not.toContain(
      "POST /send/image"
    );
  });

  test("edits, take-backs, reactions and quotes find their message", async () => {
    const { device } = await link();
    await message(device, { id: "A1", body: "Two pleas" });
    await message(device, { id: "A2", body: "Oops" });
    await message(device, { id: "A3", body: "This", replied_to_id: "A1" });
    const about = (event: string, payload: object) =>
      report({
        event,
        device_id: device,
        payload: { chat_id: CUSTOMER, from: CUSTOMER, ...payload },
      });
    await about("message.edited", {
      original_message_id: "A1",
      body: "Two please",
    });
    await about("message.revoked", { revoked_message_id: "A2" });
    await about("message.reaction", {
      reacted_message_id: "A3",
      reaction: "👍",
    });
    const [chat] = await chats();
    const [first, second, third] = await messages(chat?.id as string);
    expect(first?.content).toBe("Two please");
    expect(second?.isDeleted).toBe(true);
    expect(third?.quotedMessageId).toBe(first?.id);
    expect(JSON.stringify(third?.reactions)).toContain("👍");
  });

  test("two numbers of ours in one chat both keep it", async () => {
    const one = await link();
    const two = await link("6289990002222", "Second");
    await message(one.device, {
      id: "SAME",
      body: "Hi",
      is_from_me: true,
      chat_id: "6289990002222@s.whatsapp.net",
    });
    await message(two.device, {
      id: "SAME",
      body: "Hi",
      chat_id: `${PHONE}@s.whatsapp.net`,
      from: `${PHONE}@s.whatsapp.net`,
    });
    expect(await prisma.crmMessage.count()).toBe(2);
  });

  test("a hidden number still gets its answer", async () => {
    const { device } = await link();
    const hidden = "251556368777322@lid";
    await message(device, {
      id: "A1",
      body: "Hi",
      chat_id: hidden,
      from: hidden,
    });
    const [chat] = await chats();
    expect(chat?.contact?.noWhatsapp).toBeNull();
    await owner("POST", crm.conversationMessages(chat?.id as string), {
      content: "Hello",
      senderType: "AGENT",
    });
    expect((await calls()).at(-2)?.body.phone ?? "").toBe(hidden);
  });
});

describe("a linked number's groups", () => {
  const GROUP = "120363025982934543@g.us";
  const SARI = "6285550001111@s.whatsapp.net";
  const DEWI = "6285550002222@s.whatsapp.net";
  const say = (device: string, from: string, payload: object) =>
    message(device, {
      chat_id: GROUP,
      from,
      from_name: from === SARI ? "Sari" : "Dewi",
      ...payload,
    });
  const about = (device: string, event: string, payload: object) =>
    report({
      event,
      device_id: device,
      payload: { chat_id: GROUP, ...payload },
    });

  test("are one chat each, saying who wrote what", async () => {
    const { device } = await link();
    await say(device, SARI, { id: "G1", body: "Restock?" });
    await say(device, DEWI, { id: "G2", body: "Me too", replied_to_id: "G1" });
    // As the phone saved them, when it did.
    await say(device, DEWI, {
      id: "G3",
      body: "Ten pcs",
      sender_display_name: "Bu Dewi",
    });
    const [chat, ...others] = await chats();
    expect(others).toEqual([]);
    expect(chat).toMatchObject({
      status: "AGENT_HANDLED",
      unreadCount: 3,
      contact: { name: "Reseller Bandung", isGroup: true, noWhatsapp: null },
    });
    expect(await messages(chat?.id as string)).toMatchObject([
      { sender: "USER", authorName: "Sari", authorId: SARI },
      { authorName: "Dewi", quotedAuthor: "Sari" },
      { authorName: "Bu Dewi" },
    ]);
    // Nobody in it became a contact, and nobody there waits for the team.
    const { entries } = (await owner<TPage<unknown>>("GET", crm.contacts))
      .content;
    expect(entries).toEqual([]);
    const { content } = await owner<TCrmConversationCounts>(
      "GET",
      crm.conversationCounts
    );
    expect(content.queues.unassigned).toBe(0);

    await owner("POST", crm.conversationMessages(chat?.id as string), {
      content: "Tomorrow",
      senderType: "AGENT",
    });
    expect(
      (await calls()).find(({ at }) => at === "POST /send/message")?.body
    ).toMatchObject({ phone: GROUP, message: "Tomorrow" });
    // Read by one is not read by all.
    await about(device, "message.ack", {
      ids: ["SENT1"],
      from: SARI,
      receipt_type: "read",
    });
    expect((await messages(chat?.id as string)).at(-1)?.deliveryStatus).toBe(
      "DELIVERED"
    );
  });

  test("the AI is not given one", async () => {
    const { device } = await link();
    await say(device, SARI, { id: "G1", body: "Hi all" });
    const [chat] = await chats();
    const { status, body } = await owner(
      "PATCH",
      crm.conversationStatus(chat?.id as string),
      { status: "AI_HANDLED" }
    );
    expect([status, body.message]).toEqual([
      422,
      "The AI does not answer in groups",
    ]);
  });

  /** The model's answers in order, and the engine as it is. */
  const modelSays = (...replies: (string | object)[]) => {
    const engineFetch = globalThis.fetch;
    const asked: string[] = [];
    const toOurs: unknown[] = [];
    stubFetch(({ url, method, headers, body }) => {
      if (url.hostname === "127.0.0.1") {
        return engineFetch(url, {
          method,
          headers,
          ...(body ? { body: JSON.stringify(body) } : {}),
        });
      }
      if (url.hostname === "tickets.shop.test") {
        toOurs.push(body);
        return { ticket: 12 };
      }
      if (!url.pathname.endsWith("/responses")) return { data: [] };
      asked.push(JSON.stringify(body));
      const reply = replies.shift();
      if (!reply) throw new Error("The model was asked once too often");
      if (typeof reply === "object") return openAiSays(reply);
      return openAiSays({
        content: JSON.stringify({
          verdict: "answer",
          reply,
          excerpts: [],
          files: [],
        }),
      });
    });
    return { asked, toOurs };
  };
  const answers = async (data: object) => {
    const { entries } = (await owner<TPage<TCrmChannel>>("GET", crm.channels))
      .content;
    const channel = entries.find(isViaPhone) as TCrmChannel;
    return owner<TCrmChannel>("PATCH", crm.channelAutomation(channel.id), data);
  };
  const written = async () =>
    (await calls())
      .filter(({ at }) => at === "POST /send/message")
      .map(({ body }) => [body.message, body.reply_message_id]);

  test("the AI answers in them once it may, and only who calls it", async () => {
    const { device } = await link();
    await say(device, SARI, { id: "G1", body: "Hi all" });
    const [chat] = await chats();
    const id = chat?.id as string;
    // Those that are there already go along, and so do new ones.
    const { content } = await answers({
      chatbotEnabled: true,
      answersGroups: true,
    });
    expect(content.answersGroups).toBe(true);
    expect((await chats())[0]?.status).toBe("AI_HANDLED");

    const { asked } = modelSays(
      "Tomorrow at nine.",
      "Ten pieces a box.",
      "Yes."
    );
    await say(device, DEWI, { id: "G2", body: "Anyone going tonight?" });
    await AiReply.replyNow(id);
    expect(asked).toHaveLength(0);

    // Two of them at once, and talk in between.
    const mentions = [`${PHONE}@s.whatsapp.net`];
    await say(device, SARI, {
      id: "G3",
      body: `@${PHONE} when is the restock?`,
      mentions,
    });
    await say(device, "6285550003333@s.whatsapp.net", {
      id: "G4",
      body: "Not me",
    });
    await say(device, DEWI, {
      id: "G5",
      body: `@${PHONE} how many in this?`,
      mentions,
      replied_to_id: "G1",
    });
    await AiReply.replyNow(id);
    expect(await written()).toEqual([
      ["Tomorrow at nine.", "G3"],
      ["Ten pieces a box.", "G5"],
    ]);
    expect(asked[0]).toContain('The last message is from \\"Sari\\"');
    expect(asked[0]).not.toContain("Not me");
    expect(asked[1]).toContain('Dewi (replying to \\"Hi all\\"): ');
    // One who wants a person, or an order, is not everyone's business.
    expect(asked[0]).not.toContain("escalate_to_human");

    // A reply to what it wrote is a call as well.
    const mine = (await messages(id)).findLast(({ sender }) => sender === "AI");
    expect(mine).toMatchObject({ quotedAuthor: "Dewi", quotedSender: "USER" });
    await say(device, DEWI, {
      id: "G6",
      body: "Sure?",
      replied_to_id: mine?.externalMessageId?.split(":").at(-1),
    });
    await AiReply.replyNow(id);
    expect((await written()).at(-1)).toEqual(["Yes.", "G6"]);

    // The team talks there too, and it stays.
    await owner("POST", crm.conversationMessages(id), {
      content: "Thanks all",
      senderType: "AGENT",
    });
    expect((await chats())[0]?.status).toBe("AI_HANDLED");
    await answers({ answersGroups: false });
    expect((await chats())[0]?.status).toBe("AGENT_HANDLED");
  });

  test("when it has no answer there it says nothing, and stays", async () => {
    const { device } = await link();
    await answers({ chatbotEnabled: true, answersGroups: true });
    await say(device, SARI, {
      id: "G1",
      body: `@${PHONE} hello?`,
      mentions: [`${PHONE}@s.whatsapp.net`],
    });
    const [chat] = await chats();
    expect(chat?.status).toBe("AI_HANDLED");
    modelSays();
    await AiReply.replyNow(chat?.id as string);
    expect(await written()).toEqual([]);
    expect((await chats())[0]?.status).toBe("AI_HANDLED");
  });

  test("a tool that was let in there is asked for whoever called", async () => {
    const { device } = await link();
    await answers({ chatbotEnabled: true, answersGroups: true });
    const tool = {
      name: "File a request",
      when: "someone asks for a new feature",
      url: "https://tickets.shop.test/new",
      inputs: [{ name: "title", kind: "text" }],
      isAction: true,
    };
    const added = await owner<TOwnTool>("POST", crm.ownTools, tool);
    expect(added.content.inGroups).toBe(false);
    const call = {
      id: "G1",
      body: `@${PHONE} can you add dark mode?`,
      mentions: [`${PHONE}@s.whatsapp.net`],
    };
    await say(device, DEWI, call);
    const id = (await chats())[0]?.id as string;
    const before = modelSays("No.");
    await AiReply.replyNow(id);
    expect(before.asked[0]).not.toContain("file_a_request");

    await owner("PUT", crm.ownToolById(added.content.id), {
      ...tool,
      inGroups: true,
    });
    restoreFetch();
    await say(device, DEWI, { ...call, id: "G2" });
    const { toOurs } = modelSays(
      {
        content: null,
        tool_calls: [
          {
            id: "c1",
            function: {
              name: "file_a_request",
              arguments: '{"title":"Dark mode"}',
            },
          },
        ],
      },
      "It's number 12."
    );
    await AiReply.replyNow(id);
    expect(toOurs).toMatchObject([
      {
        arguments: { title: "Dark mode" },
        customer: null,
        chat: { id, from: "6285550002222", isGroup: true },
      },
    ]);
    expect((await written()).at(-1)).toEqual(["It's number 12.", "G2"]);
  });

  const DAY = 24 * 60 * 60_000;
  const groupSays = (
    device: string,
    id: string,
    who: string,
    body: string,
    group = GROUP
  ) => say(device, who, { id, body, chat_id: group });
  const theirs = async () => {
    const { entries } = (await owner<TPage<TCrmChannel>>("GET", crm.channels))
      .content;
    return entries.find(isViaPhone) as TCrmChannel;
  };

  test("a word calls it, and what it is told is the rest", async () => {
    const { device } = await link();
    const { content } = await answers({
      chatbotEnabled: true,
      answersGroups: true,
      callWords: ["Za", "kak  bot"],
    });
    expect(content.callWords).toEqual(["za", "kak bot"]);
    await groupSays(device, "G1", SARI, "zaman itu apa sih");
    await groupSays(device, "G2", DEWI, "Za, ada promo?");
    const [chat] = await chats();
    const { asked } = modelSays("Ada, 10%.");
    await AiReply.replyNow(chat?.id as string);
    expect(await written()).toEqual([["Ada, 10%.", "G2"]]);
    expect(asked).toHaveLength(1);
  });

  test("only in those that were chosen, whatever happens to the account", async () => {
    const { device } = await link();
    const OTHER = "120363000000000009@g.us";
    await groupSays(device, "G1", SARI, "Hi");
    await groupSays(device, "O1", SARI, "Hi", OTHER);
    await answers({ chatbotEnabled: true, answersGroups: true });
    const { id } = await theirs();
    const at = crm.channelGroups(id);
    const on = async () =>
      (await owner<TCrmGroup[]>("GET", at)).content
        .filter(({ isOn }) => isOn)
        .map((group) => group.id);
    expect(await on()).toHaveLength(2);

    const [first, second] = (await owner<TCrmGroup[]>("GET", at)).content.map(
      (group) => group.id
    ) as [string, string];
    await owner("PATCH", at, { ids: [second], isOn: false });
    expect(await on()).toEqual([first]);
    // From here on none by itself, and those there are stay as they are.
    await answers({ answersNewGroups: false });
    expect(await on()).toEqual([first]);
    await groupSays(device, "N1", SARI, "Hi", "120363000000000010@g.us");
    expect(await on()).toEqual([first]);
    // Off and on again: it is where it was, and not everywhere.
    await answers({ chatbotEnabled: false });
    expect(await on()).toEqual([]);
    await answers({ chatbotEnabled: true });
    expect(await on()).toEqual([first]);
    // Taken out of it in the inbox is taken out.
    await owner("PATCH", crm.conversationStatus(first), {
      status: "AGENT_HANDLED",
    });
    await answers({ answersGroups: false });
    await answers({ answersGroups: true });
    expect(await on()).toEqual([]);
    await owner("PATCH", at, { isOn: true });
    expect(await on()).toHaveLength(3);
  });

  test("whoever asks too much waits, and nobody else", async () => {
    const { device } = await link();
    await answers({
      chatbotEnabled: true,
      answersGroups: true,
      callWords: ["za"],
    });
    await owner("PUT", crm.aiConfig, {
      maxRepliesPerHour: 2,
      team: ["0855-5000-3333"],
    });
    const TEAM = "6285550003333@s.whatsapp.net";
    modelSays(...Array.from({ length: 9 }, (_, i) => `Jawaban ${i + 1}`));
    const ask = async (id: string, who: string) => {
      await groupSays(device, id, who, `za ${id}?`);
      await AiReply.replyNow((await chats())[0]?.id as string);
    };
    for (const id of ["S1", "S2", "S3"]) await ask(id, SARI);
    await ask("D1", DEWI);
    for (const id of ["T1", "T2", "T3"]) await ask(id, TEAM);
    expect((await written()).map(([, to]) => to)).toEqual(
      ["S1", "S2", "D1", "T1", "T2", "T3"] //
    );
    // An hour later she may again.
    await prisma.crmMessage.updateMany({
      data: { createdAt: new Date(Date.now() - DAY) },
    });
    await ask("S4", SARI);
    expect((await written()).at(-1)?.[1]).toBe("S4");
  });

  test("the word to start over does, there and nowhere else", async () => {
    const { device } = await link();
    await answers({
      chatbotEnabled: true,
      answersGroups: true,
      callWords: ["za"],
    });
    await owner("PUT", crm.aiConfig, { resetWord: "/RST" });
    await groupSays(device, "G1", SARI, "za aku mau kaos merah");
    const id = (await chats())[0]?.id as string;
    const { asked } = modelSays("Ukuran apa?", "Halo!", "Oke.");
    await AiReply.replyNow(id);
    await groupSays(device, "G2", SARI, "/rst");
    await AiReply.replyNow(id);
    // The model was not asked for that.
    expect(asked).toHaveLength(1);
    expect((await written()).at(-1)).toEqual([
      "Oke, kita mulai dari awal ya 👍",
      "G2",
    ]);
    await groupSays(device, "G3", SARI, "za halo");
    await AiReply.replyNow(id);
    expect(asked[1]).not.toContain("kaos merah");
    expect(asked[1]).toContain("halo");
    // Whoever keeps at it is not told again and again, and costs nobody an answer.
    const before4 = (await written()).length;
    for (const n of [1, 2, 3, 4]) {
      await groupSays(device, `R${n}`, SARI, "/rst");
      await AiReply.replyNow(id);
    }
    expect((await written()).length - before4).toBe(2);
    expect(
      await prisma.crmMessage.count({
        where: { sender: "AI", isAutomatic: false },
      })
    ).toBe(2);
    // For all chats at once it takes one of the team.
    const since = async () =>
      (await prisma.crmConversation.findFirstOrThrow()).aiSince?.getTime();
    const before = await since();
    await prisma.crmConversation.create({
      data: {
        id: "elsewhere",
        platform: "WHATSAPP",
        externalId: "x",
        channelId: (await theirs()).id,
        contactId: (
          await prisma.crmContact.create({
            data: { id: "x", name: "X", category: "WHATSAPP" },
          })
        ).id,
      },
    });
    const elsewhere = async () =>
      (
        await prisma.crmConversation.findUniqueOrThrow({
          where: { id: "elsewhere" },
        })
      ).aiSince;
    await groupSays(device, "G4", SARI, "/rst all");
    await AiReply.replyNow(id);
    expect(before).toBeDefined();
    expect(await elsewhere()).toBeNull();
    await owner("PUT", crm.aiConfig, { team: [SARI.split("@")[0]] });
    await groupSays(device, "G5", SARI, "/rst all");
    await AiReply.replyNow(id);
    expect(await elsewhere()).not.toBeNull();
  });

  test("one who starts over does so for whoever asks next as well", async () => {
    const { device } = await link();
    await answers({
      chatbotEnabled: true,
      answersGroups: true,
      callWords: ["za"],
    });
    await owner("PUT", crm.aiConfig, { resetWord: "/rst" });
    await groupSays(device, "G1", SARI, "aku mau kaos merah");
    await groupSays(device, "G2", SARI, "/rst");
    await groupSays(device, "G3", DEWI, "za halo");
    const { asked } = modelSays("Halo!");
    await AiReply.replyNow((await chats())[0]?.id as string);
    expect(asked[0]).toContain("halo");
    expect(asked[0]).not.toContain("kaos merah");
  });

  test("a group has a limit of its own, however many ask", async () => {
    const { device } = await link();
    await answers({
      chatbotEnabled: true,
      answersGroups: true,
      callWords: ["za"],
    });
    await owner("PUT", crm.aiConfig, { maxRepliesPerGroup: 2 });
    modelSays("1", "2", "3");
    for (const n of [1, 2, 3, 4]) {
      const who = `62855500099${n}0@s.whatsapp.net`;
      await groupSays(device, `Q${n}`, who, "za halo");
      await AiReply.replyNow((await chats())[0]?.id as string);
    }
    expect(await written()).toHaveLength(2);
  });

  test("one that was taken over and given back comes back", async () => {
    const { device } = await link();
    await answers({ chatbotEnabled: true, answersGroups: true });
    await groupSays(device, "G1", SARI, "Hi");
    const id = (await chats())[0]?.id as string;
    const { content } = await owner<{ id: string }>("GET", "/auth/session");
    await owner("PATCH", crm.conversationStatus(id), {
      status: "AGENT_HANDLED",
      assignedTo: content.id,
    });
    await owner("PATCH", crm.conversationStatus(id), { status: "AI_HANDLED" });
    await answers({ chatbotEnabled: false });
    await answers({ chatbotEnabled: true });
    expect((await chats())[0]?.status).toBe("AI_HANDLED");
  });

  test("what someone said in private is not brought up there", async () => {
    const { device } = await link();
    await answers({
      chatbotEnabled: true,
      answersGroups: true,
      callWords: ["za"],
    });
    await owner("PUT", crm.aiConfig, { remembers: true });
    const says = (reply: string, remember: string[] = []) => ({
      content: JSON.stringify({
        verdict: "answer",
        reply,
        excerpts: [],
        files: [],
        remember,
        forget: [],
      }),
    });
    const { asked } = modelSays(
      says("Siap.", ["lagi hamil"]),
      says("Halo.", ["ukuran L"]),
      says("Ada."),
      says("Masih.")
    );
    await message(device, { id: "P1", chat_id: SARI, from: SARI, body: "hai" });
    const alone = (await chats())[0]?.id as string;
    await AiReply.replyNow(alone);
    await groupSays(device, "G1", SARI, "za aku ukuran L");
    const group = (await chats()).find(({ contact }) => contact?.isGroup)
      ?.id as string;
    await AiReply.replyNow(group);
    expect(asked[1]).not.toContain("hamil");
    await groupSays(device, "G2", SARI, "za ada yang merah?");
    await AiReply.replyNow(group);
    expect(asked[2]).toContain("ukuran L");
    expect(asked[2]).not.toContain("hamil");
    // Of herself, and of nobody else.
    await groupSays(device, "G3", DEWI, "za masih ada?");
    await AiReply.replyNow(group);
    expect(asked[3]).not.toContain("What you remember");
  });

  test("a number at Meta has none to answer in", async () => {
    const channel = await prisma.crmChannel.create({
      data: {
        id: "meta",
        name: "Meta",
        type: "WHATSAPP",
        externalChannelId: "1055",
      },
    });
    for (const data of [{ answersGroups: true }, { callWords: ["za"] }]) {
      const { status } = await owner(
        "PATCH",
        crm.channelAutomation(channel.id),
        data
      );
      expect(status).toBe(422);
    }
  });

  test("are renamed, and reacted in, by whoever is in them", async () => {
    const { device } = await link();
    await say(device, SARI, { id: "G1", body: "Hi all" });
    await about(device, "group.info", { name: "Reseller Jabar" });
    await about(device, "message.reaction", {
      reacted_message_id: "G1",
      reaction: "👍",
      from: DEWI,
      from_name: "Dewi",
    });
    const [chat] = await chats();
    expect(chat?.contact?.name).toBe("Reseller Jabar");
    const [first] = await messages(chat?.id as string);
    expect(first?.reactions).toEqual([
      { emoji: "👍", senderId: DEWI, senderName: "Dewi" },
    ]);
  });

  test("nobody in it changes what someone else wrote", async () => {
    const { device } = await link();
    await say(device, SARI, { id: "G1", body: "Two boxes" });
    const edit = (from: string, body: string) =>
      about(device, "message.edited", {
        original_message_id: "G1",
        from,
        body,
      });
    await edit(DEWI, "Twenty boxes");
    const [chat] = await chats();
    const text = async () => (await messages(chat?.id as string))[0]?.content;
    expect(await text()).toBe("Two boxes");
    await edit(SARI, "Three boxes");
    expect(await text()).toBe("Three boxes");
  });

  test("stay out when the owner says so", async () => {
    const { device } = await link();
    const { entries } = (await owner<TPage<TCrmChannel>>("GET", crm.channels))
      .content;
    const channel = entries.find(isViaPhone) as TCrmChannel;
    expect(channel.groups).toBe(true);
    const off = { groups: false };
    await addPerson("ADMIN", "dimas@shop.test");
    const { call } = await signIn("dimas@shop.test");
    expect((await call("PUT", crm.channelTakes(channel.id), off)).status).toBe(
      403
    );
    expect((await owner("PUT", crm.channelTakes(channel.id), off)).status).toBe(
      200
    );
    await say(device, SARI, { id: "G1", body: "Hi all" });
    await message(device, { id: "A1", body: "Hi" });
    const all = await chats();
    expect(all.map(({ contact }) => contact?.isGroup)).toEqual([false]);
  });
});

describe("WhatsApp's own kinds of message", () => {
  const open = async () => {
    const { device } = await link();
    await message(device, { id: "A1", body: "Hi" });
    const [chat] = await chats();
    const id = chat?.id as string;
    const say = (body: object) =>
      owner<TCrmMessage>("POST", crm.conversationMessages(id), {
        senderType: "AGENT",
        ...body,
      });
    return { device, id, say };
  };
  const sent = async (at: string) =>
    (await calls()).filter((one) => one.at === `POST ${at}`).at(-1)?.body;

  test("a contact, a place and a poll go out as what they are", async () => {
    const { say, id } = await open();
    const contact = await say({
      native: {
        type: "contact",
        people: [{ name: "Gudang", phone: "6281200001111" }],
      },
    });
    expect(contact.status).toBe(201);
    expect(await sent("/send/contact")).toEqual({
      phone: CUSTOMER,
      contact_name: "Gudang",
      contact_phone: "6281200001111",
    });
    await say({
      native: {
        type: "location",
        latitude: -6.914,
        longitude: 107.609,
        name: "Kopi Senja",
      },
    });
    expect(await sent("/send/location")).toMatchObject({
      latitude: "-6.914",
      name: "Kopi Senja",
    });
    const poll = {
      type: "poll",
      question: "Diambil kapan?",
      options: ["Pagi", "Sore"],
      isMultiple: false,
    };
    expect((await say({ native: poll })).content.native).toEqual(
      poll as TCrmMessage["native"]
    );
    expect(await sent("/send/poll")).toMatchObject({
      options: ["Pagi", "Sore"],
      max_answer: 1,
    });
    // Meta alone shows buttons, and a poll needs two answers.
    const buttons = { type: "buttons", options: ["Ya"] };
    expect((await say({ content: "Jadi?", native: buttons })).status).toBe(422);
    expect((await say({ native: { ...poll, options: ["Pagi"] } })).status).toBe(
      400
    );
    expect((await messages(id)).filter(({ native }) => native)).toHaveLength(3);
  });

  test("votes land on the poll they are for, and can be changed", async () => {
    const { device, id, say } = await open();
    await say({
      native: {
        type: "poll",
        question: "Diambil kapan?",
        options: ["Pagi", "Sore"],
        isMultiple: false,
      },
    });
    const key = (await messages(id)).at(-1)?.externalMessageId?.split(":")[1];
    const vote = (options: string[]) =>
      message(device, {
        id: `V${options.join("")}`,
        body: "voted",
        poll: { type: "vote", poll_id: key, selected_options: options },
      });
    await vote(["Pagi"]);
    await vote(["Sore"]);
    const all = await messages(id);
    expect(all).toHaveLength(2);
    expect(all.at(-1)?.native).toMatchObject({
      votes: { [CUSTOMER]: { name: "Sari", options: ["Sore"] } },
    });
  });

  test("a customer's contact, place and order can be read", async () => {
    const { device, id } = await open();
    await message(device, {
      id: "N1",
      body: "Contact: Budi",
      contact: {
        display_name: "Budi",
        vcard: "BEGIN:VCARD\nitem1.TEL;waid=62811:+62 811-222-333\nEND:VCARD",
      },
    });
    await message(device, {
      id: "N2",
      location: { latitude: -6.2, longitude: 106.8, name: "Rumah" },
    });
    await message(device, {
      id: "N3",
      order: { item_count: 2, total_amount_1000: 570_000_000, currency: "IDR" },
    });
    const all = (await messages(id)).slice(1);
    expect(all.map(({ native, content }) => [native, content])).toEqual([
      [
        {
          type: "contact",
          people: [{ name: "Budi", phone: "+62 811-222-333" }],
        },
        "",
      ],
      [
        { type: "location", latitude: -6.2, longitude: 106.8, name: "Rumah" },
        "",
      ],
      [
        {
          type: "order",
          items: [],
          count: 2,
          total: { amount: 570_000, currency: "IDR" },
        },
        "",
      ],
    ]);
  });

  test("a reply can be changed for a while, and taken back", async () => {
    const { id, say } = await open();
    const { content: reply } = await say({ content: "Rp 28.000" });
    const at = crm.conversationMessage(id, reply.id);
    const edited = await owner<TCrmMessage>("PATCH", at, {
      content: "Rp 285.000",
    });
    expect(edited.content).toMatchObject({ content: "Rp 285.000" });
    expect(edited.content.editedAt).toBeTruthy();
    expect(await sent("/message/SENT1/update")).toEqual({
      phone: CUSTOMER,
      message: "Rp 285.000",
    });
    await prisma.crmMessage.update({
      where: { id: reply.id },
      data: { createdAt: new Date(Date.now() - 16 * 60_000) },
    });
    expect((await owner("PATCH", at, { content: "x" })).status).toBe(422);
    expect((await owner("DELETE", at)).status).toBe(200);
    expect(await sent("/message/SENT1/revoke")).toEqual({ phone: CUSTOMER });
    const all = await messages(id);
    expect(all.find((one) => one.id === reply.id)?.isDeleted).toBe(true);
    // What the customer wrote is theirs.
    const theirs = all.find(({ sender }) => sender === "USER");
    expect(
      (await owner("DELETE", crm.conversationMessage(id, theirs?.id as string)))
        .status
    ).toBe(422);
  });

  test("the customer sees that someone is typing", async () => {
    const { id } = await open();
    await owner("POST", crm.conversationTyping(id));
    for (let i = 0; i < 20 && !(await sent("/send/chat-presence")); i++) {
      await Bun.sleep(25);
    }
    expect(await sent("/send/chat-presence")).toEqual({
      phone: CUSTOMER,
      action: "start",
    });
  });
});

describe("files kept on this server", () => {
  // As on an install without a bucket.
  const settings = env as { S3_ENDPOINT?: string };
  const bucket = settings.S3_ENDPOINT;
  beforeEach(() => {
    settings.S3_ENDPOINT = undefined;
  });
  afterEach(() => {
    settings.S3_ENDPOINT = bucket;
  });

  const attach = async (bytes: string, name = "nota.pdf") => {
    const { token, call } = await signIn("maya@shop.test");
    const asked = await call<TCrmUpload>("POST", crm.uploads, {
      fileName: name,
      contentType: "application/pdf",
      size: bytes.length,
    });
    const { uploadUrl, url } = asked.content;
    const as = { Authorization: `Bearer ${token}` };
    const put = (body: string) =>
      app.request(uploadUrl, { method: "PUT", headers: as, body });
    return {
      url,
      put,
      get: (headers = {}) =>
        app.request(url, { headers: { ...as, ...headers } }),
    };
  };

  test("are taken once, up to their size, and shown to the team only", async () => {
    const { url, put, get } = await attach("a small invoice");
    expect(url).toMatch(/^\/crm\/files\/attachments\/\w+\.pdf$/);
    expect((await get()).status).toBe(404);
    expect((await put("a small invoice")).status).toBe(201);
    expect((await put("another one")).status).toBe(422);
    const file = await get();
    expect(await file.text()).toBe("a small invoice");
    expect(file.headers.get("content-type")).toBe("application/pdf");
    // A stretch of it, the way a video player asks.
    const part = await get({ Range: "bytes=2-6" });
    expect([part.status, await part.text()]).toEqual([206, "small"]);
    expect(part.headers.get("content-range")).toBe("bytes 2-6/15");
    expect((await app.request(url)).status).toBe(401);

    const other = await attach("tiny");
    expect((await other.put("much more than it said")).status).toBe(422);
  });

  test("go to the engine as they are, with no public address", async () => {
    const { device } = await link();
    await message(device, { id: "A1", body: "Hi" });
    const [chat] = await chats();
    const { url, put } = await attach("a small invoice");
    await put("a small invoice");
    const { status } = await owner(
      "POST",
      crm.conversationMessages(chat?.id as string),
      {
        content: "Notanya, Kak",
        mediaUrl: url,
        mediaType: "document",
        mediaFilename: "Nota 12.pdf",
        mediaMimeType: "application/pdf",
        senderType: "AGENT",
      }
    );
    expect(status).toBe(201);
    expect(
      (await calls()).find(({ at }) => at === "POST /send/file")?.body
    ).toMatchObject({ file: "file:Nota 12.pdf", caption: "Notanya, Kak" });
  });

  test("a platform that fetches them gets a link that ends", async () => {
    const { url, put } = await attach("a small invoice");
    await put("a small invoice");
    const address = env as { API_PUBLIC_URL?: string };
    address.API_PUBLIC_URL = "https://api.shop.test";
    const open = new URL(Storage.linkFor(url));
    address.API_PUBLIC_URL = undefined;
    expect(open.origin).toBe("https://api.shop.test");
    const ask = (query: URLSearchParams) =>
      app.request(`${open.pathname}?${query}`);
    expect(await (await ask(open.searchParams)).text()).toBe("a small invoice");
    const later = new URLSearchParams(open.searchParams);
    later.set("until", String(Number(later.get("until")) + 60));
    expect((await ask(later)).status).toBe(404);
    expect((await ask(new URLSearchParams())).status).toBe(404);
  });
});

describe("what they look like", () => {
  const file = Bun.file(
    `${import.meta.dir}/../../../web/public/brand/icon-512.png`
  );
  /** WhatsApp's pictures; the engine stays where it is. */
  const servePictures = () => {
    const asked: string[] = [];
    const through = globalThis.fetch;
    globalThis.fetch = (async (input: string | URL | Request, init) => {
      const url = String(input);
      if (!url.startsWith("https://pictures.test/"))
        return through(input, init);
      asked.push(url);
      return new Response(await file.bytes());
    }) as typeof fetch;
    return asked;
  };
  const picture = async () => {
    for (let i = 0; i < 40; i++) {
      const [chat] = await chats();
      if (chat?.contact?.avatarUrl) return chat.contact.avatarUrl;
      await Bun.sleep(50);
    }
    return null;
  };

  test("is fetched once, made small, and kept here", async () => {
    const asked = servePictures();
    const { device } = await link();
    await message(device, { id: "A1", body: "Hi" });
    // Nobody is looking yet, so WhatsApp was not bothered.
    expect(asked).toEqual([]);
    const url = await picture();
    expect(url).toMatch(/\/picture\?v=[0-9a-f]{12}$/);
    await message(device, { id: "A2", body: "Still there?" });
    await chats();
    expect(asked).toEqual([`https://pictures.test/${CUSTOMER}.png`]);

    const { token } = await signIn("maya@shop.test");
    const shown = await app.request(url as string, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(shown.headers.get("cache-control")).toContain("immutable");
    const bytes = await shown.bytes();
    expect(bytes.byteLength).toBeLessThan(10_000);
    expect(await new Bun.Image(bytes).metadata()).toMatchObject({
      width: 128,
      format: "webp",
    });
    expect((await app.request(url as string)).status).toBe(401);
  });

  test("goes with who wrote what in a group, too", async () => {
    servePictures();
    const { device } = await link();
    const chat_id = "120363025982934543@g.us";
    // Not one of the tests before: who has been asked about is remembered.
    const from = "6285550007777@s.whatsapp.net";
    await message(device, { id: "G1", body: "Hi all", chat_id, from });
    const [group] = await chats();
    const open = async () =>
      (
        await owner<TCrmConversation>(
          "GET",
          crm.conversationById(group?.id as string)
        )
      ).content;
    for (let i = 0; i < 60; i++) {
      if (Object.keys((await open()).authorPictures ?? {}).length > 0) break;
      await Bun.sleep(50);
    }
    const url = (await open()).authorPictures?.[from];
    expect(url).toMatch(/\/picture\?v=[0-9a-f]{12}$/);
    const { token } = await signIn("maya@shop.test");
    const shown = await app.request(url as string, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(shown.headers.get("content-type")).toBe("image/webp");
  });

  test("nobody without a picture is asked about it over and over", async () => {
    const { device } = await link();
    const from = "6285550009999@s.whatsapp.net";
    await message(device, { id: "A1", body: "Hi", chat_id: from, from });
    const looks = async () =>
      (await calls()).filter(({ at }) => at === "GET /user/avatar").length;
    for (let i = 0; i < 40 && (await looks()) === 0; i++) {
      await chats();
      await Bun.sleep(50);
    }
    await chats();
    expect(await looks()).toBe(1);
    expect((await chats())[0]?.contact?.avatarUrl).toBeNull();
  });
});

describe("the contacts on a linked phone", () => {
  test("come in by the name they are saved under, once", async () => {
    await link();
    const { content: books } = await owner<TCrmPhoneBook[]>(
      "GET",
      crm.contactsOnPhone
    );
    expect(books).toMatchObject([{ phone: PHONE, saved: 2, isNew: 2 }]);
    const bring = () =>
      owner<TCrmImportResult>("POST", crm.contactsOnPhone, {
        channelId: books[0]?.channelId,
      });
    expect((await bring()).content).toMatchObject({ added: 2, kept: 0 });
    expect((await bring()).content).toMatchObject({ added: 0, kept: 2 });
    const { entries } = (await owner<TPage<TCrmContact>>("GET", crm.contacts))
      .content;
    expect(entries.map(({ name }) => name).sort()).toEqual([
      "Pak Budi",
      "Sari Langganan",
    ]);

    await addPerson("ADMIN", "dimas@shop.test");
    const { call } = await signIn("dimas@shop.test");
    expect((await call("GET", crm.contactsOnPhone)).status).toBe(403);
  });

  test("can be written to first, from that number", async () => {
    const add = () =>
      owner<TCrmContact>("POST", crm.contacts, {
        name: "Pak Budi",
        category: "WHATSAPP",
        noWhatsapp: "0855 5000 7001",
      });
    const { content: contact } = await add();
    // With no such number, only a template may go first.
    expect((await owner("POST", crm.contactChat(contact.id), {})).status).toBe(
      422
    );
    await link();
    const { status, content } = await owner<{ id: string }>(
      "POST",
      crm.contactChat(contact.id),
      {}
    );
    expect(status).toBe(200);
    await owner("POST", crm.conversationMessages(content.id), {
      content: "Halo Pak Budi",
      senderType: "AGENT",
    });
    expect(
      (await calls()).find(({ at }) => at === "POST /send/message")?.body
    ).toMatchObject({ phone: "6285550007001@s.whatsapp.net" });
    // The same chat the next time.
    const again = await owner<{ id: string }>(
      "POST",
      crm.contactChat(contact.id),
      {}
    );
    expect(again.content.id).toBe(content.id);
  });
});

describe("what can go wrong", () => {
  const problem = async () =>
    (await owner<TConnections>("GET", connections.root)).content.entries.find(
      ({ service }) => service === "whatsapp-web"
    )?.problem;

  test("a sign-out or a ban is told to the owner, until it is over", async () => {
    const { device } = await link();
    const about = (event: string, payload = {}) =>
      report({ event, device_id: device, payload });
    await about("device.logged_out", { code: 401 });
    expect(await problem()).toContain("Link it again");
    await about("device.temporary_ban", {
      reason: "too many people blocked you",
      expires_at: "2026-12-29T09:00:00Z",
    });
    expect(await problem()).toContain("29 Dec 2026");
    await about("device.connected");
    expect(await problem()).toBeNull();
  });

  test("a number that was signed out takes no replies, and says why", async () => {
    const { device } = await link();
    await message(device, { id: "A1", body: "Hi" });
    const [chat] = await chats();
    const reply = () =>
      owner("POST", crm.conversationMessages(chat?.id as string), {
        content: "Hello",
        senderType: "AGENT",
      });
    const canSend = async () =>
      (
        await owner<TPage<TCrmChannel>>("GET", crm.channels)
      ).content.entries.find(isViaPhone)?.canSend;
    const about = (event: string, payload = {}) =>
      report({ event, device_id: device, payload });

    await about("device.logged_out", { code: 401 });
    expect(await canSend()).toBe(false);
    const { status, body } = await reply();
    expect([status, body.message]).toEqual([
      422,
      "Signed out on the phone. Link it again.",
    ]);
    // No new chats for a while, but whoever wrote can be answered.
    await about("device.reachout_timelock", { is_active: true });
    expect(await canSend()).toBe(true);
    expect((await reply()).status).toBe(201);
  });

  test("a report that is not signed, or old, is refused", async () => {
    const { device } = await link();
    const event = {
      event: "device.logged_out",
      device_id: device,
      payload: {},
    };
    expect((await report(event, "someone-else")).status).toBe(401);
    expect((await report(event, Engine.webhookSecret, 3_600)).status).toBe(401);
    expect(await problem()).toBeNull();
  });

  test("an engine that falls over is started again", async () => {
    await link();
    const { process: child } = await Engine.start();
    child.kill("SIGKILL");
    await child.exited;
    for (let i = 0; i < 60 && !Engine.isRunning(); i++) await Bun.sleep(100);
    expect(Engine.isRunning()).toBe(true);
  });
});

test("without linked numbers a report has nobody to hear it", async () => {
  stubFetch(() => ({}));
  restoreFetch();
  expect((await report({ event: "message" })).status).toBe(404);
});

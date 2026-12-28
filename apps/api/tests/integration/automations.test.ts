import { beforeEach, describe, expect, test } from "bun:test";
import { createHmac } from "node:crypto";
import {
  apiUrl,
  type TAutomation,
  type TAutomationRequest,
  type TCrmContact,
  type TCrmConversation,
  type TLabels,
  type TPage,
} from "@palaloe/contracts";
import * as Connections from "$modules/connections/service";
import { prisma } from "$pkg/prisma";
import { encrypt } from "$pkg/secrets";
import { stubFetch, type TCall } from "../stub-fetch";
import {
  addPerson,
  app,
  type as,
  receiveWhatsapp,
  signIn,
  useDatabase,
} from "./harness";

/** What happens by itself: comments, messages, stages and tags. */

useDatabase();

const { crm } = apiUrl;
let owner: ReturnType<typeof as>;
let ownerId = "";

beforeEach(async () => {
  await prisma.crmStage.createMany({
    data: [
      { id: "new", name: "New", colour: "blue", position: 0 },
      { id: "won", name: "Won", colour: "lime", position: 1 },
    ],
  });
  ownerId = (await addPerson("OWNER", "maya@shop.test")).id;
  owner = (await signIn("maya@shop.test")).call;
});

const save = (data: TAutomationRequest) =>
  owner<TAutomation>("POST", crm.automations, data);
const saved = async () =>
  (await owner<TAutomation[]>("GET", crm.automations)).content;
const chats = async () =>
  (await owner<TPage<TCrmConversation>>("GET", crm.conversations)).content
    .entries;
const to = (calls: TCall[], end: string) =>
  calls.filter(({ url }) => url.pathname.endsWith(end));
const refusal = (message: string, status = 400) =>
  Response.json({ error: { message } }, { status });

describe("Instagram comments", () => {
  const ACCOUNT = "4001";
  const SARI = "9001";
  let channelId = "";
  beforeEach(async () => {
    await Connections.keep(`instagram:${ACCOUNT}`, {
      keys: {
        accountId: ACCOUNT,
        accessToken: "token",
        username: "kopisenja",
        appSecret: "secret",
      },
      name: "@kopisenja",
    });
    await Connections.apply();
    channelId = (
      await prisma.crmChannel.findFirstOrThrow({
        where: { externalChannelId: ACCOUNT },
      })
    ).id;
  });

  const instagram = (extra: (call: TCall) => unknown = () => undefined) =>
    stubFetch((call) => {
      const { pathname } = call.url;
      const answer = extra(call);
      if (answer !== undefined) return answer;
      if (pathname.endsWith("/subscribed_apps")) return { success: true };
      if (pathname.endsWith("/messages")) {
        return { recipient_id: SARI, message_id: "mid.1" };
      }
      if (pathname.endsWith("/replies")) return { id: "1" };
      return { name: "Sari", username: "sari.w" };
    });
  const price = (extra: Partial<TAutomationRequest> = {}) =>
    save({
      trigger: "comment",
      conditions: [{ field: "words", is: true, values: ["harga"] }],
      actions: [
        { type: "message", text: "Halo! Harganya Rp 150.000" },
        { type: "comment", text: "Cek DM ya" },
        { type: "stage", stageId: "won" },
        { type: "tag", tags: ["tanya harga"] },
      ],
      ...extra,
    });
  const comments = (value: object) => {
    const body = JSON.stringify({
      object: "instagram",
      entry: [
        {
          id: ACCOUNT,
          changes: [
            {
              field: "comments",
              value: {
                from: { id: SARI, username: "sari.w" },
                comment_id: "c1",
                media: { id: "7" },
                ...value,
              },
            },
          ],
        },
      ],
    });
    const signature = createHmac("sha256", "secret").update(body).digest("hex");
    return app.request(crm.metaWebhook, {
      method: "POST",
      headers: { "X-Hub-Signature-256": `sha256=${signature}` },
      body,
    });
  };

  test("whoever we follow and who follows us gets a person, not the AI", async () => {
    let isMutual = true;
    instagram(({ url }) =>
      url.pathname.endsWith(`/${SARI}`)
        ? {
            name: "Sari",
            username: "sari.w",
            is_user_follow_business: true,
            is_business_follow_user: isMutual,
          }
        : undefined
    );
    await prisma.crmChannel.update({
      where: { id: channelId },
      data: { chatbotEnabled: true },
    });
    await save({
      trigger: "message",
      conditions: [{ field: "follows", is: true, values: ["both"] }],
      actions: [{ type: "hand", to: "TEAM" }],
    });
    const write = async (mid: string) => {
      const body = JSON.stringify({
        object: "instagram",
        entry: [
          {
            id: ACCOUNT,
            messaging: [
              {
                sender: { id: SARI },
                recipient: { id: ACCOUNT },
                timestamp: Date.now(),
                message: { mid, text: "Hey!" },
              },
            ],
          },
        ],
      });
      const signature = createHmac("sha256", "secret")
        .update(body)
        .digest("hex");
      await app.request(crm.metaWebhook, {
        method: "POST",
        headers: { "X-Hub-Signature-256": `sha256=${signature}` },
        body,
      });
      return (await chats())[0]?.status;
    };
    expect(await write("m1")).toBe("AGENT_HANDLED");
    await prisma.crmConversation.updateMany({ data: { status: "AI_HANDLED" } });
    isMutual = false;
    expect(await write("m2")).toBe("AI_HANDLED");
  });

  test("the word gets the message, once, and sorts who wrote it", async () => {
    const asked = instagram();
    expect((await price()).status).toBe(201);
    expect(
      to(asked, "/subscribed_apps")[0]?.url.searchParams.get(
        "subscribed_fields"
      )
    ).toContain("comments");

    await comments({ text: "Harga berapa kak?" });
    await comments({ text: "Harga berapa kak?" });
    expect(to(asked, "/messages").map(({ body }) => body)).toEqual([
      {
        recipient: { comment_id: "c1" },
        message: { text: "Halo! Harganya Rp 150.000" },
      },
    ]);
    expect(to(asked, "/c1/replies")).toHaveLength(1);
    const [chat] = await chats();
    expect(chat?.messages[0]).toMatchObject({
      sender: "AGENT",
      quotedContent: "Harga berapa kak?",
    });
    expect(chat?.contact).toMatchObject({
      stageId: "won",
      tags: ["tanya harga"],
    });
    expect((await saved())[0]).toMatchObject({ runs: 1, problem: null });
  });

  test("others are left alone: no such word, our own, or switched off", async () => {
    const asked = instagram();
    const { content } = await price();
    await comments({ text: "Keren!" });
    await comments({ text: "harga", from: { id: ACCOUNT }, comment_id: "c2" });
    await owner("PATCH", crm.automationById(content.id), { isActive: false });
    await comments({ text: "harga", comment_id: "c3" });
    expect(to(asked, "/messages")).toEqual([]);
    expect(await prisma.crmContact.count()).toBe(0);
  });

  test("what goes wrong is on it, and the rest still happens", async () => {
    const asked = instagram(({ url }) =>
      url.pathname.endsWith("/messages")
        ? refusal("The comment is too old")
        : undefined
    );
    await price();
    await comments({ text: "harga" });
    expect((await saved())[0]).toMatchObject({
      runs: 1,
      problem: "The comment is too old",
    });
    expect(to(asked, "/c1/replies")).toHaveLength(1);
  });

  test("a token that may not read comments is told apart", async () => {
    instagram(({ url }) =>
      url.pathname.endsWith("/subscribed_apps")
        ? refusal("No permission", 403)
        : undefined
    );
    const { status, body } = await price();
    expect(status).toBe(422);
    expect(body.message).toContain("instagram_business_manage_comments");
  });

  test("a post is kept with its picture, and is the only one it is for", async () => {
    const asked = instagram(({ url }) =>
      url.pathname.endsWith("/7")
        ? { id: "7", caption: "Kopi", permalink: "https://ig.test/7" }
        : undefined
    );
    const { content } = await price({
      conditions: [
        { field: "post", is: true, values: [{ channelId, id: "7" }] },
      ],
    });
    expect(content.posts).toEqual([
      {
        id: "7",
        channelId,
        caption: "Kopi",
        url: "https://ig.test/7",
        picture: null,
      },
    ]);
    await comments({ text: "halo", media: { id: "8" }, comment_id: "c8" });
    expect(to(asked, "/messages")).toHaveLength(0);
    await comments({ text: "halo" });
    expect(to(asked, "/messages")).toHaveLength(1);
  });
});

describe("messages", () => {
  const meta = () =>
    stubFetch(() => ({
      messages: [{ id: `wamid.out.${Bun.randomUUIDv7()}` }],
    }));
  const said = (calls: TCall[]) =>
    to(calls, "/messages").flatMap(({ body }) => {
      const { text } = body as { text?: { body: string } };
      return text ? text.body : [];
    });

  test("the first one is greeted by name, once", async () => {
    const asked = meta();
    await save({
      trigger: "first-message",
      conditions: [],
      actions: [{ type: "message", text: "Halo {name}, selamat datang!" }],
    });
    await receiveWhatsapp({ from: "6281200000001", text: "hai" });
    await receiveWhatsapp({ from: "6281200000001", text: "ada orang?" });
    expect(said(asked)).toEqual(["Halo Sari, selamat datang!"]);
    // It greeted; nobody has read what they want yet.
    expect((await chats())[0]?.unreadCount).toBe(2);
  });

  test("one for every message holds back, one for a word does not", async () => {
    const asked = meta();
    await save({
      trigger: "message",
      conditions: [],
      actions: [{ type: "message", text: "Kami tutup" }],
    });
    await receiveWhatsapp({ from: "6281200000001", text: "halo" });
    await receiveWhatsapp({ from: "6281200000001", text: "halo?" });
    expect(said(asked)).toEqual(["Kami tutup"]);

    await save({
      trigger: "message",
      conditions: [{ field: "words", is: true, values: ["alamat"] }],
      actions: [{ type: "message", text: "Jl. Senja 1" }],
    });
    await receiveWhatsapp({ from: "6281200000001", text: "alamat?" });
    await receiveWhatsapp({ from: "6281200000001", text: "alamat dong" });
    expect(said(asked).slice(1)).toEqual(["Jl. Senja 1", "Jl. Senja 1"]);
  });

  test("gives the chat to someone, and moves the contact", async () => {
    meta();
    await save({
      trigger: "message",
      conditions: [{ field: "stage", is: true, values: ["new"] }],
      actions: [
        { type: "assign", userId: ownerId },
        { type: "stage", stageId: "won" },
      ],
    });
    await receiveWhatsapp({ from: "6281200000001", text: "jadi beli" });
    const [chat] = await chats();
    expect(chat).toMatchObject({
      assignedTo: ownerId,
      contact: { stageId: "won" },
    });
    // No longer at that stage: it is done.
    await receiveWhatsapp({ from: "6281200000001", text: "makasih" });
    expect((await saved())[0]?.runs).toBe(1);
  });

  test("a stage or a tag the team gives sets one off", async () => {
    const asked = meta();
    await receiveWhatsapp({ from: "6281200000001", text: "transfer sudah" });
    await save({
      trigger: "stage",
      conditions: [{ field: "stage", is: true, values: ["won"] }],
      actions: [
        { type: "message", text: "Terima kasih {name}!" },
        { type: "tag", tags: ["pelanggan"] },
      ],
    });
    const [chat] = await chats();
    const id = chat?.contactId as string;
    await owner("PUT", crm.contactById(id), { stageId: "won" });
    await Bun.sleep(300);
    expect(said(asked)).toEqual(["Terima kasih Sari!"]);
    const { content } = await owner<TCrmContact>("GET", crm.contactById(id));
    expect(content.tags).toEqual(["pelanggan"]);
  });
});

describe("TikTok comments", () => {
  const APP = { appId: "71234", appSecret: "tiktok-secret" };
  const US = "business-1";
  let channelId = "";
  beforeEach(async () => {
    await Connections.keep("tiktok", { keys: APP, name: "App 71234" });
    await Connections.apply();
    const token = {
      accessToken: encrypt("tt-token"),
      refreshToken: encrypt("tt-refresh"),
      accessTokenExpiresAt: new Date(Date.now() + 86_400_000),
    };
    const channel = await prisma.crmChannel.create({
      data: {
        id: "tt",
        name: "@kopisenja",
        type: "TIKTOK",
        externalChannelId: `tiktok:${US}`,
        marketplaceShop: {
          create: { id: "shop", platform: "TIKTOK", shopId: US, ...token },
        },
      },
    });
    channelId = channel.id;
  });

  const ok = (data: object = {}) => ({ code: 0, message: "OK", data });
  const tiktok = (extra: (call: TCall) => unknown = () => undefined) =>
    stubFetch((call) => {
      const answer = extra(call);
      if (answer !== undefined) return answer;
      const { pathname } = call.url;
      if (pathname.endsWith("/comment/list/")) {
        const [id] = JSON.parse(
          call.url.searchParams.get("comment_ids") as string
        );
        return ok({
          comments: [
            {
              comment_id: id,
              text: "harga berapa?",
              owner: false,
              unique_identifier: "u-sari",
              username: "sari.w",
              display_name: "Sari W",
            },
          ],
        });
      }
      if (pathname.endsWith("/message/send/")) {
        return ok({ message: { message_id: Bun.randomUUIDv7() } });
      }
      return ok();
    });
  const tells = async (event: string, content: string | object) => {
    const body = JSON.stringify({
      client_key: APP.appId,
      event,
      create_time: 1,
      user_openid: US,
      content: typeof content === "string" ? content : JSON.stringify(content),
    });
    const t = Math.floor(Date.now() / 1000);
    const s = createHmac("sha256", APP.appSecret)
      .update(`${t}.${body}`)
      .digest("hex");
    const { status } = await app.request(crm.tiktokWebhook, {
      method: "POST",
      headers: { "TikTok-Signature": `t=${t},s=${s}` },
      body,
    });
    await Bun.sleep(250);
    return status;
  };
  // Numbers, as TikTok sends them: too long for JavaScript.
  const COMMENT = "7247303576418566913";
  const commented = `{"comment_id":${COMMENT},"video_id":7203946942097902849,"parent_comment_id":0,"comment_type":"comment","comment_action":"insert","unique_identifier":"u-sari","timestamp":1687394416109}`;
  const eager = {
    from: "sari.w",
    comment_id: COMMENT,
    comment_text: "harga berapa?",
    unique_identifier: "u-sari",
    timestamp: 1701090879815,
  };
  const price = (conditions: TAutomationRequest["conditions"] = []) =>
    save({
      trigger: "comment",
      conditions: [
        { field: "words", is: true, values: ["harga"] },
        ...conditions,
      ],
      actions: [
        { type: "message", text: "Halo {name}, Rp 150.000" },
        { type: "comment", text: "Cek DM ya" },
        { type: "tag", tags: ["tiktok"] },
      ],
    });
  const sent = (calls: TCall[]) =>
    to(calls, "/message/send/").map(({ body }) => body);
  const replies = (calls: TCall[]) =>
    to(calls, "/comment/reply/create/").map(({ body }) => body);

  test("the reply comes at once, the message when TikTok lets us", async () => {
    const asked = tiktok();
    expect((await price()).status).toBe(201);
    // It asked TikTok for the messages it may send, and to be told of comments.
    expect(to(asked, "/direct_reply/update/")).toHaveLength(1);
    expect(
      to(asked, "/webhook/update/").map(
        ({ body }) => (body as { event_type: string }).event_type
      )
    ).toEqual(["DIRECT_MESSAGE", "COMMENT"]);

    expect(await tells("comment.update", commented)).toBe(200);
    expect(replies(asked)).toEqual([
      {
        business_id: US,
        video_id: "7203946942097902849",
        comment_id: COMMENT,
        text: "Cek DM ya",
      },
    ]);
    expect(sent(asked)).toEqual([]);

    await tells("im_receive_high_intent_comment", eager);
    await tells("im_receive_high_intent_comment", eager);
    expect(sent(asked)).toEqual([
      {
        business_id: US,
        direct_reply: {
          reply_type: "COMMENT_REPLY",
          comment_reply: { comment_id: COMMENT },
        },
        message_type: "TEXT",
        text: { body: "Halo Sari, Rp 150.000" },
      },
    ]);
    const [chat] = await chats();
    expect(chat).toMatchObject({
      platform: "TIKTOK",
      contact: { name: "Sari W", tiktokUsername: "sari.w", tags: ["tiktok"] },
    });
  });

  test("for one video, the message waits until TikTok says which it was", async () => {
    const asked = tiktok(({ url }) =>
      url.pathname.endsWith("/video/list/")
        ? ok({ videos: [{ item_id: "7203946942097902849", caption: "Kopi" }] })
        : undefined
    );
    const { status } = await price([
      {
        field: "post",
        is: true,
        values: [{ channelId, id: "7203946942097902849" }],
      },
    ]);
    expect(status).toBe(201);
    await tells("im_receive_high_intent_comment", eager);
    expect(sent(asked)).toEqual([]);
    await tells("comment.update", commented);
    expect(sent(asked)).toHaveLength(1);
  });

  test("once they write back, the chat goes on from there", async () => {
    const asked = tiktok();
    await price();
    await tells("comment.update", commented);
    await tells("im_receive_high_intent_comment", eager);
    const [before] = await chats();
    const reply = () =>
      owner("POST", crm.conversationMessages(before?.id as string), {
        content: "Mau berapa?",
      });
    expect((await reply()).status).toBe(422);

    await tells("im_receive_msg", {
      from: "sari.w",
      from_user: { id: "u-sari", role: "personal_account" },
      to_user: { id: US, role: "business_account" },
      conversation_id: "conv+1",
      message_id: "m-2",
      timestamp: Date.now(),
      type: "text",
      text: { body: "mau 2" },
    });
    const all = await chats();
    expect(all).toHaveLength(1);
    expect(all[0]?.messages[0]?.content).toBe("mau 2");
    expect((await reply()).status).toBe(201);
    expect(sent(asked).at(-1)).toMatchObject({
      recipient: "conv+1",
      text: { body: "Mau berapa?" },
    });
  });

  test("a forged event is turned away", async () => {
    tiktok();
    const { status } = await app.request(crm.tiktokWebhook, {
      method: "POST",
      headers: {
        "TikTok-Signature": `t=${Math.floor(Date.now() / 1000)},s=00`,
      },
      body: "{}",
    });
    expect(status).toBe(401);
  });
});

describe("stages and tags", () => {
  const labels = async () => (await owner<TLabels>("GET", crm.labels)).content;
  const contact = (extra: object = {}) =>
    owner<TCrmContact>("POST", crm.contacts, {
      name: "Sari",
      category: "EMAIL",
      email: "sari@example.com",
      ...extra,
    });

  test("are the team's own: named, put in order, thrown away", async () => {
    await owner("POST", crm.stages, { name: "Nego", colour: "orange" });
    const { stages } = await labels();
    expect(stages.map(({ name }) => name)).toEqual(["New", "Won", "Nego"]);
    const ids = stages.map(({ id }) => id);
    await owner("PUT", crm.stageOrder, { ids: [ids[2], ids[0], ids[1]] });
    await owner("PUT", crm.stageById("won"), { name: "Beli", colour: "lime" });
    expect((await labels()).stages.map(({ name }) => name)).toEqual([
      "Nego",
      "New",
      "Beli",
    ]);

    // Someone new starts at the first.
    const { content } = await contact();
    expect(content.stageId).toBe(ids[2] as string);
    await owner("DELETE", crm.stageById(ids[2] as string));
    expect(
      (await owner<TCrmContact>("GET", crm.contactById(content.id))).content
        .stageId
    ).toBeNull();
  });

  test("a renamed tag is renamed everywhere, and two can become one", async () => {
    const { content } = await contact({ tags: ["vip", "grosir"] });
    await owner("POST", crm.tags, { name: "langganan", colour: "pink" });
    await save({
      trigger: "tag",
      conditions: [{ field: "tag", is: true, values: ["grosir"] }],
      actions: [{ type: "tag", tags: ["grosir", "besar"] }],
    });
    await owner("PUT", crm.tagByName("grosir"), {
      name: "vip",
      colour: "teal",
    });
    const { tags } = (
      await owner<TCrmContact>("GET", crm.contactById(content.id))
    ).content;
    expect(tags).toEqual(["vip"]);
    expect((await labels()).tags).toEqual([
      { name: "langganan", colour: "pink", contacts: 0 },
      { name: "vip", colour: "teal", contacts: 1 },
    ]);
    expect((await saved())[0]).toMatchObject({
      conditions: [{ values: ["vip"] }],
      actions: [{ tags: ["vip", "besar"] }],
    });
  });

  test("one an automation uses stays", async () => {
    await save({
      trigger: "message",
      conditions: [],
      actions: [
        { type: "stage", stageId: "won" },
        { type: "tag", tags: ["vip"] },
        { type: "assign", userId: ownerId },
      ],
    });
    expect((await owner("DELETE", crm.stageById("won"))).status).toBe(409);
    expect((await owner("DELETE", crm.tagByName("vip"))).status).toBe(409);
  });
});

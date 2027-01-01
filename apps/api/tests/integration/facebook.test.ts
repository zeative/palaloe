import { beforeEach, describe, expect, test } from "bun:test";
import { createHmac } from "node:crypto";
import {
  apiUrl,
  type TAutomation,
  type TConnectResult,
  type TCrmConversation,
  type TPage,
} from "@palaloe/contracts";
import { prisma } from "$pkg/prisma";
import { stubFetch, type TCall } from "../stub-fetch";
import { addPerson, app, type as, signIn, useDatabase } from "./harness";

/** A Page of Facebook, with Meta acted out: connected, written to, and commented on. */

useDatabase();

const { crm, connections } = apiUrl;
const PAGE = "104000000000001";
const OTHER = "104000000000002";
const SARI = "7000000000000001";
const KEYS = { appId: "2343893643118441", appSecret: "secret" };

let owner: ReturnType<typeof as>;
beforeEach(async () => {
  await addPerson("OWNER", "maya@shop.test");
  owner = (await signIn("maya@shop.test")).call;
});

type TMeta = {
  pages?: { id: string; name: string; access_token: string }[];
  expiresAt?: number;
  scopes?: string[];
  /** Answers for one path, before all the others. */
  answer?: (call: TCall) => unknown;
};
function meta({
  pages = [{ id: PAGE, name: "Kopi Senja", access_token: "EAApage" }],
  expiresAt = 0,
  scopes = ["pages_messaging", "pages_manage_metadata", "pages_show_list"],
  answer,
}: TMeta = {}) {
  let number = 0;
  return stubFetch((call) => {
    const own = answer?.(call);
    if (own !== undefined) return own;
    const path = call.url.pathname.replace(/^\/v[\d.]+\//, "");
    if (path === "debug_token") {
      const isPage = call.url.searchParams.get("input_token") === "EAApage";
      return {
        data: {
          is_valid: true,
          app_id: KEYS.appId,
          scopes,
          expires_at: isPage ? 0 : expiresAt,
        },
      };
    }
    if (path === "me/accounts") return { data: pages };
    if (path === "oauth/access_token") return { access_token: "EAAlong" };
    if (path.endsWith("/messages")) {
      return { recipient_id: SARI, message_id: `m_ours${++number}` };
    }
    if (path === SARI) return { first_name: "Sari", last_name: "Dewi" };
    return { success: true, id: "1" };
  });
}
const pathsOf = (calls: TCall[]) =>
  calls.map(({ url }) => url.pathname.replace(/^\/v[\d.]+\//, ""));

const connect = (values: Record<string, string> = {}) =>
  owner<TConnectResult>("PUT", connections.byId("facebook"), {
    values: { ...KEYS, accessToken: "EAAuser", ...values },
  });

const hear = async (entry: object, secret = KEYS.appSecret) => {
  const body = JSON.stringify({
    object: "page",
    entry: [{ id: PAGE, time: Date.now(), ...entry }],
  });
  const signature = createHmac("sha256", secret).update(body).digest("hex");
  return app.request(crm.metaWebhook, {
    method: "POST",
    headers: { "X-Hub-Signature-256": `sha256=${signature}` },
    body,
  });
};
const event = (what: object, isOurs = false) => ({
  messaging: [
    {
      sender: { id: isOurs ? PAGE : SARI },
      recipient: { id: isOurs ? SARI : PAGE },
      timestamp: Date.now(),
      ...what,
    },
  ],
});
const says = (text: string, mid = `m_${Bun.randomUUIDv7()}`, more = {}) =>
  hear(event({ message: { mid, text, ...more } }));

const chat = async () =>
  (await owner<TPage<TCrmConversation>>("GET", crm.conversations)).content
    .entries[0] as TCrmConversation;
const messages = () =>
  prisma.crmMessage.findMany({ orderBy: { createdAt: "asc" } });

describe("connecting a Page", () => {
  test("has its messages sent here, and keeps the Page's own token", async () => {
    const calls = meta();
    const { content, status } = await connect();
    expect(status).toBe(200);
    expect(content.id).toBe(`facebook:${PAGE}`);
    const listening = calls.find(({ url }) =>
      url.pathname.endsWith(`/${PAGE}/subscribed_apps`)
    );
    expect(listening?.headers.get("authorization")).toBe("Bearer EAApage");
    expect(listening?.url.searchParams.get("subscribed_fields")).toContain(
      "messages"
    );
    const channel = await prisma.crmChannel.findFirst({
      where: { type: "FACEBOOK" },
    });
    expect(channel).toMatchObject({
      type: "FACEBOOK",
      name: "Kopi Senja",
      externalChannelId: PAGE,
    });
  });

  test("asks which, when the token opens several", async () => {
    meta({
      pages: [
        { id: PAGE, name: "Kopi Senja", access_token: "EAApage" },
        { id: OTHER, name: "Kopi Pagi", access_token: "EAAother" },
      ],
    });
    const { content } = await connect();
    expect(content.ask).toEqual({
      field: "pageId",
      options: [
        { value: PAGE, label: "Kopi Senja" },
        { value: OTHER, label: "Kopi Pagi" },
      ],
    });
    expect((await connect({ pageId: OTHER })).content.id).toBe(
      `facebook:${OTHER}`
    );
  });

  test("makes a token that runs out last", async () => {
    const calls = meta({ expiresAt: Math.floor(Date.now() / 1000) + 3600 });
    const { content } = await connect();
    expect(pathsOf(calls)).toContain("oauth/access_token");
    const accounts = calls.find(({ url }) =>
      url.pathname.endsWith("me/accounts")
    );
    expect(accounts?.headers.get("authorization")).toBe("Bearer EAAlong");
    expect(
      content.connections.entries.find(({ id }) => id === content.id)?.expiresAt
    ).toBeNull();
  });

  test("takes the token of a Page itself", async () => {
    meta({
      answer: ({ url }) => {
        if (url.pathname.endsWith("me/accounts")) {
          return Response.json(
            { error: { message: "nonexisting field (accounts)", code: 100 } },
            { status: 400 }
          );
        }
        if (url.pathname.endsWith("/me")) {
          return { id: PAGE, name: "Kopi Senja" };
        }
      },
    });
    expect((await connect({ accessToken: "EAApage" })).content.id).toBe(
      `facebook:${PAGE}`
    );
  });

  test("says which permission the token lacks", async () => {
    meta({ scopes: ["pages_manage_metadata"] });
    const { status, body } = await connect();
    expect(status).toBe(422);
    expect(body.message).toContain("pages_messaging");
  });
});

describe("Messenger", () => {
  beforeEach(async () => {
    meta();
    await connect();
  });

  test("brings in what they write, under their name", async () => {
    expect((await says("Halo kak")).status).toBe(200);
    expect((await says("Halo", "m_forged", {})).status).toBe(200);
    await Bun.sleep(50);
    const { contact, platform, unreadCount } = await chat();
    expect({ platform, unreadCount, name: contact?.name }).toEqual({
      platform: "FACEBOOK",
      unreadCount: 2,
      name: "Sari Dewi",
    });
  });

  test("believes nobody who cannot sign", async () => {
    const answer = await hear(
      event({ message: { mid: "m_x", text: "x" } }),
      "another"
    );
    expect(answer.status).toBe(401);
    expect(await messages()).toHaveLength(0);
  });

  test("answers them, quoting what was picked", async () => {
    await says("Masih ada?", "m_1");
    const { id } = await chat();
    const [first] = await messages();
    const calls = meta();
    const { status } = await owner("POST", crm.conversationMessages(id), {
      content: "Masih kak",
      quotedMessageId: first?.id,
    });
    expect(status).toBeLessThan(300);
    expect(calls.at(-1)?.body).toEqual({
      recipient: { id: SARI },
      messaging_type: "RESPONSE",
      message: { text: "Masih kak" },
      reply_to: { mid: "m_1" },
    });
    // Meta tells us of our own answer as well, and that they read it.
    await hear(
      event(
        { message: { mid: "m_ours1", text: "Masih kak", is_echo: true } },
        true
      )
    );
    await hear(event({ read: { watermark: Date.now() + 1000 } }));
    const all = await messages();
    expect(all).toHaveLength(2);
    expect(all[1]).toMatchObject({
      externalMessageId: "m_ours1",
      deliveryStatus: "READ",
    });
  });

  test("closes the reply after a day, as Meta does", async () => {
    await says("Halo");
    const { id } = await chat();
    await prisma.crmConversation.update({
      where: { id },
      data: { lastInboundAt: new Date(Date.now() - 25 * 3_600_000) },
    });
    const { status } = await owner("POST", crm.conversationMessages(id), {
      content: "Halo?",
    });
    expect(status).toBe(422);
  });

  test("shows pictures, stickers once, and what was changed", async () => {
    await says("Ini", "m_2", {
      attachments: [
        { type: "image", payload: { url: "https://scontent.xx.fbcdn.net/1" } },
        { type: "image", payload: { url: "https://scontent.xx.fbcdn.net/2" } },
      ],
    });
    await says("", "m_3", {
      attachments: [
        {
          type: "sticker",
          payload: { url: "https://scontent.xx.fbcdn.net/s", sticker_id: 1 },
        },
        { type: "image", payload: { url: "https://scontent.xx.fbcdn.net/s" } },
      ],
    });
    await hear(
      event({ message_edit: { mid: "m_2", text: "Yang ini", num_edit: 1 } })
    );
    await hear(
      event({ reaction: { mid: "m_2", action: "react", emoji: "❤️" } })
    );
    const all = await messages();
    expect(all.map(({ mediaType }) => mediaType)).toEqual([
      "image",
      "image",
      "image",
    ]);
    expect(all[0]?.content).toBe("Yang ini");
    expect(all[0]?.editedAt).not.toBeNull();
    expect(all[0]?.reactions).toMatchObject([{ emoji: "❤️" }]);
    expect((await chat()).unreadCount).toBe(2);
  });

  test("keeps what the Page answers from elsewhere", async () => {
    await says("Halo");
    await hear(
      event(
        { message: { mid: "m_phone", text: "Dari HP", is_echo: true } },
        true
      )
    );
    const all = await messages();
    expect(all.map(({ sender }) => sender)).toEqual(["USER", "AGENT"]);
    expect((await chat()).unreadCount).toBe(0);
  }, 10_000);
});

describe("a comment under a post of the Page", () => {
  const comment = (value: object) =>
    hear({
      changes: [
        {
          field: "feed",
          value: {
            item: "comment",
            verb: "add",
            comment_id: `${PAGE}_9`,
            post_id: `${PAGE}_5`,
            from: { id: SARI, name: "Sari Dewi" },
            message: "harga?",
            ...value,
          },
        },
      ],
    });

  test("is answered by an automation, in private and under it", async () => {
    meta({
      answer: ({ url }) =>
        url.pathname.endsWith(`/${PAGE}_5`)
          ? {
              id: `${PAGE}_5`,
              message: "Kopi baru",
              permalink_url: "https://www.facebook.com/5",
            }
          : undefined,
    });
    await connect();
    const channel = await prisma.crmChannel.findFirstOrThrow({
      where: { type: "FACEBOOK" },
    });
    const made = await owner<TAutomation>("POST", crm.automations, {
      trigger: "comment",
      conditions: [
        {
          field: "post",
          is: true,
          values: [{ channelId: channel.id, id: `${PAGE}_5` }],
        },
      ],
      actions: [
        { type: "message", text: "Halo {name}, harganya 25rb" },
        { type: "comment", text: "Sudah kami DM ya" },
      ],
    });
    expect(made.status).toBeLessThan(300);
    const calls = meta();
    await comment({});
    // Told of the same one again, of one that was changed, and of our own.
    await comment({});
    await comment({ verb: "edited", comment_id: `${PAGE}_10` });
    await comment({ from: { id: PAGE }, comment_id: `${PAGE}_11` });
    expect(
      calls
        .filter(({ url }) => /\/(messages|comments)$/.test(url.pathname))
        .map(({ body }) => body)
    ).toEqual([
      {
        recipient: { comment_id: `${PAGE}_9` },
        message: { text: "Halo Sari, harganya 25rb" },
      },
      { message: "Sudah kami DM ya" },
    ]);
    const { contact, platform } = await chat();
    expect({ platform, name: contact?.name }).toEqual({
      platform: "FACEBOOK",
      name: "Sari Dewi",
    });
  });
});

import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { createHmac } from "node:crypto";
import {
  apiUrl,
  type TConnection,
  type TConnections,
  type TConnectionView,
  type TConnectResult,
  type TCrmChannel,
  type TCrmConversation,
  type TCrmMarketplaceStatus,
  type TPage,
} from "@palaloe/contracts";
import * as Connections from "$modules/connections/service";
import { env } from "$pkg/config";
import { accountOf, accountsOf } from "$pkg/connections";
import { instagramSendText } from "$pkg/meta";
import { prisma } from "$pkg/prisma";
import { stubFetch, type TCall } from "../stub-fetch";
import { addPerson, app, as, signIn, useDatabase } from "./harness";

useDatabase();

const { connections, crm } = apiUrl;
let owner: ReturnType<typeof as>;
let admin: ReturnType<typeof as>;
beforeEach(async () => {
  await addPerson("OWNER", "maya@shop.test");
  await addPerson("ADMIN", "dimas@shop.test");
  owner = (await signIn("maya@shop.test")).call;
  admin = (await signIn("dimas@shop.test")).call;
});

const connect = (
  service: TConnection,
  values: Record<string, string>,
  which: { account?: string; like?: string } = {}
) =>
  owner<TConnectResult>("PUT", connections.byId(service), { values, ...which });
/** One pasted in the app, by its id or, when there is just one, its service. */
const seen = async (id: string): Promise<TConnectionView> => {
  const { content } = await owner<TConnections>("GET", connections.root);
  const found = content.entries.find(
    (entry) =>
      entry.id === id || (entry.service === id && entry.source === "app")
  );
  if (!found) throw new Error(id);
  return found;
};
const pasted = (service: "whatsapp" | "instagram") =>
  accountsOf(service).filter(({ source }) => source === "app");
const FIRST = "whatsapp:5001";

const TOKEN = "EAAB-very-secret-token-7788";
const SECRET = "app-secret-of-the-shop-5566";
const WHATSAPP = {
  appId: "9001",
  appSecret: SECRET,
  accessToken: TOKEN,
  accountId: "7001",
};

/** Meta, for one app with one WhatsApp account. */
const meta = (over: {
  token?: Record<string, unknown>;
  numbers?: Record<string, unknown>[];
  register?: (pin: string) => unknown;
  callback?: string;
}) =>
  stubFetch(({ url, method, headers, body }: TCall) => {
    const path = url.pathname.replace(/^\/v[\d.]+/, "");
    if (path === "/debug_token") {
      if (headers.get("authorization") !== `Bearer 9001|${SECRET}`) {
        return Response.json(
          { error: { message: "Invalid OAuth access token", code: 190 } },
          { status: 400 }
        );
      }
      return {
        data: {
          app_id: "9001",
          is_valid: true,
          expires_at: 0,
          scopes: [
            "whatsapp_business_messaging",
            "whatsapp_business_management",
          ],
          ...over.token,
        },
      };
    }
    if (path === "/7001/phone_numbers") {
      return {
        data: over.numbers ?? [
          {
            id: "5001",
            display_phone_number: "+62 812-3456-7890",
            verified_name: "Toko Kopi",
          },
        ],
      };
    }
    if (path === "/5001/phone_numbers") {
      const message =
        "(#100) Tried accessing nonexisting field (phone_numbers)";
      return Response.json({ error: { message, code: 100 } }, { status: 400 });
    }
    if (path === "/7001/subscribed_apps" && method !== "GET") {
      return { success: true };
    }
    if (path.endsWith("/messages"))
      return { messages: [{ id: Bun.randomUUIDv7() }] };
    if (path === "/5001/register" && over.register) {
      return over.register((body as { pin: string }).pin);
    }
    if (path === "/9001/subscriptions") {
      if (method === "POST") return { success: true };
      return {
        data: over.callback
          ? [
              {
                object: "whatsapp_business_account",
                callback_url: over.callback,
                active: true,
                fields: ["messages", "calls"].map((name) => ({
                  name,
                  version: "v27.0",
                })),
              },
            ]
          : [],
      };
    }
    throw new Error(`${method} ${url.href}`);
  });

describe("pasting WhatsApp's keys", () => {
  test("they are checked, locked away, used at once, and never shown", async () => {
    const calls = meta({});
    const { status, body } = await connect("whatsapp", {
      ...WHATSAPP,
      // As it comes off a page.
      accessToken: ` ${TOKEN}\n`,
    });
    expect(status).toBe(200);
    expect(body.content?.ask).toBeNull();
    for (const secret of [TOKEN, SECRET]) {
      expect(JSON.stringify(body)).not.toContain(secret);
    }
    expect(await seen("whatsapp")).toMatchObject({
      on: true,
      source: "app",
      name: "Toko Kopi, +62 812-3456-7890",
      values: { appId: "9001", accountId: "7001", phoneNumberId: "5001" },
      hints: { accessToken: "7788", appSecret: "5566" },
      expiresAt: null,
      problem: null,
      heard: false,
    });
    const row = await prisma.connection.findFirstOrThrow();
    expect(row.encryptedKeys).not.toContain(TOKEN);
    // Meta was asked to send this account's messages.
    expect(calls.at(-1)).toMatchObject({ method: "POST" });
    expect(calls.at(-1)?.url.pathname).toEndWith("/7001/subscribed_apps");

    // The number is a channel now, without a restart, beside the one from the
    // environment.
    expect(accountOf("whatsapp", "5001")?.accessToken).toBe(TOKEN);
    const { entries } = (await admin<TPage<TCrmChannel>>("GET", crm.channels))
      .content;
    expect(
      entries.map(({ name, connected, phone }) => ({ name, connected, phone }))
    ).toContainEqual({
      name: "Toko Kopi",
      connected: true,
      phone: "6281234567890",
    });
    expect(entries.filter(({ connected }) => connected)).toHaveLength(2);
  });

  test("a message signed with the pasted secret gets in, and is noted", async () => {
    meta({});
    const body = JSON.stringify({
      object: "whatsapp_business_account",
      entry: [
        {
          id: "7001",
          changes: [
            {
              field: "messages",
              value: { metadata: { phone_number_id: "5001" } },
            },
          ],
        },
      ],
    });
    const deliver = async () =>
      (
        await app.request(crm.metaWebhook, {
          method: "POST",
          headers: {
            "X-Hub-Signature-256": `sha256=${createHmac("sha256", SECRET).update(body).digest("hex")}`,
          },
          body,
        })
      ).status;
    expect(await deliver()).toBe(401);
    await connect("whatsapp", WHATSAPP);
    expect(await deliver()).toBe(200);
    expect((await seen("whatsapp")).heard).toBe(true);
    // Checking the same account again does not forget it.
    const again = await connect("whatsapp", {}, { account: FIRST });
    expect(again.status).toBe(200);
    expect((await seen("whatsapp")).heard).toBe(true);
  });

  test("each mistake is told at its own field, and nothing is kept", async () => {
    const field = async (values: Record<string, string>) => {
      const { status, body } = await connect("whatsapp", {
        ...WHATSAPP,
        ...values,
      });
      expect(status).toBeGreaterThanOrEqual(400);
      return body.errors.map((error) => error.field);
    };
    meta({});
    expect(await field({ appSecret: "wrong" })).toEqual(["appSecret"]);
    expect(await field({ appId: "my app" })).toEqual(["appId"]);
    expect(await field({ surprise: "x" })).toEqual(["surprise"]);
    meta({ token: { is_valid: false, error: { message: "Expired" } } });
    expect(await field({})).toEqual(["accessToken"]);
    meta({ token: { app_id: "1" } });
    expect(await field({})).toEqual(["accessToken"]);
    meta({ token: { scopes: ["whatsapp_business_messaging"] } });
    const { body } = await connect("whatsapp", WHATSAPP);
    expect(body.message).toContain("whatsapp_business_management");
    expect(body.message).not.toContain("whatsapp_business_messaging");
    meta({ numbers: [] });
    expect(await field({})).toEqual(["accountId"]);
    meta({});
    const number = await connect("whatsapp", {
      ...WHATSAPP,
      accountId: "5001",
    });
    expect(number.body.message).toContain("the ID of a number");
    expect(await prisma.connection.count()).toBe(0);
    expect(pasted("whatsapp")).toEqual([]);
  });

  test("with several numbers it asks which one", async () => {
    meta({
      numbers: [
        { id: "5001", display_phone_number: "+62 1", verified_name: "One" },
        { id: "5002", display_phone_number: "+62 2", verified_name: "Two" },
      ],
    });
    const first = await connect("whatsapp", WHATSAPP);
    expect(first.content.ask).toEqual({
      field: "phoneNumberId",
      options: [
        { value: "5001", label: "+62 1, One" },
        { value: "5002", label: "+62 2, Two" },
      ],
    });
    expect(await prisma.connection.count()).toBe(0);
    await connect("whatsapp", { ...WHATSAPP, phoneNumberId: "5002" });
    expect(pasted("whatsapp").map(({ account }) => account)).toEqual(["5002"]);
  });

  test("a new number is switched on with a PIN, which is not kept", async () => {
    const pins: string[] = [];
    meta({
      numbers: [
        {
          id: "5001",
          display_phone_number: "+62 1",
          verified_name: "One",
          status: "PENDING",
        },
      ],
      register: (pin) => {
        pins.push(pin);
        return pin === "123456"
          ? { success: true }
          : Response.json(
              { error: { message: "PIN mismatch", code: 133005 } },
              { status: 400 }
            );
      },
    });
    const first = await connect("whatsapp", WHATSAPP);
    expect(first.content.ask).toEqual({ field: "pin", options: [] });
    expect(pins).toEqual([]);
    const wrong = await connect("whatsapp", { ...WHATSAPP, pin: "000000" });
    expect(wrong.body.errors[0]?.field).toBe("pin");
    const right = await connect("whatsapp", { ...WHATSAPP, pin: "123456" });
    expect(right.content.ask).toBeNull();
    expect(JSON.stringify(pasted("whatsapp"))).not.toContain("123456");
  });

  describe("on a server Meta can reach", () => {
    const address = env as { API_PUBLIC_URL?: string };
    const here = "https://api.shop.test/crm/webhooks/meta";
    beforeEach(() => {
      address.API_PUBLIC_URL = "https://api.shop.test";
    });
    afterEach(() => {
      address.API_PUBLIC_URL = undefined;
    });
    const sent = (calls: TCall[]) =>
      calls.filter(
        ({ url, method }) =>
          url.pathname.endsWith("/9001/subscriptions") && method === "POST"
      );

    test("the webhook is set without anyone filling in a form", async () => {
      const calls = meta({});
      await connect("whatsapp", WHATSAPP);
      expect(sent(calls)).toHaveLength(1);
      expect(sent(calls)[0]?.body).toMatchObject({
        object: "whatsapp_business_account",
        callback_url: here,
        verify_token: "test-verify-token",
        fields: "messages,calls",
      });
      expect(await seen("whatsapp")).toMatchObject({
        heard: true,
        problem: null,
      });
    });

    test("one that is already right is left as it is", async () => {
      const calls = meta({ callback: here });
      await connect("whatsapp", WHATSAPP);
      expect(sent(calls)).toHaveLength(0);
      expect((await seen("whatsapp")).heard).toBe(true);
    });

    test("a new address of ours is passed on, another system's is not", async () => {
      meta({ callback: here });
      await connect("whatsapp", WHATSAPP);
      address.API_PUBLIC_URL = "https://inbox.kopisenja.com";
      const moved = meta({ callback: here });
      await Connections.moved("https://api.shop.test");
      expect(sent(moved)[0]?.body).toMatchObject({
        callback_url: "https://inbox.kopisenja.com/crm/webhooks/meta",
      });
      const others = meta({ callback: "https://bot.elsewhere.test/hook" });
      await Connections.moved("https://api.shop.test");
      expect(sent(others)).toHaveLength(0);
    });

    test("one that feeds another system is not taken over", async () => {
      const calls = meta({ callback: "https://bot.elsewhere.test/hook" });
      await connect("whatsapp", WHATSAPP);
      expect(sent(calls)).toHaveLength(0);
      const one = await seen("whatsapp");
      expect(one).toMatchObject({ on: true, heard: false });
      expect(one.problem).toContain("bot.elsewhere.test");
      // The owner changes it at Meta, and Meta comes by.
      await Connections.metaCameBy();
      expect(await seen("whatsapp")).toMatchObject({
        heard: true,
        problem: null,
      });
    });
  });

  test("a token that ends says when", async () => {
    const ends = Math.floor(Date.now() / 1000) + 3600;
    meta({ token: { expires_at: ends } });
    await connect("whatsapp", WHATSAPP);
    const expiresAt = new Date(ends * 1000).toISOString();
    expect((await seen("whatsapp")).expiresAt).toBe(expiresAt);
    const { entries } = (await admin<TPage<TCrmChannel>>("GET", crm.channels))
      .content;
    expect(
      entries.find(({ name }) => name === "Toko Kopi")?.token
    ).toMatchObject({
      expiresAt,
    });
  });

  test("taking one out leaves the ones on the server", async () => {
    const calls = meta({});
    await connect("whatsapp", WHATSAPP);
    expect((await owner("DELETE", connections.byId(FIRST))).status).toBe(200);
    expect(pasted("whatsapp")).toEqual([]);
    expect(calls.at(-1)).toMatchObject({ method: "DELETE" });
    const server = connections.byId("whatsapp:100200300");
    expect((await owner("DELETE", server)).status).toBe(409);
    expect((await owner("DELETE", connections.byId("email"))).status).toBe(404);
    expect((await owner("DELETE", connections.byId("fax"))).status).toBe(404);
  });
});

describe("several accounts", () => {
  const numbers = [
    { id: "5001", display_phone_number: "+62 1", verified_name: "Dago" },
    { id: "5002", display_phone_number: "+62 2", verified_name: "Riau" },
  ];
  const both = async () => {
    const calls = meta({ numbers });
    await connect("whatsapp", { ...WHATSAPP, phoneNumberId: "5001" });
    // The second one is on the same app: nothing is pasted again, and with one
    // number left there is nothing to ask either.
    const second = await connect("whatsapp", {}, { like: FIRST });
    expect(second.content.ask).toBeNull();
    return calls;
  };

  test("a second number needs no keys pasted again", async () => {
    await both();
    expect(pasted("whatsapp").map(({ account }) => account)).toEqual([
      "5001",
      "5002",
    ]);
    const third = await connect("whatsapp", {}, { like: FIRST });
    expect([third.status, third.body.message]).toEqual([
      422,
      "Every number of this WhatsApp account is connected already",
    ]);
    // An account of another service is no template for this one.
    expect((await connect("instagram", {}, { like: FIRST })).status).toBe(404);
  });

  test("each customer is answered from the number they wrote to", async () => {
    const calls = await both();
    const write = async (number: string, id: string) => {
      const body = JSON.stringify({
        object: "whatsapp_business_account",
        entry: [
          {
            id: "7001",
            changes: [
              {
                field: "messages",
                value: {
                  metadata: { phone_number_id: number },
                  messages: [
                    {
                      id,
                      from: "6281234567890",
                      type: "text",
                      timestamp: String(Math.floor(Date.now() / 1000)),
                      text: { body: "Hi" },
                    },
                  ],
                },
              },
            ],
          },
        ],
      });
      await app.request(crm.metaWebhook, {
        method: "POST",
        headers: {
          "X-Hub-Signature-256": `sha256=${createHmac("sha256", SECRET).update(body).digest("hex")}`,
        },
        body,
      });
    };
    await write("5001", "wamid.a");
    await write("5002", "wamid.b");
    const { entries } = (
      await owner<TPage<TCrmConversation>>("GET", crm.conversations)
    ).content;
    // One person, two chats: one for each number.
    expect(entries).toHaveLength(2);
    expect(new Set(entries.map(({ contactId }) => contactId)).size).toBe(1);
    for (const { id } of entries) {
      await owner("POST", crm.conversationMessages(id), {
        content: "Hello",
        senderType: "AGENT",
      });
    }
    const from = calls
      .filter(
        ({ url, method }) => /messages$/.test(url.pathname) && method === "POST"
      )
      .map(({ url }) => url.pathname.split("/").at(-2));
    expect([...new Set(from)].sort()).toEqual(["5001", "5002"]);
  });

  test("taking one out leaves the other, and its messages coming", async () => {
    const calls = await both();
    await owner("DELETE", connections.byId(FIRST));
    expect(pasted("whatsapp").map(({ account }) => account)).toEqual(["5002"]);
    // Both are of one WhatsApp account, which is still listened to.
    expect(calls.some(({ method }) => method === "DELETE")).toBe(false);
  });

  test("a set from before there could be several finds its place", async () => {
    await both();
    await prisma.connection.delete({ where: { id: "whatsapp:5002" } });
    await prisma.connection.update({
      where: { id: FIRST },
      data: { id: "whatsapp" },
    });
    await Connections.load();
    expect(pasted("whatsapp").map(({ id }) => id)).toEqual([FIRST]);
    expect(await prisma.connection.findMany({ select: { id: true } })).toEqual([
      { id: FIRST },
    ]);
  });
});

describe("Instagram's token", () => {
  const KEYS = {
    appId: "9001",
    appSecret: SECRET,
    instagramAppSecret: "instagram-secret-1122",
    accessToken: "IGAA-first-0001",
  };
  const instagram = (renew: () => unknown = () => ({})) =>
    stubFetch(({ url }) => {
      const path = url.pathname.replace(/^\/v[\d.]+/, "");
      if (path === "/9001") return { id: "9001", name: "Shop" };
      if (path === "/me") return { user_id: "4001", username: "toko.kopi" };
      if (path === "/4001/subscribed_apps") return { success: true };
      if (path === "/refresh_access_token") return renew();
      throw new Error(url.href);
    });
  const age = (days: number) =>
    prisma.connection.update({
      where: { id: "instagram:4001" },
      data: { tokenAt: new Date(Date.now() - days * 24 * 60 * 60_000) },
    });

  test("an older app has a secret of its own for it, which is asked for", async () => {
    instagram();
    const { instagramAppSecret, ...rest } = KEYS;
    const first = await connect("instagram", rest);
    expect(first.content.ask).toEqual({
      field: "instagramAppSecret",
      options: [],
    });
    const then = await connect("instagram", { ...rest, instagramAppSecret });
    expect(then.content.id).toBe("instagram:4001");
    // Its webhook can only be set at Meta.
    expect((await seen("instagram")).heard).toBe(false);
  });

  test("tells whose it is, and is renewed before it ends", async () => {
    let renewals = 0;
    instagram(() => {
      renewals++;
      return { access_token: "IGAA-second-0002", expires_in: 60 * 86_400 };
    });
    expect((await connect("instagram", KEYS)).status).toBe(200);
    expect(await seen("instagram")).toMatchObject({
      name: "@toko.kopi",
      problem: null,
    });

    // Meta does not renew one that is younger than a day.
    await Connections.renewInstagram();
    expect(renewals).toBe(0);
    await age(2);
    await Connections.renewInstagram();
    expect(accountOf("instagram", "4001")?.accessToken).toBe(
      "IGAA-second-0002"
    );
    expect((await seen("instagram")).expiresAt).not.toBeNull();
    // It now lasts two months: no need to ask again tomorrow.
    await age(2);
    await Connections.renewInstagram();
    expect(renewals).toBe(1);
  });

  test("one that was revoked says so; a bad connection does not", async () => {
    instagram(() => {
      throw new TypeError("offline");
    });
    await connect("instagram", KEYS);
    await age(2);
    await Connections.renewInstagram();
    expect((await seen("instagram")).problem).toBeNull();
    instagram(() =>
      Response.json(
        { error: { message: "Session has expired", code: 190 } },
        { status: 400 }
      )
    );
    await Connections.renewInstagram();
    expect((await seen("instagram")).problem).toContain("Paste a new one");
  });
});

describe("Instagram with Meta's Unified login", () => {
  const KEYS = { appId: "9001", appSecret: SECRET, accessToken: "EAAG-one-1" };
  const KOPI = { id: "4001", username: "toko.kopi" };
  const TEH = { id: "4002", username: "toko.teh" };
  const unified = (
    over: {
      accounts?: object[];
      scopes?: string[];
      callback?: string;
      expires?: number;
      listen?: () => unknown;
    } = {}
  ) =>
    stubFetch(({ url, method }) => {
      const path = url.pathname.replace(/^\/v[\d.]+/, "");
      // Nothing of it is Instagram's own address.
      if (url.host !== "graph.facebook.com") throw new Error(url.href);
      if (path === "/debug_token") {
        return {
          data: {
            app_id: "9001",
            is_valid: true,
            expires_at: over.expires ?? 0,
            scopes: over.scopes ?? [
              "instagram_basic",
              "instagram_manage_messages",
            ],
          },
        };
      }
      if (path === "/me/assigned_instagram_accounts")
        return { data: over.accounts ?? [KOPI] };
      if (path.endsWith("/subscribed_apps"))
        return over.listen?.() ?? { success: true };
      if (path === "/9001/subscriptions") {
        if (method === "POST") return { success: true };
        const fields = ["messages", "message_reactions", "comments"];
        return {
          data: over.callback
            ? [
                {
                  object: "instagram",
                  callback_url: over.callback,
                  active: true,
                  fields,
                },
              ]
            : [],
        };
      }
      throw new Error(`${method} ${url.href}`);
    });
  const address = env as { API_PUBLIC_URL?: string };
  const here = "https://api.shop.test/crm/webhooks/meta";
  beforeEach(() => {
    address.API_PUBLIC_URL = "https://api.shop.test";
  });
  afterEach(() => {
    address.API_PUBLIC_URL = undefined;
  });
  const told = (calls: TCall[]) =>
    calls.filter(
      ({ url, method }) =>
        url.pathname.endsWith("/9001/subscriptions") && method === "POST"
    );

  test("asks for no Instagram app secret, and sets the webhook itself", async () => {
    const calls = unified();
    const { status, body } = await connect("instagram", KEYS);
    expect(status).toBe(200);
    expect(body.content?.ask).toBeNull();
    expect(told(calls)[0]?.body).toMatchObject({
      object: "instagram",
      callback_url: here,
      verify_token: "test-verify-token",
      fields: "messages,message_reactions,comments",
    });
    const listened = calls.find(({ url }) =>
      url.pathname.endsWith("/4001/subscribed_apps")
    );
    expect(listened?.url.searchParams.get("subscribed_fields")).toBe(
      "messages,message_reactions,comments"
    );
    expect(await seen("instagram")).toMatchObject({
      name: "@toko.kopi",
      problem: null,
      heard: true,
      expiresAt: null,
    });

    const sent = stubFetch(() => ({ message_id: "mid.1" }));
    await instagramSendText("4001", "sari", "Halo");
    expect(sent[0]?.url.href).toBe(
      `https://graph.facebook.com/${env.META_GRAPH_API_VERSION}/4001/messages`
    );
    expect(sent[0]?.headers.get("authorization")).toBe("Bearer EAAG-one-1");
  });

  test("a webhook that is right already is left as it is", async () => {
    const calls = unified({ callback: here });
    await connect("instagram", KEYS);
    expect(told(calls)).toHaveLength(0);
    expect((await seen("instagram")).heard).toBe(true);
  });

  test("a token for several accounts asks which, and one that is there is not", async () => {
    unified({ accounts: [KOPI, TEH] });
    const which = await connect("instagram", KEYS);
    expect(which.content.ask).toEqual({
      field: "instagramId",
      options: [
        { value: "4001", label: "@toko.kopi" },
        { value: "4002", label: "@toko.teh" },
      ],
    });
    const chosen = await connect("instagram", { ...KEYS, instagramId: "4002" });
    expect(chosen.content.id).toBe("instagram:4002");
    const rest = await connect("instagram", KEYS);
    expect(rest.content.id).toBe("instagram:4001");
    const none = await connect("instagram", KEYS);
    expect(none.status).toBe(422);
    expect(none.body.message).toContain("@toko.kopi, @toko.teh");
  });

  test("says what the token lacks", async () => {
    unified({ scopes: ["instagram_basic"] });
    const few = await connect("instagram", KEYS);
    expect(few.body.errors[0]?.field).toBe("accessToken");
    expect(few.body.message).toContain("instagram_manage_messages");
    unified({ accounts: [] });
    const none = await connect("instagram", KEYS);
    expect(none.body.message).toContain("opens no Instagram account");
  });

  test("one that could not be followed yet is tried again after the webhook", async () => {
    let isThere = false;
    unified({
      listen: () =>
        isThere
          ? undefined
          : Response.json(
              { error: { message: "No webhook" } },
              { status: 400 }
            ),
      callback: "https://bot.elsewhere.test/hook",
    });
    await connect("instagram", KEYS);
    const one = await seen("instagram");
    expect(one).toMatchObject({ on: true, heard: false });
    expect(one.problem).toContain("bot.elsewhere.test");
    // The owner changes it at Meta, and Meta comes by.
    isThere = true;
    await Connections.metaCameBy();
    for (let i = 0; i < 100 && (await seen("instagram")).problem; i++)
      await Bun.sleep(5);
    expect(await seen("instagram")).toMatchObject({
      heard: true,
      problem: null,
    });
  });

  test("its token is not Instagram's to renew, and says when it ends", async () => {
    const ends = Math.floor(Date.now() / 1000) + 5 * 86_400;
    const calls = unified({ expires: ends });
    await connect("instagram", KEYS);
    await prisma.connection.update({
      where: { id: "instagram:4001" },
      data: { tokenAt: new Date(Date.now() - 40 * 24 * 60 * 60_000) },
    });
    const before = calls.length;
    await Connections.renewInstagram();
    expect(calls).toHaveLength(before);
    expect((await seen("instagram")).expiresAt).toBe(
      new Date(ends * 1000).toISOString()
    );
  });

  test("a new address of ours is passed on", async () => {
    unified({ callback: here });
    await connect("instagram", KEYS);
    address.API_PUBLIC_URL = "https://inbox.kopisenja.com";
    const calls = unified({ callback: here });
    await Connections.moved("https://api.shop.test");
    expect(told(calls)[0]?.body).toMatchObject({
      callback_url: "https://inbox.kopisenja.com/crm/webhooks/meta",
    });
    expect((await seen("instagram")).heard).toBe(true);
  });
});

describe("the other services", () => {
  test("a store's key does not follow a new address", async () => {
    const calls = stubFetch(() => ({ products: [] }));
    await connect("store", { url: "https://one.test/api/", key: "k1-secret" });
    expect(calls[0]?.url.href).toStartWith("https://one.test/api/products?");
    expect((await seen("store")).name).toBe("one.test");
    // The address alone, unchanged: the stored key is checked again.
    expect(
      (await connect("store", { url: "https://one.test/api" })).status
    ).toBe(200);
    expect(calls[1]?.headers.get("authorization")).toBe("Bearer k1-secret");
    const moved = await connect("store", { url: "https://two.test/api" });
    expect(moved.status).toBe(400);
    expect(moved.body.errors).toEqual([
      { field: "key", message: "Paste it again for the new address" },
    ]);
    expect(calls).toHaveLength(2);
  });

  test("a store that refuses the key says it is the key", async () => {
    stubFetch(() => new Response("no", { status: 401 }));
    const { status, body } = await connect("store", {
      url: "https://one.test",
      key: "wrong",
    });
    expect([status, body.errors[0]?.field]).toEqual([422, "key"]);
  });

  test("a marketplace's app can be connected without a key on the server", async () => {
    stubFetch(() => ({ response: { push_message_list: [] } }));
    const shopee = async () =>
      (await admin<TCrmMarketplaceStatus>("GET", crm.marketplaceStatus)).content
        .SHOPEE;
    expect((await shopee()).sandbox).toBe(false);
    const { status } = await connect("shopee", {
      partnerId: "2001234",
      partnerKey: "shpk-secret",
      environment: "sandbox",
    });
    expect(status).toBe(200);
    expect((await shopee()).sandbox).toBe(true);
    // Only the address is still the server's business.
    expect((await shopee()).missing).toEqual(["API_PUBLIC_URL"]);
  });

  test("Shopee refusing the pair is a mistake in the key", async () => {
    stubFetch(() => ({ error: "error_sign", message: "Wrong sign." }));
    const { status, body } = await connect("shopee", {
      partnerId: "2001234",
      partnerKey: "wrong",
      environment: "live",
    });
    expect([status, body.errors[0]?.field]).toEqual([422, "partnerKey"]);
  });
});

test("the keys are the owner's: nobody else sees or changes them", async () => {
  for (const [method, path, body] of [
    ["GET", connections.root, undefined],
    ["PUT", connections.byId("store"), { values: {} }],
    ["DELETE", connections.byId("store"), undefined],
    ["POST", crm.marketplaceAuthorizeUrl, { platform: "SHOPEE" }],
    ["POST", crm.marketplaceConnect, { platform: "SHOPEE", query: {} }],
    ["DELETE", crm.marketplaceShop("some-shop"), undefined],
  ] as const) {
    expect((await admin(method, path, body)).status).toBe(403);
    expect((await as()(method, path, body)).status).toBe(401);
  }
});

test("keys that no longer open count as not connected", async () => {
  await prisma.connection.create({
    data: { id: "email", encryptedKeys: "v1:AAAA:AAAA:AAAA" },
  });
  await Connections.load();
  expect(await seen("email")).toMatchObject({
    on: false,
    problem: "The stored keys can no longer be read. Paste them again.",
  });
});

test("Meta's visit to the webhook is noted", async () => {
  meta({});
  await connect("whatsapp", WHATSAPP);
  const { content } = await owner<TConnections>("GET", connections.root);
  const query = new URLSearchParams({
    "hub.mode": "subscribe",
    "hub.challenge": "42",
    "hub.verify_token": content.metaWebhook.verifyToken as string,
  });
  const visit = await app.request(`${crm.metaWebhook}?${query}`);
  expect(await visit.text()).toBe("42");
  expect((await seen("whatsapp")).heard).toBe(true);
});

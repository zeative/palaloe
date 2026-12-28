import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { createHash, randomBytes } from "node:crypto";
import {
  apiUrl,
  type TActivityPage,
  type TApiKeyRequest,
  type TMcpApps,
  type TMcpAsked,
  type TMcpWayBack,
  type TNewApiKey,
} from "@palaloe/contracts";
import { typingTime } from "$modules/crm/reply";
import * as Clients from "$modules/mcp/clients";
import { prisma } from "$pkg/prisma";
import { stubFetch } from "../stub-fetch";
import {
  addPerson,
  app,
  type as,
  receiveWhatsapp,
  signIn,
  useDatabase,
} from "./harness";

/** AI apps that work in Palaloe: let in by someone, and as that someone. */

useDatabase();
typingTime.scale = 0;

const { mcp, crm, developers } = apiUrl;
const HERE = "https://inbox.test";
const BACK = "https://claude.ai/api/mcp/auth_callback";
const SARI = "6281234567890";
const MODERN = "2026-07-28";
type TCaller = ReturnType<typeof as>;
let owner: TCaller;

const outside = spyOn(Clients.outside, "isOutside");
beforeEach(async () => {
  Clients.forget();
  outside.mockResolvedValue(true);
  await addPerson("OWNER", "maya@shop.test");
  owner = (await signIn("maya@shop.test")).call;
});
afterEach(() => outside.mockReset());

const json = async (path: string, init?: RequestInit) => {
  const response = await app.request(path, init);
  return {
    status: response.status,
    headers: response.headers,
    body: (await response.json().catch(() => null)) as Record<string, never>,
  };
};
const post = (path: string, body: object) =>
  json(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
const form = (path: string, fields: Record<string, string>) =>
  json(path, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(fields).toString(),
  });

// --- An app, as it does it --------------------------------------------------------------

const registered = async (redirects = [BACK], name = "Claude") =>
  (await post(mcp.register, { client_name: name, redirect_uris: redirects }))
    .body as unknown as { client_id: string };

const verifier = randomBytes(32).toString("base64url");
const askOf = (client_id: string, more: object = {}) => ({
  client_id,
  redirect_uri: BACK,
  response_type: "code",
  code_challenge: createHash("sha256").update(verifier).digest("base64url"),
  code_challenge_method: "S256",
  state: "abc",
  resource: `${HERE}/mcp`,
  ...more,
});
const allow = async (
  ask: object,
  level: "view" | "edit" | null = "edit",
  who = owner
) => {
  const { status, content } = await who<TMcpWayBack>("POST", mcp.answer, {
    ask,
    level,
  });
  return status === 200 ? new URL(content.redirect).searchParams : null;
};
type TTokens = { access_token: string; refresh_token: string };
const trade = async (code: string, client_id: string, more: object = {}) =>
  form(mcp.token, {
    grant_type: "authorization_code",
    code,
    client_id,
    redirect_uri: BACK,
    code_verifier: verifier,
    resource: `${HERE}/mcp`,
    ...more,
  });
const letIn = async (level: "view" | "edit" = "edit", who = owner) => {
  const { client_id } = await registered();
  const back = await allow(askOf(client_id), level, who);
  const { body } = await trade(back?.get("code") ?? "", client_id);
  return { client_id, ...(body as unknown as TTokens) };
};
const renew = (refresh_token: string, client_id: string) =>
  form(mcp.token, { grant_type: "refresh_token", refresh_token, client_id });

type TReply = {
  result?: Record<string, never> & {
    tools?: { name: string; inputSchema: Record<string, unknown> }[];
    content?: { text: string }[];
    isError?: boolean;
  };
  error?: { code: number; message: string; data?: unknown };
};
/** Says something the new way. */
const say = async (
  token: string,
  method: string,
  params: Record<string, unknown> = {},
  headers: Record<string, string> = {}
) => {
  const { status, body } = await json(mcp.root, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      "MCP-Protocol-Version": MODERN,
      "Mcp-Method": method,
      ...(params.name ? { "Mcp-Name": String(params.name) } : {}),
      ...headers,
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method,
      params: {
        ...params,
        _meta: {
          "io.modelcontextprotocol/protocolVersion": MODERN,
          "io.modelcontextprotocol/clientCapabilities": {},
        },
      },
    }),
  });
  return { status, ...(body as unknown as TReply) };
};
const use = async <T = Record<string, never>>(
  token: string,
  name: string,
  given: object = {}
) => {
  const { result } = await say(token, "tools/call", { name, arguments: given });
  const text = result?.content?.[0]?.text ?? "";
  return result?.isError
    ? { trouble: text, data: null as T }
    : { trouble: null, data: JSON.parse(text) as T };
};
const toolsOf = async (token: string) =>
  (await say(token, "tools/list")).result?.tools?.map(({ name }) => name) ?? [];

describe("finding the way in", () => {
  test("nobody comes in without a token, and is told where to get one", async () => {
    const { status, headers } = await post(mcp.root, {
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
    });
    expect(status).toBe(401);
    expect(headers.get("www-authenticate")).toBe(
      `Bearer resource_metadata="${HERE}/.well-known/oauth-protected-resource/mcp"`
    );
    const { body: resource } = await json(mcp.resourceInfo);
    expect(resource).toMatchObject({
      resource: `${HERE}/mcp`,
      authorization_servers: [HERE],
    });
    const { body: server } = await json(mcp.serverInfo);
    expect(server).toMatchObject({
      issuer: HERE,
      authorization_endpoint: `${HERE}/connect`,
      token_endpoint: `${HERE}/mcp/token`,
      registration_endpoint: `${HERE}/mcp/register`,
      code_challenge_methods_supported: ["S256"],
      token_endpoint_auth_methods_supported: ["none"],
      client_id_metadata_document_supported: true,
      authorization_response_iss_parameter_supported: true,
    });
  });

  test("a session of ours, or something made up, is no token for it", async () => {
    const { token } = await signIn("maya@shop.test");
    for (const wrong of [token, "plo_nothing", "plr_nothing"]) {
      expect((await say(wrong, "tools/list")).status).toBe(401);
    }
  });
});

describe("letting an app in", () => {
  test("it asks, someone says yes, and it is in as them", async () => {
    const { client_id } = await registered();
    const ask = askOf(client_id);
    const { content } = await owner<TMcpAsked>("POST", mcp.ask, ask);
    expect(content).toMatchObject({
      name: "Claude",
      host: "claude.ai",
      isLocal: false,
      access: { inbox: "edit", dashboard: "view" },
    });
    const back = await allow(ask);
    expect(back?.get("state")).toBe("abc");
    expect(back?.get("iss")).toBe(HERE);
    const code = back?.get("code") as string;
    const { status, headers, body } = await trade(code, client_id);
    expect(status).toBe(200);
    expect(headers.get("cache-control")).toBe("no-store");
    expect(body).toMatchObject({ token_type: "Bearer", expires_in: 3600 });
    // For one time only.
    expect((await trade(code, client_id)).body).toMatchObject({
      error: "invalid_grant",
    });
    const { data } = await use<{ you: object }>(
      (body as unknown as TTokens).access_token,
      "get_options"
    );
    expect(data.you).toMatchObject({ email: "maya@shop.test" });
    const log = await owner<TActivityPage>(
      "GET",
      `${apiUrl.activity.root}?group=app`
    );
    expect(log.content.entries[0]).toMatchObject({
      kind: "mcp_app_added",
      about: "Claude",
      note: "claude.ai",
    });
  });

  test("no is an answer too", async () => {
    const { client_id } = await registered();
    const back = await allow(askOf(client_id), null);
    expect(back?.get("error")).toBe("access_denied");
    expect(back?.get("iss")).toBe(HERE);
    expect(back?.has("code")).toBe(false);
    expect(await prisma.mcpApp.count()).toBe(0);
  });

  test("whoever it is not from gets nothing", async () => {
    const { client_id } = await registered();
    const code = async () =>
      (await allow(askOf(client_id)))?.get("code") as string;
    const wrong = [
      { code_verifier: "guess" },
      { client_id: (await registered([BACK], "Other")).client_id },
      { redirect_uri: "https://claude.ai/elsewhere" },
    ];
    for (const more of wrong) {
      const { status, body } = await trade(await code(), client_id, more);
      expect(status).toBe(400);
      expect(body).toMatchObject({ error: "invalid_grant" });
    }
    const { body } = await trade(await code(), client_id, {
      resource: "https://other.test/mcp",
    });
    expect(body).toMatchObject({ error: "invalid_target" });
    expect(await prisma.mcpApp.count()).toBe(0);
  });

  test("an address nobody named is never gone to", async () => {
    const { client_id } = await registered();
    const refused = async (more: object) =>
      (await owner("POST", mcp.ask, askOf(client_id, more))).status;
    expect(await refused({ redirect_uri: "https://evil.test/x" })).toBe(422);
    expect(await refused({ client_id: "app_made.up" })).toBe(422);
    expect(await refused({ client_id: `${client_id}x` })).toBe(422);
    for (const address of [
      "http://evil.test/cb",
      "javascript:alert(1)",
      "https://me:pw@evil.test/",
      "data:text/html,x",
    ]) {
      const { status } = await post(mcp.register, {
        redirect_uris: [address],
      });
      expect(status).toBe(400);
    }
  });

  test("what cannot be is said to the app", async () => {
    const { client_id } = await registered();
    const errorOf = async (more: object) => {
      const { content } = await owner<TMcpWayBack & { host: string }>(
        "POST",
        mcp.ask,
        askOf(client_id, more)
      );
      expect(content.host).toBe("claude.ai");
      return new URL(content.redirect).searchParams.get("error");
    };
    expect(await errorOf({ response_type: "token" })).toBe(
      "unsupported_response_type"
    );
    expect(await errorOf({ code_challenge_method: "plain" })).toBe(
      "invalid_request"
    );
    expect(await errorOf({ resource: "https://other.test/mcp" })).toBe(
      "invalid_target"
    );
  });

  test("a program on their computer comes back on any port", async () => {
    const { client_id } = await registered(
      ["http://localhost/callback", "cursor://anysphere/callback"],
      "Claude Code"
    );
    const at = async (redirect_uri: string) =>
      owner<TMcpAsked>("POST", mcp.ask, askOf(client_id, { redirect_uri }));
    expect((await at("http://localhost:3118/callback")).content).toMatchObject({
      host: "localhost",
      isLocal: true,
    });
    expect((await at("cursor://anysphere/callback")).content).toMatchObject({
      host: "cursor",
      isLocal: true,
    });
    expect((await at("http://localhost:3118/other")).status).toBe(422);
    expect((await at("http://127.0.0.1:3118/callback")).status).toBe(422);
  });

  test("one that says who it is at its own address", async () => {
    const id = "https://claude.ai/oauth/client.json";
    const document = {
      client_id: id,
      client_name: "Claude",
      redirect_uris: [BACK, "http://not-allowed.test/"],
    };
    const calls = stubFetch(() => document);
    const ask = (client_id: string) =>
      owner<TMcpAsked>("POST", mcp.ask, askOf(client_id));
    expect((await ask(id)).content).toMatchObject({ name: "Claude" });
    const back = await allow(askOf(id));
    expect((await trade(back?.get("code") as string, id)).status).toBe(200);
    // Known for a while, so it is asked once.
    expect(calls).toHaveLength(1);
    // Someone else's paper.
    expect((await ask("https://evil.test/client.json")).status).toBe(422);
    // An address of this network is not looked at.
    calls.length = 0;
    outside.mockResolvedValue(false);
    expect((await ask("https://10.0.0.1/client.json")).status).toBe(422);
    expect(calls).toHaveLength(0);
  });
});

describe("staying in", () => {
  test("a token is traded for the next, and one that was copied ends it", async () => {
    const { client_id, access_token, refresh_token } = await letIn();
    const next = (await renew(refresh_token, client_id))
      .body as unknown as TTokens;
    expect(next.refresh_token).not.toBe(refresh_token);
    // The answer may have been lost on the way.
    const again = await renew(refresh_token, client_id);
    expect(again.status).toBe(200);
    for (const token of [access_token, next.access_token]) {
      expect((await say(token, "ping")).status).toBe(200);
    }
    await prisma.mcpToken.updateMany({
      where: { usedAt: { not: null } },
      data: { usedAt: new Date(Date.now() - 5 * 60_000) },
    });
    expect((await renew(refresh_token, client_id)).body).toMatchObject({
      error: "invalid_grant",
    });
    expect((await say(next.access_token, "ping")).status).toBe(401);
    expect(await prisma.mcpApp.count()).toBe(0);
  });

  test("a token ends, and what is left of an app with it", async () => {
    const { client_id, access_token, refresh_token } = await letIn();
    await prisma.mcpToken.updateMany({ data: { endsAt: new Date() } });
    expect((await say(access_token, "ping")).status).toBe(401);
    expect((await renew(refresh_token, client_id)).status).toBe(400);
    await letIn();
    expect(await prisma.mcpApp.count()).toBe(1);
  });

  test("whoever let it in sees it and shuts it out, and so does the owner", async () => {
    await addPerson("AGENT", "budi@shop.test");
    const budi = (await signIn("budi@shop.test")).call;
    const mine = await letIn("view");
    const his = await letIn("edit", budi);
    await say(his.access_token, "ping");
    const listOf = async (who: TCaller) =>
      (await who<TMcpApps>("GET", mcp.apps)).content;
    const all = await listOf(owner);
    expect(all).toMatchObject({ address: HERE, isReachable: true });
    expect(all.apps).toHaveLength(2);
    const [own, ...none] = (await listOf(budi)).apps;
    expect(none).toEqual([]);
    expect(own).toMatchObject({ name: "Claude", host: "claude.ai" });
    const other = all.apps.find(({ id }) => id !== own?.id);
    expect((await budi("DELETE", mcp.appById(other!.id))).status).toBe(404);
    expect((await owner("DELETE", mcp.appById(own!.id))).status).toBe(200);
    expect((await say(his.access_token, "ping")).status).toBe(401);
    // Or it leaves by itself.
    await form(mcp.revoke, { token: mine.refresh_token });
    expect((await listOf(owner)).apps).toEqual([]);
  });
});

describe("what an app may do", () => {
  test("no more than it was allowed, and no more than their role", async () => {
    const looks = await toolsOf((await letIn("view")).access_token);
    expect(looks).toContain("read_chat");
    expect(looks).toContain("get_overview");
    expect(looks).not.toContain("send_message");

    const budi = await addPerson("AGENT", "budi@shop.test");
    const { access_token } = await letIn(
      "edit",
      (await signIn("budi@shop.test")).call
    );
    const tools = await toolsOf(access_token);
    expect(tools).toContain("send_message");
    expect(tools).toContain("search_knowledge");
    // An agent does not teach the AI, and has no dashboard.
    expect(tools).not.toContain("save_knowledge");
    expect(tools).not.toContain("get_overview");
    expect(
      (await use(access_token, "save_knowledge", { text: "x" })).trouble
    ).toContain("not open to you");

    // Their role changes, and that counts at once.
    await prisma.user.update({
      where: { id: budi.id },
      data: { role: "MARKETING" },
    });
    expect(await toolsOf(access_token)).not.toContain("send_message");
    await prisma.user.delete({ where: { id: budi.id } });
    expect((await say(access_token, "ping")).status).toBe(401);
  });

  test("a key somebody made opens what it says on it", async () => {
    const request: TApiKeyRequest = {
      name: "Report",
      access: { contacts: "edit", inbox: "view" },
    };
    const { content } = await owner<TNewApiKey>(
      "POST",
      developers.keys,
      request
    );
    expect(await toolsOf(content.key)).toEqual([
      "get_options",
      "list_chats",
      "read_chat",
      "find_contacts",
      "get_contact",
      "save_contact",
      "add_note",
    ]);
    await use(content.key, "save_contact", { name: "Sari", phone: SARI });
    const event = await prisma.crmEvent.findFirst();
    if (event) expect(event.by).toBe("api");
  });
});

describe("working in here", () => {
  test("who is waiting, what they wrote, and an answer as the one who sends it", async () => {
    const calls = stubFetch(() => ({
      messages: [{ id: `wamid.${Math.random()}` }],
      success: true,
    }));
    await receiveWhatsapp({
      from: SARI,
      text: "Halo, masih ada?",
      name: "Sari",
    });
    const { access_token } = await letIn();
    type TChats = { entries: { id: string }[]; total: number };
    const waiting = () =>
      use<TChats>(access_token, "list_chats", { isWaiting: true });
    const { data } = await waiting();
    expect(data).toMatchObject({
      total: 1,
      entries: [
        {
          channel: "whatsapp",
          contact: { name: "Sari" },
          lastMessage: { from: "customer", text: "Halo, masih ada?" },
        },
      ],
    });
    const chatId = data.entries[0]!.id;
    const byName = await use<TChats>(access_token, "list_chats", {
      who: "sar",
      channel: "whatsapp",
    });
    expect(byName.data.total).toBe(1);

    const { data: sent } = await use(access_token, "send_message", {
      to: { phone: SARI },
      text: "Masih, Kak.",
    });
    expect(sent).toMatchObject({ chatId, from: "team", text: "Masih, Kak." });
    expect(calls.some(({ url }) => url.pathname.endsWith("/messages"))).toBe(
      true
    );
    const maya = await prisma.user.findFirstOrThrow();
    expect(
      await prisma.crmMessage.findFirstOrThrow({ where: { sender: "AGENT" } })
    ).toMatchObject({ senderUserId: maya.id });
    expect((await waiting()).data.total).toBe(0);

    const { data: read } = await use(access_token, "read_chat", { chatId });
    expect(read).toMatchObject({
      chat: { contact: { name: "Sari" }, status: "team" },
      messages: [{ text: "Halo, masih ada?" }, { text: "Masih, Kak." }],
      earlier: null,
    });
    const { data: ended } = await use(access_token, "change_chat", {
      chatId,
      status: "ended",
    });
    expect(ended).toMatchObject({ status: "ended" });
  });

  test("a contact, a deal and a task, by the names the shop uses", async () => {
    await prisma.crmDealStage.createMany({
      data: [
        { id: "first", name: "New", colour: "blue", position: 0 },
        { id: "offer", name: "Offer sent", colour: "violet", position: 1 },
      ],
    });
    const { access_token } = await letIn();
    const save = <T = { id: string }>(name: string, given: object) =>
      use<T>(access_token, name, given);
    const { data: sari } = await save("save_contact", {
      name: "Sari",
      phone: "0812-3456-7890",
      addTags: ["vip"],
    });
    expect(sari).toMatchObject({ phone: SARI, tags: ["vip"] });
    const same = await save("save_contact", {
      id: sari.id,
      email: "sari@acme.test",
    });
    expect(same.data).toMatchObject({ id: sari.id, tags: ["vip"] });
    expect((await save("save_contact", { name: "Nobody" })).trouble).toContain(
      "Say who it is"
    );
    expect(
      (await save("save_contact", { id: sari.id, stage: "Nope" })).trouble
    ).toContain('There is no stage "Nope"');

    const { data: deal } = await save("save_deal", {
      name: "20 shirts",
      amount: 2_000_000,
      stage: "offer sent",
      contact: { id: sari.id },
    });
    expect(deal).toMatchObject({ stage: "Offer sent" });
    const won = await save("save_deal", { id: deal.id, status: "won" });
    expect(won.data).toMatchObject({ status: "won", amount: 2_000_000 });
    expect((await save("save_deal", { amount: 5 })).trouble).toContain("name");
    const deals = (given: object) =>
      use<{ total: number }>(access_token, "list_deals", given);
    expect((await deals({})).data.total).toBe(0);
    expect((await deals({ status: "any", search: "sari" })).data).toMatchObject(
      { total: 1, entries: [{ contact: { id: sari.id, name: "Sari" } }] }
    );

    const { data: task } = await save("save_task", {
      title: "Call back",
      dueAt: "2099-01-05T10:00:00+07:00",
      contact: { id: sari.id },
      assignedTo: "maya@shop.test",
    });
    await save("add_note", { contactId: sari.id, text: "Likes linen" });
    const { data: all } = await use(access_token, "get_contact", {
      id: sari.id,
    });
    expect(all).toMatchObject({
      contact: { name: "Sari" },
      deals: [{ name: "20 shirts" }],
      openTasks: [{ title: "Call back", dueAt: "2099-01-05T03:00:00.000Z" }],
      notes: [{ text: "Likes linen" }],
    });
    const mine = await use(access_token, "list_tasks", {
      isMine: true,
      dueBefore: "2099-01-06T00:00:00+07:00",
    });
    expect(mine.data).toMatchObject({ total: 1 });
    await save("save_task", { id: task.id, isDone: true });
    expect((await use(access_token, "list_tasks")).data).toMatchObject({
      total: 0,
    });
    const people = await use(access_token, "find_contacts", { search: "vip" });
    expect(people.data).toMatchObject({ total: 1, entries: [{ id: sari.id }] });
  });

  test("the numbers, and what the shop's own AI knows", async () => {
    stubFetch(() => ({
      data: [{ index: 0, embedding: new Array(512).fill(0.1) }],
    }));
    const { access_token } = await letIn();
    const { data } = await use(access_token, "get_overview", { range: "30" });
    expect(data).toMatchObject({ range: "30", incomingMessages: 0 });
    expect(data).not.toHaveProperty("trend");

    type TEntry = { id: string; question: string; text: string; isOn: boolean };
    const { data: made } = await use<TEntry>(access_token, "save_knowledge", {
      question: "Bisa COD?",
      text: "Bisa, untuk Jabodetabek.",
    });
    expect(made).toMatchObject({ kind: "faq", isOn: true });
    const { data: changed } = await use<TEntry>(
      access_token,
      "save_knowledge",
      { id: made.id, text: "Bisa, ke seluruh Indonesia.", isOn: false }
    );
    expect(changed).toMatchObject({
      question: "Bisa COD?",
      text: "Bisa, ke seluruh Indonesia.",
      isOn: false,
    });
    const found = await use(access_token, "search_knowledge", {
      search: "cod",
    });
    expect(found.data).toMatchObject({ total: 1, entries: [{ id: made.id }] });
    const nothing = await use(access_token, "search_knowledge", {
      search: "zzz",
    });
    expect(nothing).toMatchObject({ trouble: null });
    expect(
      (await use(access_token, "save_knowledge", { text: "x" })).trouble
    ).toBeTruthy();
    expect((await owner("GET", crm.knowledge)).status).toBe(200);
  });

  test("what does not fit is said so that it can be put right", async () => {
    const { access_token } = await letIn();
    const { trouble } = await use(access_token, "list_chats", {
      limit: 5000,
      colour: "red",
    });
    expect(trouble).toContain("limit: ");
    expect(trouble).toContain("colour: This field is not accepted");
    expect(
      (await use(access_token, "send_message", { text: "Hi" })).trouble
    ).toContain("Give a chatId or to");
  });
});

describe("how it is spoken to", () => {
  test("the new way, to the letter", async () => {
    const { access_token } = await letIn();
    const { result } = await say(access_token, "server/discover");
    expect(result).toMatchObject({
      resultType: "complete",
      supportedVersions: [MODERN, "2025-11-25", "2025-06-18", "2025-03-26"],
      capabilities: { tools: {} },
      _meta: {
        "io.modelcontextprotocol/serverInfo": { name: "palaloe" },
      },
    });
    const wrong = async (headers: Record<string, string>, name = "ping") => {
      const { status, error } = await say(
        access_token,
        name === "ping" ? "ping" : "tools/call",
        name === "ping" ? {} : { name },
        headers
      );
      return [status, error?.code];
    };
    expect(await wrong({ "Mcp-Method": "tools/list" })).toEqual([400, -32_020]);
    expect(await wrong({ "Mcp-Name": "other" }, "get_options")).toEqual([
      400, -32_020,
    ]);
    expect(await wrong({ "MCP-Protocol-Version": "2025-11-25" })).toEqual([
      400, -32_020,
    ]);
    const nothing = await say(access_token, "resources/list");
    expect([nothing.status, nothing.error?.code]).toEqual([404, -32_601]);
    const unknown = await say(access_token, "tools/call", { name: "drop" });
    expect(unknown.error?.code).toBe(-32_602);
  });

  test("the way from before, with a handshake and no session", async () => {
    const { access_token } = await letIn();
    const old = (body: object, headers: Record<string, string> = {}) =>
      json(mcp.root, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${access_token}`,
          "Content-Type": "application/json",
          ...headers,
        },
        body: JSON.stringify({ jsonrpc: "2.0", ...body }),
      });
    const { body, headers } = await old({
      id: "a",
      method: "initialize",
      params: { protocolVersion: "2025-06-18", capabilities: {} },
    });
    expect(body).toMatchObject({
      id: "a",
      result: {
        protocolVersion: "2025-06-18",
        capabilities: { tools: {} },
        serverInfo: { name: "palaloe" },
      },
    });
    expect(headers.has("mcp-session-id")).toBe(false);
    expect((await old({ method: "notifications/initialized" })).status) //
      .toBe(202);
    const version = { "MCP-Protocol-Version": "2025-06-18" };
    const listed = await old({ id: 2, method: "tools/list" }, version);
    expect(
      (listed.body as unknown as TReply).result?.tools?.length
    ).toBeGreaterThan(10);
    const strange = await old(
      { id: 3, method: "tools/list" },
      { "MCP-Protocol-Version": "1999-01-01" }
    );
    expect(strange.status).toBe(400);
    expect(strange.body).toMatchObject({ error: { code: -32_022 } });
  });

  test("not from a page elsewhere, and nothing but a POST", async () => {
    const { access_token } = await letIn();
    expect(
      (await say(access_token, "ping", {}, { Origin: "https://evil.test" }))
        .status
    ).toBe(403);
    expect((await say(access_token, "ping", {}, { Origin: HERE })).status) //
      .toBe(200);
    expect((await app.request(mcp.root)).status).toBe(405);
  });

  test("every tool can be read by any model", async () => {
    const { access_token } = await letIn();
    const { result } = await say(access_token, "tools/list");
    for (const { name, inputSchema } of result?.tools ?? []) {
      expect(name).toMatch(/^[a-z_]{3,40}$/);
      expect(inputSchema.type).toBe("object");
      for (const no of ["oneOf", "anyOf", "allOf", "$ref", "$schema"]) {
        expect(inputSchema).not.toHaveProperty(no);
      }
    }
  });
});

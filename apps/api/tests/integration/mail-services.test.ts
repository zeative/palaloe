import { afterEach, beforeEach, expect, test } from "bun:test";
import {
  apiUrl,
  type TConnectResult,
  type TCrmConversation,
  type TPage,
} from "@palaloe/contracts";
import { accountOf } from "$pkg/connections";
import * as Mailbox from "$pkg/mailbox";
import { stubFetch, type TCall } from "../stub-fetch";
import { addPerson, type as, signIn, useDatabase } from "./harness";

/** An address at Resend or Mailtrap: a key, and no password. */

useDatabase();

const SHOP = "halo@kopisenja.com";
let owner: ReturnType<typeof as>;
beforeEach(async () => {
  await addPerson("OWNER", "maya@shop.test");
  owner = (await signIn("maya@shop.test")).call;
});
afterEach(() => Mailbox.stopWatching());

const connect = (values: Record<string, string>) =>
  owner<TConnectResult>("PUT", apiUrl.connections.byId("mailbox"), {
    values: { address: SHOP, key: "re_key", ...values },
  });
const mail = (id: string, to = SHOP) =>
  `From: Sari <sari@pelanggan.com>\r\nTo: ${to}\r\nSubject: Biji kopi\r\nMessage-ID: <${id}@pelanggan.com>\r\n\r\nMasih ada?`;
const chats = async () =>
  (
    await owner<TPage<TCrmConversation>>(
      "GET",
      `${apiUrl.crm.conversations}?platform=EMAIL`
    )
  ).content.entries;
const soon = () => Bun.sleep(400);

const resend = (
  domain: object | null,
  waiting: { id: string; to: string[] }[] = []
) =>
  stubFetch(({ url, method }: TCall) => {
    const { pathname } = url;
    if (url.host === "raw.test") {
      const id = pathname.slice(1);
      const { to } = waiting.find((one) => one.id === id) ?? { to: [SHOP] };
      return new Response(mail(id, to[0]));
    }
    if (pathname === "/domains") return { data: domain ? [domain] : [] };
    if (method === "PATCH") return { id: "d1" };
    if (pathname === "/emails/receiving") {
      const created_at = new Date().toISOString();
      return { data: waiting.map((one) => ({ ...one, created_at })) };
    }
    const id = pathname.split("/").at(-1);
    return { id, raw: { download_url: `https://raw.test/${id}` } };
  });
const VERIFIED = {
  id: "d1",
  name: "kopisenja.com",
  status: "verified",
  capabilities: { sending: "enabled", receiving: "disabled" },
};

test("Resend: a key and an address, and mail comes in", async () => {
  const asked = resend(VERIFIED, [
    { id: "m1", to: [SHOP] },
    { id: "m2", to: ["lain@kopisenja.com"] },
    { id: "m3", to: ["apa-saja@abc.resend.app"] },
  ]);
  const { status, content } = await connect({ via: "resend" });
  expect(status).toBe(200);
  expect(content.id).toBe(`mailbox:${SHOP}`);
  // Switched on there, so nobody has to look for it.
  expect(asked.find(({ method }) => method === "PATCH")?.body).toEqual({
    capabilities: { receiving: "enabled" },
  });
  await soon();
  const [chat, ...others] = await chats();
  expect(others).toEqual([]);
  expect(chat).toMatchObject({
    contact: { name: "Sari", email: "sari@pelanggan.com" },
  });
  const { content: thread } = await owner<TCrmConversation>(
    "GET",
    apiUrl.crm.conversationById(chat?.id as string)
  );
  // Its own, and what was forwarded to it; not the other address's.
  expect(thread.messages.map(({ content: said }) => said)).toEqual([
    "Masih ada?",
    "Masih ada?",
  ]);
});

test("Resend: what is missing is told at its field", async () => {
  resend(null);
  const none = await connect({ via: "resend" });
  expect(none.status).toBe(422);
  expect(none.body.errors[0]?.field).toBe("address");

  stubFetch(() =>
    Response.json({ name: "restricted_api_key" }, { status: 401 })
  );
  const wrong = await connect({ via: "resend" });
  expect(wrong.body.errors[0]).toEqual({
    field: "key",
    message: "This key can only send. Make one with full access.",
  });

  const noKey = await connect({ via: "resend", key: "" });
  expect(noKey.body.errors[0]?.field).toBe("key");
  const noPassword = await connect({ key: "" });
  expect(noPassword.status).toBe(422);
});

test("Mailtrap: an inbox is made, with an address to forward to", async () => {
  const asked = stubFetch(({ url, method }) => {
    const { pathname } = url;
    if (url.host === "raw.test") return new Response(mail("m1"));
    if (pathname === "/api/domains") {
      return {
        data: [
          {
            id: 7,
            domain_name: "kopisenja.com",
            dns_verified: true,
            inbound_enabled: false,
          },
        ],
      };
    }
    if (pathname === "/api/inbound/folders") {
      return method === "POST" ? { id: 3, name: "Palaloe" } : [];
    }
    if (pathname === "/api/inbound/folders/3/inboxes") {
      return { id: 15, name: SHOP, address: "halo-62fe@inbound-mailtrap.io" };
    }
    if (pathname === "/api/inbound/inboxes/15/messages") {
      const received_at = new Date().toISOString();
      return {
        data: [
          { id: "m1", to: ["halo-62fe@inbound-mailtrap.io"], received_at },
        ],
        last_id: null,
      };
    }
    return { id: "m1", raw_message_url: "https://raw.test/m1" };
  });
  expect((await connect({ via: "mailtrap" })).status).toBe(200);
  expect(accountOf("mailbox", SHOP)).toMatchObject({
    via: "mailtrap",
    inbox: "15",
    forwardTo: "halo-62fe@inbound-mailtrap.io",
  });
  expect(
    asked.find(({ url }) => url.pathname.endsWith("/3/inboxes"))?.body
  ).toEqual({ name: SHOP });
  await soon();
  expect(await chats()).toHaveLength(1);
});

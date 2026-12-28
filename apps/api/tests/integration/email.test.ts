import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import {
  apiUrl,
  type TCrmChannel,
  type TCrmContact,
  type TCrmConversation,
  type TCrmMessage,
  type TPage,
} from "@palaloe/contracts";
import * as Connections from "$modules/connections/service";
import * as AiReply from "$modules/crm/ai-reply";
import * as Email from "$modules/crm/email.service";
import * as Mailbox from "$pkg/mailbox";
import { prisma } from "$pkg/prisma";
import { addPerson, type as, signIn, useDatabase } from "./harness";

/** Mail as it lies in the mailbox; the protocols themselves are left out. */

useDatabase();

const SHOP = "toko@kopisenja.com";
let owner: ReturnType<typeof as>;
let sent: Mailbox.TOutgoingMail[] = [];
const reading = spyOn(Mailbox, "watch").mockImplementation(() => undefined);
const sending = spyOn(Mailbox, "send");
const answering = spyOn(AiReply, "schedule");

beforeEach(async () => {
  sent = [];
  sending.mockImplementation(async (_, mail) => {
    sent.push(mail);
  });
  answering.mockReset();
  await Connections.keep(`mailbox:${SHOP}`, {
    keys: {
      address: SHOP,
      password: "x",
      name: "Kopi Senja",
      imap: "imap.test:993",
      smtp: "smtp.test:465",
    },
    name: SHOP,
  });
  await Connections.apply();
  await addPerson("OWNER", "maya@shop.test");
  owner = (await signIn("maya@shop.test")).call;
});
afterEach(() => expect(reading).toHaveBeenCalled());

const arrives = (
  headers: Record<string, string>,
  text: string,
  { isOurs = false, isSeen = false } = {}
) =>
  Email.receive(SHOP, {
    raw: new TextEncoder().encode(
      `${Object.entries({
        From: "Sari <sari@pelanggan.com>",
        To: SHOP,
        ...headers,
      })
        .map(([name, value]) => `${name}: ${value}`)
        .join("\r\n")}\r\n\r\n${text}`
    ),
    receivedAt: new Date(),
    isSeen,
    isOurs,
  });
const chats = async () =>
  (
    await owner<TPage<TCrmConversation>>(
      "GET",
      `${apiUrl.crm.conversations}?platform=EMAIL`
    )
  ).content.entries;
const thread = async (id: string) =>
  (await owner<TCrmConversation>("GET", apiUrl.crm.conversationById(id)))
    .content;
const answer = (id: string, body: object) =>
  owner<TCrmMessage>("POST", apiUrl.crm.conversationMessages(id), body);

test("an answer goes on in the thread it belongs to", async () => {
  await arrives(
    {
      Subject: "Tanya kopi",
      "Message-ID": "<1@p>",
      Cc: "bos@pelanggan.com",
      "Authentication-Results": "mx.test; dmarc=pass header.from=pelanggan.com",
    },
    "Masih ada?"
  );
  const [chat] = await chats();
  if (!chat) throw new Error("No chat");
  expect(chat).toMatchObject({
    unreadCount: 1,
    contact: { name: "Sari", email: "sari@pelanggan.com", category: "EMAIL" },
  });
  const { content } = await answer(chat.id, { content: "Masih, Kak" });
  expect(content.email).toMatchObject({
    subject: "Re: Tanya kopi",
    cc: ["bos@pelanggan.com"],
  });
  expect(sent[0]).toMatchObject({
    to: "sari@pelanggan.com",
    references: ["<1@p>"],
    isAutomatic: false,
  });
  // The same one, found again in the folder of sent mail.
  await arrives(
    {
      From: SHOP,
      To: "sari@pelanggan.com",
      "Message-ID": sent[0]?.messageId as string,
    },
    "Masih, Kak",
    { isOurs: true }
  );
  expect((await thread(chat.id)).messages).toHaveLength(2);

  await answer(chat.id, { content: "Halo", subject: "Jadwal", cc: [] });
  expect(sent[1]).toMatchObject({ subject: "Jadwal", references: [], cc: [] });
});

test("answered elsewhere, it is answered here too", async () => {
  await arrives({ Subject: "Halo", "Message-ID": "<1@p>" }, "Halo");
  await arrives(
    { From: SHOP, To: "sari@pelanggan.com", "Message-ID": "<2@k>" },
    "Dari Gmail",
    { isOurs: true }
  );
  const [chat] = await chats();
  expect(chat?.unreadCount).toBe(0);
  expect(chat?.messages[0]).toMatchObject({
    sender: "AGENT",
    content: "Dari Gmail",
  });
});

test("a website's form is answered to whoever filled it in", async () => {
  await arrives(
    {
      From: "Kopi Senja <no-reply@kopisenja.com>",
      "Reply-To": "budi@lain.com",
      "Message-ID": "<1@k>",
    },
    "Nama: Budi"
  );
  expect((await chats())[0]?.contact?.email).toBe("budi@lain.com");
});

test("mail nobody wrote stays out, and the AI out of it", async () => {
  await prisma.crmChannel.updateMany({ data: { chatbotEnabled: true } });
  const news = (id: string) =>
    arrives(
      { From: "promo@lain.com", "List-Unsubscribe": "<x>", "Message-ID": id },
      "Diskon"
    );
  await news("<1@l>");
  expect(await chats()).toHaveLength(0);
  const { content } = await owner<TPage<TCrmChannel>>(
    "GET",
    apiUrl.crm.channels
  );
  const channel = content.entries.find(({ type }) => type === "EMAIL");
  const takes = apiUrl.crm.channelTakes(channel?.id as string);
  expect((await owner("PUT", takes, { groups: false })).status).toBe(422);
  expect((await owner("PUT", takes, { automatic: true })).status).toBe(200);
  await news("<2@l>");
  expect((await chats())[0]?.status).toBe("AGENT_HANDLED");
  expect(answering).not.toHaveBeenCalled();
});

test("one the mailbox could not confirm is marked, and left to a person", async () => {
  await prisma.crmChannel.updateMany({ data: { chatbotEnabled: true } });
  await arrives(
    {
      // The mailbox's own is on top of what came with it.
      "Authentication-Results": "mx.test; spf=fail; dkim=none; dmarc=fail",
      "Authentication-results": "evil.test; dmarc=pass",
      "Message-ID": "<1@f>",
    },
    "Tolong ganti nomor rekening saya"
  );
  const [chat] = await chats();
  expect(chat?.status).toBe("AGENT_HANDLED");
  expect(answering).not.toHaveBeenCalled();
  const { content } = await owner<TCrmConversation>(
    "GET",
    apiUrl.crm.conversationById(chat!.id)
  );
  expect(content.messages[0]?.email?.isForged).toBe(true);

  await arrives(
    {
      From: "Budi <budi@lain.com>",
      "Authentication-Results": "mx.test; spf=pass; dkim=pass; dmarc=pass",
      "Message-ID": "<2@f>",
    },
    "Halo"
  );
  const fine = (await chats()).find(
    ({ contact }) => contact?.email === "budi@lain.com"
  );
  expect(fine?.status).toBe("AI_HANDLED");
});

test("one that came back says why", async () => {
  await arrives({ Subject: "Halo", "Message-ID": "<1@p>" }, "Halo");
  const [chat] = await chats();
  await answer(chat?.id as string, { content: "Halo juga" });
  await arrives(
    { From: "mailer-daemon@smtp.test", "Message-ID": "<3@s>" },
    `Diagnostic-Code: smtp; 550 5.1.1 No such user\r\n\r\nMessage-ID: ${sent[0]?.messageId}`
  );
  expect((await thread(chat?.id as string)).messages.at(-1)).toMatchObject({
    deliveryStatus: "FAILED",
    deliveryError: "550 5.1.1 No such user",
  });
});

test("someone can be written to first", async () => {
  const made = await owner<{ id: string }>("POST", apiUrl.crm.contacts, {
    name: "Rina",
    category: "EMAIL",
    email: "rina@pelanggan.com",
  });
  const again = await owner("POST", apiUrl.crm.contacts, {
    name: "Rina 2",
    category: "EMAIL",
    email: "Rina@pelanggan.com",
  });
  expect(again.status).toBe(409);
  const chat = await owner<{ id: string }>(
    "POST",
    apiUrl.crm.contactChat(made.content.id),
    {}
  );
  await answer(chat.content.id, { content: "Halo", subject: "Penawaran" });
  expect(sent[0]).toMatchObject({
    to: "rina@pelanggan.com",
    subject: "Penawaran",
  });
});

test("which of our mailboxes someone is written to from can be said", async () => {
  const ORDERS = "order@kopisenja.com";
  await Connections.keep(`mailbox:${ORDERS}`, {
    keys: {
      address: ORDERS,
      password: "x",
      imap: "imap.test:993",
      smtp: "smtp.test:465",
    },
    name: ORDERS,
  });
  await Connections.apply();
  const { entries } = (
    await owner<TPage<TCrmChannel>>("GET", apiUrl.crm.channels)
  ).content;
  const idOf = (address: string) =>
    entries.find(({ externalChannelId }) => externalChannelId === address)
      ?.id as string;
  // Sari wrote to one of them.
  await arrives({ Subject: "Tanya kopi", "Message-ID": "<1@p>" }, "Ada?");
  const [first] = await chats();
  const id = first?.contact?.id as string;
  const their = async () =>
    (await owner<TCrmContact>("GET", apiUrl.crm.contactById(id))).content
      .channelIds;
  expect(await their()).toEqual([idOf(SHOP)]);
  const open = (channelId?: string) =>
    owner<{ id: string }>("POST", apiUrl.crm.contactChat(id), { channelId });
  expect((await open()).content.id).toBe(first?.id as string);
  expect((await open(idOf(SHOP))).content.id).toBe(first?.id as string);

  const { content: other } = await open(idOf(ORDERS));
  expect(other.id).not.toBe(first?.id);
  expect((await thread(other.id)).channelId).toBe(idOf(ORDERS));
  expect((await open(idOf(ORDERS))).content.id).toBe(other.id);
  expect(new Set(await their())).toEqual(new Set([idOf(SHOP), idOf(ORDERS)]));
  // In the list as well, which the menu goes by.
  const list = await owner<TPage<TCrmContact>>("GET", apiUrl.crm.contacts);
  expect(list.content.entries[0]?.channelIds).toHaveLength(2);
  expect((await open("nowhere")).status).toBe(422);
});

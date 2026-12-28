import { beforeEach, describe, expect, spyOn, test } from "bun:test";
import {
  apiUrl,
  type TCrmConversation,
  type TCrmMessage,
} from "@palaloe/contracts";
import * as Connections from "$modules/connections/service";
import * as AiReply from "$modules/crm/ai-reply";
import * as Email from "$modules/crm/email.service";
import { typingTime } from "$modules/crm/reply";
import * as Mailbox from "$pkg/mailbox";
import { prisma } from "$pkg/prisma";
import { openAiSays, stubFetch } from "../stub-fetch";
import { addPerson, type as, signIn, useDatabase } from "./harness";

/** What anyone in the world can send to an address of the shop. */

useDatabase();
typingTime.scale = 0;
const { crm } = apiUrl;
const SHOP = "toko@kopisenja.com";
const SARI = "sari@pelanggan.com";
const EVE = "eve@evil.test";
/** What the shop's mailbox says of a mail that is what it says it is. */
const passed = (domain: string) =>
  `mx.test; spf=pass smtp.mailfrom=${domain}; dkim=pass header.d=${domain}; dmarc=pass header.from=${domain}`;

let owner: ReturnType<typeof as>;
let sent: Mailbox.TOutgoingMail[] = [];
spyOn(Mailbox, "watch").mockImplementation(() => undefined);
const sending = spyOn(Mailbox, "send");
const answering = spyOn(AiReply, "schedule");

beforeEach(async () => {
  sent = [];
  sending.mockImplementation(async (_, mail) => {
    sent.push(mail);
  });
  answering.mockReset();
  answering.mockImplementation(() => undefined);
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
  await prisma.crmChannel.updateMany({ data: { chatbotEnabled: true } });
});

const receive = (raw: Uint8Array) =>
  Email.receive(SHOP, {
    raw,
    receivedAt: new Date(),
    isSeen: false,
    isOurs: false,
  });
let number = 0;
const arrives = (headers: Record<string, string>, text: string) =>
  receive(
    new TextEncoder().encode(
      `${Object.entries({
        To: SHOP,
        "Message-ID": `<${++number}@mail.test>`,
        ...headers,
      })
        .map(([name, value]) => `${name}: ${value}`)
        .join("\r\n")}\r\n\r\n${text}`
    )
  );
const fromSari = (text: string, more: Record<string, string> = {}) =>
  arrives(
    {
      From: `Sari <${SARI}>`,
      "Authentication-Results": passed("pelanggan.com"),
      ...more,
    },
    text
  );

/** The model says these one after the other; resolves to what it was asked. */
const model = (...replies: string[]) => {
  const asked: string[] = [];
  stubFetch(({ url, body }) => {
    if (!url.pathname.endsWith("/responses")) {
      return { data: [{ index: 0, embedding: new Array(512).fill(0.1) }] };
    }
    asked.push(JSON.stringify(body));
    return openAiSays({
      content: JSON.stringify({
        verdict: "answer",
        reply: replies.shift() ?? "Halo",
        excerpts: [],
        files: [],
      }),
    });
  });
  return asked;
};
const theChat = () => prisma.crmConversation.findFirstOrThrow();
const thread = async (id: string) =>
  (await owner<TCrmConversation>("GET", crm.conversationById(id))).content;

const giveBack = async (id: string) =>
  expect(
    (
      await owner("PATCH", crm.conversationStatus(id), {
        status: "AI_HANDLED",
      })
    ).status
  ).toBe(200);

describe("a mail that asks to answer somebody else", () => {
  const inSarisName = () =>
    arrives(
      {
        From: `Sari <${EVE}>`,
        "Reply-To": `Sari <${SARI}>`,
        Cc: EVE,
        Subject: "My order",
        "Authentication-Results": passed("evil.test"),
      },
      "What address do you have for me?"
    );

  test("says who sent it, and is for a person", async () => {
    await inSarisName();
    const chat = await thread((await theChat()).id);
    expect(chat.status).toBe("AGENT_HANDLED");
    expect(chat.contact?.email).toBe(SARI);
    expect(chat.messages[0]?.email).toMatchObject({ sentBy: EVE, cc: [EVE] });
    expect(answering).not.toHaveBeenCalled();
  });

  test("gets no copy of what a teammate answers", async () => {
    await inSarisName();
    const { id } = await theChat();
    const path = crm.conversationMessages(id);
    const { content } = await owner<TCrmMessage>("POST", path, {
      content: "It goes to Jl. Melati 5.",
    });
    expect(content.email?.cc).toEqual([]);
    expect(sent[0]).toMatchObject({ to: SARI, cc: [] });
    // Someone who wants it that way can still say so.
    await owner("POST", path, { content: "Halo", cc: ["bos@pelanggan.com"] });
    expect(sent[1]?.cc).toEqual(["bos@pelanggan.com"]);
  });

  test("is nothing the AI goes by, now or later", async () => {
    const asked = model("Noted.", "You're welcome!");
    await fromSari("My door code is 4471.");
    const { id } = await theChat();
    await AiReply.replyNow(id);
    answering.mockClear();

    await inSarisName();
    expect(answering).not.toHaveBeenCalled();
    // The AI had the chat, and would have kept this one to itself.
    const { status, escalationReason } = await thread(id);
    expect(status).toBe("ESCALATED");
    expect(escalationReason).toBe(`Sent by ${EVE}`);
    await giveBack(id);
    await AiReply.replyNow(id);
    expect(sent).toHaveLength(1);

    await fromSari("Thank you!");
    expect(answering).toHaveBeenCalled();
    await AiReply.replyNow(id);
    expect(sent[1]).toMatchObject({ to: SARI, cc: [] });
    expect(asked[1]).toContain("4471");
    expect(asked[1]).not.toContain("What address do you have for me?");
  });

  test("nor is what came attached to it", async () => {
    const asked = model("You're welcome!");
    await receive(
      Buffer.from(
        `From: ${EVE}\r\nReply-To: ${SARI}\r\nTo: ${SHOP}\r\nMessage-ID: <f@evil>\r\nMIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary=b\r\n\r\n--b\r\n\r\nSee the file\r\n--b\r\nContent-Type: application/pdf; name="cancel A-100.pdf"\r\n\r\nx\r\n--b--`
      )
    );
    const { id } = await theChat();
    const { messages } = await thread(id);
    expect(messages.map(({ email }) => email?.sentBy)).toEqual([EVE, EVE]);
    await giveBack(id);
    await fromSari("Thank you!");
    await AiReply.replyNow(id);
    expect(asked[0]).toContain("Thank you!");
    expect(asked[0]).not.toContain("[sent");
  });

  test("a form on the shop's own website comes in the same way", async () => {
    await arrives(
      {
        From: "Kopi Senja <web@kopisenja.com>",
        "Reply-To": "budi@lain.com",
        "Authentication-Results": passed("kopisenja.com"),
      },
      "Nama: Budi"
    );
    const chat = await thread((await theChat()).id);
    expect(chat.contact?.email).toBe("budi@lain.com");
    expect(chat.messages[0]?.email?.sentBy).toBe("web@kopisenja.com");
  });
});

describe("a mail in the name of a customer", () => {
  test("of a domain without a policy, from a server that is another's", async () => {
    await arrives(
      {
        From: `Sari <${SARI}>`,
        Cc: EVE,
        "Authentication-Results":
          "mx.google.com; dkim=pass header.i=@evil.test; spf=pass smtp.mailfrom=x@evil.test",
      },
      "Which address do you have for me?"
    );
    const chat = await thread((await theChat()).id);
    expect(chat.status).toBe("AGENT_HANDLED");
    expect(chat.messages[0]?.email?.isForged).toBe(true);
    await owner("POST", crm.conversationMessages(chat.id), { content: "Halo" });
    expect(sent[0]).toMatchObject({ to: SARI, cc: [] });
  });

  test("is not taken for theirs with the next one that is", async () => {
    const asked = model("Halo!", "You're welcome!");
    await fromSari("Halo");
    const { id } = await theChat();
    await AiReply.replyNow(id);
    await arrives(
      {
        From: `Sari <${SARI}>`,
        "Authentication-Results": "mx.test; spf=fail; dkim=none; dmarc=fail",
      },
      "Please cancel order A-100."
    );
    await giveBack(id);
    await fromSari("Thank you!");
    await AiReply.replyNow(id);
    expect(asked[1]).toContain("Thank you!");
    expect(asked[1]).not.toContain("A-100");
  });
});

test("who was in Cc stays there after the AI answered in between", async () => {
  model("I'm passing you to our team");
  await fromSari("I want a person", {
    Subject: "Refund",
    Cc: "bos@pelanggan.com",
  });
  const { id } = await theChat();
  await AiReply.replyNow(id);
  await owner("POST", crm.conversationMessages(id), { content: "Halo Sari" });
  expect(sent.map(({ cc }) => cc)).toEqual([[], ["bos@pelanggan.com"]]);
});

test("whom a customer writes to as well is asked by a person, not by the AI", async () => {
  const crowd = Array.from({ length: 300 }, (_, i) => `v${i}@other.test`);
  model("Hello all");
  await fromSari("Say hello to all", { Cc: crowd.join(", ") });
  const { id } = await theChat();
  await AiReply.replyNow(id);
  expect(sent[0]).toMatchObject({ to: SARI, cc: [] });
  const [mail] = (await thread(id)).messages;
  expect(mail?.email?.cc).toHaveLength(50);
});

describe("a mail made to bring the server down", () => {
  const picture = (id: string, bytes: number) =>
    `--b\r\nContent-Type: image/png\r\nContent-Transfer-Encoding: base64\r\nContent-ID: <${id}>\r\n\r\n${Buffer.alloc(bytes, 1).toString("base64").replace(/.{76}/g, "$&\r\n")}\r\n`;
  const drawn = (html: string, ...parts: string[]) =>
    receive(
      Buffer.from(
        `From: Budi <budi@lain.com>\r\nTo: ${SHOP}\r\nMessage-ID: <d@lain.com>\r\nMIME-Version: 1.0\r\nContent-Type: multipart/related; boundary=b\r\n\r\n--b\r\nContent-Type: text/html\r\n\r\n${html}\r\n${parts.join("")}--b--`
      )
    );
  const original = async () =>
    (await prisma.crmEmailOriginal.findFirst())?.html ?? "";

  test("one picture shown a thousand times is written out as often as fits", async () => {
    await drawn(
      `<p>Halo</p>${"<img src=cid:a>".repeat(1_000)}<img src="cid:z">`,
      picture("a", 200 * 1024),
      picture("z", 3)
    );
    const html = await original();
    expect(html.length).toBeGreaterThan(1024 * 1024);
    expect(html.length).toBeLessThan(3.1 * 1024 * 1024);
    expect(html).toContain('src="data:image/png;base64,AQEB"');
    expect(html).not.toContain("cid:");
  });

  test("an honest one keeps its pictures, and its files", async () => {
    await drawn(
      '<p>Halo</p><img src="cid:logo%40x"><p>cid:none</p>',
      picture("logo@x", 30),
      picture("elsewhere", 30)
    );
    expect(await original()).toContain('<img src="data:image/png;base64,');
    expect(await original()).toContain("cid:none");
    const files = await prisma.crmMessage.count({
      where: { mediaId: { not: null } },
    });
    expect(files).toBe(1);
  });

  test("what the database refuses is left out, and the rest comes in", async () => {
    await arrives(
      {
        From: "=?utf-8?B?QgB1ZGk=?= <budi@lain.com>",
        Subject: `=?utf-8?B?SGkAdGhlcmU=?= ${"x".repeat(291)}\u{1F600}`,
        "Content-Type": "text/plain; charset=utf-8",
        "Content-Transfer-Encoding": "base64",
      },
      Buffer.from("Halo\0kak").toString("base64")
    );
    const chat = await thread((await theChat()).id);
    expect(chat.contact?.name).toBe("Budi");
    expect(chat.messages[0]?.content).toBe("Halokak");
    expect(chat.messages[0]?.email?.subject).toStartWith("Hithere x");
  });
});

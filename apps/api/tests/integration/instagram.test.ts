import { beforeEach, describe, expect, test } from "bun:test";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  apiUrl,
  type TCrmConversation,
  type TCrmMessage,
  type TPage,
} from "@palaloe/contracts";
import * as Connections from "$modules/connections/service";
import { prisma } from "$pkg/prisma";
import { stubFetch, type TCall } from "../stub-fetch";
import { addPerson, app, type as, signIn, useDatabase } from "./harness";

/** One message, two IDs: what sending it answers, and what the webhook says. */

useDatabase();

const { crm } = apiUrl;
const ACCOUNT = "17841400000000001";
const SARI = "9001";
const CHAT = "340282366841710300000000000000000001";
const encoded = (text: string) =>
  btoa(text).replaceAll("Z", "ZA").replaceAll("=", "ZD");
const told = (message: number) =>
  encoded(`ig_dm_item:1:IGMessageID:${ACCOUNT}:${CHAT}:3317538${message}`);
const sent = (message: number) =>
  encoded(`new_ig_dm_item:1:IGMessageID:${ACCOUNT}:${CHAT}:3317538${message}`);

let owner: ReturnType<typeof as>;

beforeEach(async () => {
  await addPerson("OWNER", "maya@shop.test");
  owner = (await signIn("maya@shop.test")).call;
  await connect("unified");
});

const connect = async (login?: "unified") => {
  await Connections.keep(`instagram:${ACCOUNT}`, {
    keys: {
      accountId: ACCOUNT,
      accessToken: "token",
      username: "kopisenja",
      appSecret: "secret",
      ...(login ? { login } : {}),
    },
    name: "@kopisenja",
  });
  await Connections.apply();
};

const hear = async (event: object, isOurs = false) => {
  const body = JSON.stringify({
    object: "instagram",
    entry: [
      {
        id: ACCOUNT,
        messaging: [
          {
            sender: { id: isOurs ? ACCOUNT : SARI },
            recipient: { id: isOurs ? SARI : ACCOUNT },
            timestamp: Date.now(),
            ...event,
          },
        ],
      },
    ],
  });
  const signature = createHmac("sha256", "secret").update(body).digest("hex");
  await app.request(crm.metaWebhook, {
    method: "POST",
    headers: { "X-Hub-Signature-256": `sha256=${signature}` },
    body,
  });
};

const refused = (message: string, error_subcode?: number) =>
  Response.json(
    { error: { message, code: 100, error_subcode } },
    { status: 400 }
  );
const UNKNOWN = "Message ID is invalid or the message has been deleted.";

type TAsked = {
  reply_to?: { mid: string };
  sender_action?: string;
  payload?: { message_id: string; reaction?: string };
};

/** Meta, which takes each ID where it is seen to. */
function meta(answer?: (asked: TAsked) => unknown) {
  let number = 100;
  const calls = stubFetch(({ url, body }) => {
    if (!url.pathname.endsWith("/messages")) return { username: "sari.w" };
    const asked = body as TAsked;
    return (
      answer?.(asked) ??
      (asked.payload
        ? { recipient_id: SARI }
        : { recipient_id: SARI, message_id: sent(++number) })
    );
  });
  const asked = () =>
    calls
      .filter(({ url }: TCall) => url.pathname.endsWith("/messages"))
      .map(({ body }) => body as TAsked);
  return { asked };
}

const chatId = async () =>
  (await owner<TPage<TCrmConversation>>("GET", crm.conversations)).content
    .entries[0]?.id as string;
const messages = () =>
  prisma.crmMessage.findMany({ orderBy: { createdAt: "asc" } });
const reply = async (content: string, quotedMessageId?: string) =>
  owner<TCrmMessage>("POST", crm.conversationMessages(await chatId()), {
    content,
    quotedMessageId,
  });
const react = async (messageId: string, emoji: string) =>
  owner("POST", crm.messageReactions(await chatId(), messageId), { emoji });

describe("a message on Instagram", () => {
  test("is there once, though the webhook tells of it under another ID", async () => {
    meta();
    await hear({ message: { mid: told(1), text: "Halo" } });
    expect((await reply("Halo juga")).status).toBeLessThan(300);
    await hear(
      { message: { mid: told(101), text: "Halo juga", is_echo: true } },
      true
    );
    const all = await messages();
    expect(all.map(({ content }) => content)).toEqual(["Halo", "Halo juga"]);
    expect(all[1]?.senderUserId).not.toBeNull();

    // What they do to it is done to that one.
    await hear({ reaction: { mid: told(101), action: "react", emoji: "❤️" } });
    await hear({
      message: { mid: told(2), text: "Ini?", reply_to: { mid: told(101) } },
    });
    const [, ours, theirs] = await messages();
    expect(JSON.stringify(ours?.reactions)).toContain("❤️");
    expect(theirs?.quotedMessageId).toBe(ours?.id as string);
  });

  test("two that say the same stay two", async () => {
    meta();
    await hear({ message: { mid: told(1), text: "Halo" } });
    await reply("ok");
    await reply("ok");
    for (const mid of [told(101), told(102)]) {
      await hear({ message: { mid, text: "ok", is_echo: true } }, true);
    }
    expect(await messages()).toHaveLength(3);
  });

  test("takes a reaction by the one ID, and a quote by the other", async () => {
    const { asked } = meta(({ payload, reply_to }) => {
      const isWrong =
        (payload && payload.message_id !== sent(1)) ||
        (reply_to && reply_to.mid !== told(1));
      return isWrong ? refused(UNKNOWN) : undefined;
    });
    await hear({ message: { mid: told(1), text: "Halo" } });
    const [first] = await messages();
    const id = first?.id as string;
    expect((await react(id, "😂")).status).toBe(200);
    expect((await react(id, "")).status).toBe(200);
    expect((await reply("Ya?", id)).status).toBeLessThan(300);
    // Right at once: none was asked for a second time.
    expect(asked()).toMatchObject([
      { sender_action: "react", payload: { reaction: "😂" } },
      { sender_action: "unreact" },
      { reply_to: { mid: told(1) } },
    ]);
  });

  test("is asked about by its other ID, should Meta change its mind", async () => {
    const { asked } = meta(({ payload, reply_to }) => {
      if (payload?.message_id === sent(1)) return refused("Nope", 2_534_002);
      return reply_to?.mid === told(1) ? refused(UNKNOWN) : undefined;
    });
    await hear({ message: { mid: told(1), text: "Halo" } });
    const [first] = await messages();
    const id = first?.id as string;
    expect((await react(id, "👍")).status).toBe(200);
    expect((await reply("Ya?", id)).status).toBeLessThan(300);
    expect(asked()).toHaveLength(4);
  });

  test("another refusal is not asked twice", async () => {
    const { asked } = meta(() => refused("The user is not available"));
    await hear({ message: { mid: told(1), text: "Halo" } });
    const [first] = await messages();
    const { status, body } = await react(first?.id as string, "👍");
    expect(status).toBe(422);
    expect(body.message).toContain("The user is not available");
    expect(asked()).toHaveLength(1);
  });

  test("with Instagram Login, by the ID it came with", async () => {
    await connect();
    const { asked } = meta();
    await hear({ message: { mid: told(1), text: "Halo" } });
    const [first] = await messages();
    await react(first?.id as string, "👍");
    expect(asked()[0]?.payload?.message_id).toBe(told(1));
  });
});

test("those kept twice before become one", async () => {
  meta();
  await hear({ message: { mid: told(1), text: "Halo" } });
  await reply("Halo juga");
  await reply("Sendiri");
  const [halo, ours, alone] = await messages();
  const conversationId = halo?.conversationId as string;
  const common = { conversationId, sender: "AGENT" as const };
  // As 0.7.2 had them: ours under the ID that sending answered.
  await prisma.crmMessage.update({
    where: { id: ours?.id },
    data: {
      externalMessageId: sent(101),
      reactions: [{ emoji: "😂", senderId: "business" }],
    },
  });
  await prisma.crmMessage.update({
    where: { id: alone?.id },
    data: { externalMessageId: sent(102) },
  });
  await prisma.crmMessage.createMany({
    data: [
      {
        ...common,
        id: "echo",
        content: "Halo juga",
        externalMessageId: told(101),
        reactions: [{ emoji: "❤️", senderId: "sari" }],
      },
      { ...common, id: "from-the-app", externalMessageId: told(103) },
      {
        ...common,
        id: "quoting",
        sender: "USER",
        externalMessageId: told(104),
        quotedMessageId: "echo",
      },
      // Looks like one, and is not.
      { ...common, id: "odd", externalMessageId: "bmV3X2lnX2RtX2l0ZAW06M" },
    ],
  });

  const sql = readFileSync(
    path.join(
      import.meta.dirname,
      "../../prisma/migrations/20270110000000_instagram_message_ids/migration.sql"
    ),
    "utf8"
  );
  const ids = async () =>
    Object.fromEntries(
      (await messages()).map((one) => [one.id, one.externalMessageId])
    );
  await prisma.$executeRawUnsafe(sql);
  const once = await ids();
  expect(once).toEqual({
    [halo?.id as string]: told(1),
    [ours?.id as string]: told(101),
    [alone?.id as string]: told(102),
    "from-the-app": told(103),
    quoting: told(104),
    odd: "bmV3X2lnX2RtX2l0ZAW06M",
  });
  const all = await messages();
  expect(all.find(({ id }) => id === ours?.id)?.reactions).toEqual([
    { emoji: "😂", senderId: "business" },
    { emoji: "❤️", senderId: "sari" },
  ]);
  expect(all.find(({ id }) => id === "quoting")?.quotedMessageId).toBe(
    ours?.id as string
  );
  await prisma.$executeRawUnsafe(sql);
  expect(await ids()).toEqual(once);
});

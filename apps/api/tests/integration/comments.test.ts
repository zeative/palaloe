import { beforeEach, expect, test } from "bun:test";
import { createHmac } from "node:crypto";
import {
  apiUrl,
  type TCommentRule,
  type TCrmConversation,
  type TPage,
} from "@palaloe/contracts";
import * as Connections from "$modules/connections/service";
import { prisma } from "$pkg/prisma";
import { stubFetch, type TCall } from "../stub-fetch";
import { addPerson, app, type as, signIn, useDatabase } from "./harness";

/** Instagram: whoever comments gets a message. */

useDatabase();

const { crm } = apiUrl;
const ACCOUNT = "4001";
const SARI = "9001";
let owner: ReturnType<typeof as>;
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
  await addPerson("OWNER", "maya@shop.test");
  owner = (await signIn("maya@shop.test")).call;
});

/** Instagram, as far as this asks it anything. */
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
const rule = (extra: object = {}) =>
  owner<TCommentRule>("POST", crm.commentRules, {
    channelId,
    postId: null,
    words: ["harga"],
    message: "Halo! Harganya Rp 150.000",
    reply: "Cek DM ya",
    ...extra,
  });
const comments = (value: object) => {
  const body = JSON.stringify({
    object: "instagram",
    entry: [
      {
        id: ACCOUNT,
        time: 1,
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
const to = (calls: TCall[], end: string) =>
  calls.filter(({ url }) => url.pathname.endsWith(end));

test("a comment with the word gets the message, once", async () => {
  const asked = instagram();
  expect((await rule()).status).toBe(201);
  expect(
    to(asked, "/subscribed_apps")[0]?.url.searchParams.get("subscribed_fields")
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

  const { content } = await owner<TPage<TCrmConversation>>(
    "GET",
    crm.conversations
  );
  expect(content.entries[0]?.messages[0]).toMatchObject({
    sender: "AGENT",
    quotedContent: "Harga berapa kak?",
  });
  const { content: rules } = await owner<TCommentRule[]>(
    "GET",
    crm.commentRules
  );
  expect(rules[0]).toMatchObject({ sent: 1, problem: null });
});

test("others are left alone: no such word, our own, or switched off", async () => {
  const asked = instagram();
  const { content } = await rule();
  await comments({ text: "Keren!" });
  await comments({ text: "harga", from: { id: ACCOUNT }, comment_id: "c2" });
  await owner("PATCH", crm.commentRuleById(content.id), { isActive: false });
  await comments({ text: "harga", comment_id: "c3" });
  expect(to(asked, "/messages")).toEqual([]);
});

test("what goes wrong is on the rule", async () => {
  instagram(({ url }) =>
    url.pathname.endsWith("/messages")
      ? Response.json(
          { error: { message: "The comment is too old" } },
          { status: 400 }
        )
      : undefined
  );
  await rule();
  await comments({ text: "harga" });
  const { content } = await owner<TCommentRule[]>("GET", crm.commentRules);
  expect(content[0]).toMatchObject({
    sent: 0,
    problem: "The comment is too old",
  });
});

test("a token that may not read comments is told apart", async () => {
  instagram(({ url }) =>
    url.pathname.endsWith("/subscribed_apps")
      ? Response.json({ error: { message: "No permission" } }, { status: 403 })
      : undefined
  );
  const { status } = await rule();
  expect(status).toBe(422);
});

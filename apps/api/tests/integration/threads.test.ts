import { beforeEach, describe, expect, test } from "bun:test";
import {
  apiUrl,
  type TConnectResult,
  type TCrmConversation,
  type TPage,
} from "@palaloe/contracts";
import * as Connections from "$modules/connections/service";
import * as Ai from "$modules/crm/ai-reply";
import * as Contacts from "$modules/crm/contact.service";
import * as ThreadsService from "$modules/crm/threads.service";
import * as Chats from "$modules/open/chats";
import { prisma } from "$pkg/prisma";
import * as Threads from "$pkg/threads";
import { stubFetch, type TCall } from "../stub-fetch";
import { addPerson, type as, signIn, useDatabase } from "./harness";

/** A profile on Threads, with Threads acted out: read, answered, and kept apart. */

useDatabase();
// Each round is made here.
ThreadsService.pace.everyMs = 60 * 60_000;
Threads.patience.everyMs = 1;

const { crm, connections } = apiUrl;
const US = "34000000000000001";
const MINUTE = 60_000;

let owner: ReturnType<typeof as>;
beforeEach(async () => {
  ThreadsService.stopWatching();
  await addPerson("OWNER", "maya@shop.test");
  owner = (await signIn("maya@shop.test")).call;
});

type TPost = {
  id: string;
  username?: string;
  text?: string;
  ago?: number;
  to?: string;
  root?: string;
  isOurs?: boolean;
  more?: object;
};
/** What there is on Threads now. */
let posts: TPost[] = [];
let replies: TPost[] = [];
let mentions: TPost[] = [];
/** Under which post what was said. */
let under: Record<string, TPost[]> = {};
beforeEach(() => {
  posts = [{ id: "100", username: "kopisenja", text: "Kopi baru!", ago: 60 }];
  replies = [];
  mentions = [];
  under = {};
});

const row = ({
  id,
  username,
  text,
  ago = 2,
  to,
  root,
  isOurs,
  more,
}: TPost) => ({
  id,
  username,
  text,
  permalink: `https://www.threads.com/@${username}/post/${id}`,
  timestamp: new Date(Date.now() - ago * MINUTE).toISOString(),
  media_type: "TEXT_POST",
  has_replies: Boolean(under[id]?.length),
  ...(to ? { replied_to: { id: to }, root_post: { id: root ?? "100" } } : {}),
  ...(isOurs ? { is_reply_owned_by_me: true } : {}),
  ...more,
});
const refused = (message: string, code: number) =>
  Response.json({ error: { message, code } }, { status: 400 });

function threads(answer?: (call: TCall) => unknown) {
  let number = 900;
  return stubFetch((call) => {
    const own = answer?.(call);
    if (own !== undefined) return own;
    const { method, url } = call;
    const path = url.pathname.replace("/v1.0/", "");
    if (path === "me") {
      return { id: US, username: "kopisenja", name: "Kopi Senja" };
    }
    if (path === "debug_token") {
      return {
        data: {
          scopes: [
            "threads_basic",
            "threads_read_replies",
            "threads_manage_replies",
            "threads_content_publish",
          ],
          expires_at: Math.floor(Date.now() / 1000) + 50 * 86_400,
        },
      };
    }
    if (method === "GET" && path === "me/threads") {
      return { data: posts.map(row) };
    }
    if (path === "me/replies") return { data: replies.map(row) };
    if (path === "me/mentions") return { data: mentions.map(row) };
    const below = /^(\d+)\/(conversation|replies)$/.exec(path)?.[1];
    if (below) return { data: (under[below] ?? []).map(row) };
    if (method === "POST") return { id: String(++number) };
    if (method === "DELETE") return { success: true };
    return { status: "FINISHED" };
  });
}

const connect = async () => {
  const made = await owner<TConnectResult>("PUT", connections.byId("threads"), {
    values: { accessToken: "THtoken" },
  });
  // The first round goes by itself, and only what comes after it is news.
  await until(async () =>
    Boolean(
      (await prisma.crmChannel.findFirst({ where: { type: "THREADS" } }))
        ?.readUpTo
    )
  );
  return made;
};
const until = async (is: () => Promise<boolean>) => {
  for (let i = 0; i < 100; i++) {
    if (await is()) return;
    await Bun.sleep(20);
  }
  throw new Error("It did not happen");
};
/** As if it was connected an hour ago. */
const connected = async () => {
  await connect();
  const from = new Date(Date.now() - 60 * MINUTE).toISOString();
  await prisma.crmChannel.updateMany({
    data: { readUpTo: { from, upTo: from } },
  });
};
const look = () => ThreadsService.look(US);

const chats = async () =>
  (await owner<TPage<TCrmConversation>>("GET", crm.conversations)).content
    .entries;
const messages = () =>
  prisma.crmMessage.findMany({ orderBy: { createdAt: "asc" } });
const sariAsks = (): TPost => ({
  id: "201",
  username: "sari.w",
  text: "Ada yang less sugar?",
  to: "100",
});

describe("connecting a profile", () => {
  test("takes its token alone", async () => {
    threads();
    const { content, status } = await connect();
    expect(status).toBe(200);
    expect(content.id).toBe(`threads:${US}`);
    expect(
      content.connections.entries.find(({ id }) => id === content.id)
    ).toMatchObject({ name: "@kopisenja", on: true });
    expect(
      await prisma.crmChannel.findFirst({ where: { type: "THREADS" } })
    ).toMatchObject({
      type: "THREADS",
      name: "@kopisenja",
      externalChannelId: `threads:${US}`,
    });
  });

  test("says which permission it lacks", async () => {
    threads(({ url }) =>
      url.pathname.endsWith("debug_token")
        ? { data: { scopes: ["threads_basic"] } }
        : undefined
    );
    const { status, body } = await owner("PUT", connections.byId("threads"), {
      values: { accessToken: "THtoken" },
    });
    expect(status).toBe(422);
    expect(body.message).toContain("threads_read_replies");
  });

  test("what was said before is there, and is no news", async () => {
    under["100"] = [{ ...sariAsks(), ago: 90 }];
    threads();
    await connect();
    const [chat] = await chats();
    expect(chat?.unreadCount).toBe(0);
    expect(await messages()).toHaveLength(1);
  });

  test("its token is made to last, and a dead one says so", async () => {
    threads();
    await connect();
    const id = `threads:${US}`;
    await prisma.connection.update({
      where: { id },
      data: {
        tokenAt: new Date(Date.now() - 40 * 86_400_000),
        expiresAt: new Date(Date.now() + 20 * 86_400_000),
      },
    });
    const calls = threads(({ url }) =>
      url.pathname === "/refresh_access_token"
        ? { access_token: "THnew", expires_in: 5_184_000 }
        : undefined
    );
    await Connections.renewTokens();
    expect(calls[0]?.url.searchParams.get("grant_type")).toBe(
      "th_refresh_token"
    );
    const row = await prisma.connection.findUniqueOrThrow({ where: { id } });
    expect(row.expiresAt?.getTime()).toBeGreaterThan(
      Date.now() + 59 * 86_400_000
    );
  });
});

describe("what people say", () => {
  test("under a post is a chat with them, over what it answers", async () => {
    threads();
    await connected();
    under["100"] = [sariAsks()];
    await look();
    await look();
    const [chat, ...others] = await chats();
    expect(others).toHaveLength(0);
    expect(chat).toMatchObject({
      platform: "THREADS",
      unreadCount: 1,
      contact: { name: "@sari.w", threadsUsername: "sari.w" },
    });
    expect(await messages()).toMatchObject([
      {
        content: "Ada yang less sugar?",
        quotedContent: "Kopi baru!",
        quotedSender: "AGENT",
        link: "https://www.threads.com/@sari.w/post/201",
        externalMessageId: "threads:201",
      },
    ]);
  });

  test("to each other is there as well, and calls nobody", async () => {
    threads();
    await connected();
    under["100"] = [
      sariAsks(),
      { id: "202", username: "budi", text: "Ada kak", to: "201", ago: 1 },
      {
        id: "203",
        username: "rina",
        text: "@KopiSenja bener?",
        to: "201",
        ago: 1,
      },
    ];
    await look();
    const unread = Object.fromEntries(
      (await chats()).map(({ contact, unreadCount }) => [
        contact?.threadsUsername,
        unreadCount,
      ])
    );
    expect(unread).toEqual({ "sari.w": 1, budi: 0, rina: 1 });
  });

  test("elsewhere counts when they name us, or answer us there", async () => {
    threads();
    await connected();
    mentions = [
      { id: "301", username: "rina", text: "Coba @kopisenja deh", ago: 30 },
    ];
    await look();
    replies = [
      {
        id: "302",
        username: "kopisenja",
        text: "Makasih kak!",
        to: "301",
        root: "301",
        ago: 20,
      },
    ];
    under["302"] = [
      {
        id: "303",
        username: "rina",
        text: "Buka jam berapa?",
        to: "302",
        root: "301",
        ago: 5,
      },
    ];
    await look();
    expect(
      (await messages()).map(({ sender, content }) => [sender, content])
    ).toEqual([
      ["USER", "Coba @kopisenja deh"],
      ["AGENT", "Makasih kak!"],
      ["USER", "Buka jam berapa?"],
    ]);
    expect(await chats()).toHaveLength(1);
  });

  test("still comes in when the token may not see mentions", async () => {
    threads(({ url }) =>
      url.pathname.endsWith("/mentions")
        ? refused("Application does not have permission", 10)
        : undefined
    );
    await connected();
    under["100"] = [sariAsks()];
    await look();
    expect(await messages()).toHaveLength(1);
  });

  test("by someone with a private profile is left alone", async () => {
    threads();
    await connected();
    under["100"] = [{ id: "204", text: "psst", to: "100" }];
    await look();
    expect(await messages()).toHaveLength(0);
  });
});

describe("answering", () => {
  const ready = async () => {
    threads();
    await connected();
    under["100"] = [sariAsks()];
    await look();
    return (await chats())[0]?.id as string;
  };

  test("goes under what they wrote last", async () => {
    const id = await ready();
    const calls = threads();
    const sent = await owner<{ externalMessageId: string }>(
      "POST",
      crm.conversationMessages(id),
      { content: "Ada kak, 25rb" }
    );
    expect(sent.status).toBeLessThan(300);
    expect(calls.map(({ body }) => body)).toEqual([
      {
        media_type: "TEXT",
        reply_to_id: "201",
        text: "Ada kak, 25rb",
        auto_publish_text: true,
      },
    ]);
    expect((await messages())[1]?.externalMessageId).toBe("threads:901");

    // It is found there again, and is the same one.
    under["100"]?.push({
      id: "901",
      username: "kopisenja",
      text: "Ada kak, 25rb",
      to: "201",
      isOurs: true,
    });
    await look();
    expect(await messages()).toHaveLength(2);
  });

  test("takes 500 letters, no reaction, and can be taken back", async () => {
    const id = await ready();
    const long = await owner("POST", crm.conversationMessages(id), {
      content: "a".repeat(501),
    });
    expect(long.status).toBe(422);
    const [theirs] = await messages();
    const reaction = await owner(
      "POST",
      crm.messageReactions(id, theirs?.id as string),
      { emoji: "❤️" }
    );
    expect(reaction.status).toBe(422);

    await owner("POST", crm.conversationMessages(id), { content: "Ada" });
    const ours = (await messages())[1];
    const calls = threads();
    const gone = await owner(
      "DELETE",
      crm.conversationMessage(id, ours?.id as string)
    );
    expect(gone.status).toBe(200);
    expect(calls[0]).toMatchObject({ method: "DELETE" });
    expect(calls[0]?.url.pathname).toBe("/v1.0/901");
    expect((await messages())[1]?.isDeleted).toBe(true);
  });

  test("says that a token is dead, and that it works again", async () => {
    await ready();
    const id = `threads:${US}`;
    threads(({ url }) =>
      url.pathname.endsWith("me/threads")
        ? refused("Error validating access token", 190)
        : undefined
    );
    await ThreadsService.round(US);
    expect(await prisma.connection.findUnique({ where: { id } })).toMatchObject(
      { stopped: true }
    );
    threads();
    await ThreadsService.round(US);
    expect(await prisma.connection.findUnique({ where: { id } })).toMatchObject(
      { stopped: false, problem: null }
    );
  });
});

describe("what nobody asked there", () => {
  test("a message to someone, from another system, is not said in public", async () => {
    threads();
    await connected();
    under["100"] = [sariAsks()];
    await look();
    const contact = await prisma.crmContact.findFirstOrThrow();
    const calls = threads();
    const sent = await Chats.send({
      to: { id: contact.id },
      text: "Pesanan INV-2041 sudah dikirim",
    });
    expect(sent.ok).toBe(false);
    const told = await Contacts.openChat(
      contact.id,
      (await prisma.crmConversation.findFirstOrThrow()).channelId,
      { byItself: true, inPrivate: true }
    );
    expect(told.ok).toBe(false);
    expect(calls).toHaveLength(0);
    // Whoever opens the chat sees where they write.
    expect((await Contacts.openChat(contact.id)).ok).toBe(true);
  });

  test("an automation about a stage says nothing for all to read", async () => {
    threads();
    await connected();
    under["100"] = [sariAsks()];
    await look();
    const [chat] = await chats();
    await prisma.crmStage.createMany({
      data: [
        { id: "new", name: "New", colour: "blue", position: 0 },
        { id: "lost", name: "Lost", colour: "red", position: 1 },
      ],
    });
    const made = await owner("POST", crm.automations, {
      trigger: "stage",
      conditions: [],
      actions: [
        { type: "message", text: "Pesananmu dibatalkan" },
        { type: "tag", tags: ["vip"] },
      ],
    });
    expect(made.status).toBeLessThan(300);
    const calls = threads();
    const { status } = await owner(
      "PUT",
      crm.contactById(chat?.contact?.id as string),
      { stageId: "lost" }
    );
    expect(status).toBe(200);
    await until(async () =>
      Boolean((await prisma.crmContact.findFirst())?.tags.includes("vip"))
    );
    expect(calls.filter(({ method }) => method === "POST")).toHaveLength(0);
  });
});

test("the AI is told that everyone reads along", async () => {
  // Kept beside the rest of Threads: what it is told is in ai-prompt.ts.
  const { buildSystemPrompt, DEFAULT_PERSONA } = await import(
    "$modules/crm/ai-prompt"
  );
  const prompt = buildSystemPrompt({
    persona: DEFAULT_PERSONA,
    platform: "THREADS",
    customerName: "@sari.w",
    groupName: null,
    passages: [],
    files: [],
    isGreeted: true,
    toolNames: [],
    ownTools: [],
    memories: [],
    learns: false,
    now: new Date(),
  } as unknown as Parameters<typeof buildSystemPrompt>[0]);
  expect(prompt).toContain("public reply on Threads");
  expect(Ai.replyNow).toBeFunction();
});

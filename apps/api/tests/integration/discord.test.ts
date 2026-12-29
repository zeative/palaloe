import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import {
  apiUrl,
  type TConnections,
  type TConnectResult,
  type TCrmChannel,
  type TCrmConversation,
  type TCrmGroup,
  type TCrmMessage,
  type TPage,
} from "@palaloe/contracts";
import * as AiReply from "$modules/crm/ai-reply";
import * as Discord from "$modules/crm/discord.service";
import { typingTime } from "$modules/crm/reply";
import { prisma } from "$pkg/prisma";
import { BOT, fakeDiscord, TOKEN } from "../fake-discord";
import { openAiSays, stubFetch } from "../stub-fetch";
import { addPerson, type as, signIn, useDatabase } from "./harness";

/** A bot on Discord, whose people and channels are chats here. */

useDatabase();
typingTime.scale = 0;

const { connections, crm } = apiUrl;
const GENERAL = "501";
const HELP = "502";
let owner: ReturnType<typeof as>;
let discord: ReturnType<typeof fakeDiscord>;
/** What the model says next, and what it was asked. */
let model: string[];
let asked: string[];

const world = (options?: Parameters<typeof fakeDiscord>[0]) => {
  discord = fakeDiscord(options);
  model = [];
  asked = [];
  stubFetch((call) => {
    const answer = discord.http(call);
    if (answer !== undefined) return answer;
    const { url, body } = call;
    if (url.host === "cdn.discordapp.com") return new Response("a file");
    if (url.pathname.endsWith("/embeddings")) {
      return { data: [{ index: 0, embedding: new Array(512).fill(0.1) }] };
    }
    if (url.pathname.endsWith("/responses")) {
      asked.push(JSON.stringify(body));
      const reply = model.shift();
      if (reply === undefined) throw new Error("Asked once too often");
      return openAiSays({
        content: JSON.stringify({
          verdict: "answer",
          reply,
          excerpts: [],
          files: [],
        }),
      });
    }
    throw new Error(`Nobody is at ${url.href}`);
  });
};
beforeEach(async () => {
  world();
  await addPerson("OWNER", "maya@shop.test");
  owner = (await signIn("maya@shop.test")).call;
});
afterEach(() => {
  Discord.stopWatching();
  discord.stop();
});

const until = async <T>(look: () => Promise<T | undefined | false | null>) => {
  for (let i = 0; i < 150; i++) {
    const found = await look();
    if (found) return found;
    await Bun.sleep(20);
  }
  throw new Error("It did not happen");
};
const connect = (token = TOKEN) =>
  owner<TConnectResult>("PUT", connections.byId("discord"), {
    values: { token },
  });
const listening = async () => {
  await connect();
  await until(async () => discord.said.some(({ op }) => op === 2));
  discord.tell("GUILD_CREATE", {
    id: "1",
    name: "Senja API",
    icon: null,
    roles: [{ id: "77", tags: { bot_id: BOT } }, { id: "78" }],
    channels: [
      { id: GENERAL, name: "general", type: 0 },
      { id: HELP, name: "help", type: 0 },
    ],
    threads: [],
  });
};

const SARI = { id: "31", username: "sari.dev", global_name: "Sari" };
const DEWI = { id: "32", username: "dewi", global_name: null };
let count = 100;
const message = (
  author: object,
  content: string,
  more: Record<string, unknown> = {}
) => ({
  id: String(++count),
  type: 0,
  channel_id: GENERAL,
  guild_id: "1",
  author,
  content,
  mentions: [],
  timestamp: new Date().toISOString(),
  ...more,
});
const inPrivate = { guild_id: undefined, channel_id: "601" };
const write = async (...from: Parameters<typeof message>) => {
  const one = message(...from);
  discord.tell("MESSAGE_CREATE", one);
  await until(() =>
    prisma.crmMessage.findUnique({
      where: { externalMessageId: `discord:${one.id}` },
    })
  );
  return one.id;
};
const chats = async () =>
  (await owner<TPage<TCrmConversation>>("GET", crm.conversations)).content
    .entries;
const messages = async (id: string) =>
  (await owner<{ messages: TCrmMessage[] }>("GET", crm.conversationById(id)))
    .content.messages;
const channel = async () =>
  (await owner<TPage<TCrmChannel>>("GET", crm.channels)).content.entries.find(
    ({ type }) => type === "DISCORD"
  ) as TCrmChannel;
const automate = async (data: object) =>
  owner("PATCH", crm.channelAutomation((await channel()).id), data);
const posts = () =>
  discord.asked
    .filter(({ at }) => /^POST .*\/messages$/.test(at))
    .map(({ at, body }) => [at.split("/")[2], body as Record<string, unknown>]);

describe("connecting a bot", () => {
  test("takes its token, and lets it read by itself", async () => {
    discord.stop();
    world({ reads: false });
    const { status, content } = await connect();
    expect(status).toBe(200);
    expect(content.id).toBe(`discord:${BOT}`);
    expect(discord.asked.map(({ at }) => at)).toContain(
      "PATCH /applications/@me"
    );
    const one = content.connections.entries.find(
      ({ service }) => service === "discord"
    );
    expect(one).toMatchObject({ name: "za", hints: { token: "oken" } });
    const invite = new URL(one?.inviteUrl as string);
    expect(invite.searchParams.get("client_id")).toBe("7001");
    expect(await channel()).toMatchObject({ name: "za", canSend: true });
  });

  test("says what is wrong, where it can be put right", async () => {
    const wrong = await connect("nonsense");
    expect(wrong.status).toBe(422);
    expect(wrong.body.errors[0]?.field).toBe("token");
    expect(wrong.body.errors[0]?.message).toContain("Reset Token");
    discord.stop();
    world({ reads: false, lets: false });
    const blind = await connect();
    expect(blind.body.errors[0]?.message).toContain("Message Content Intent");
  });

  test("a token that was taken back later is said, and not tried again", async () => {
    await listening();
    discord.closeWith(4004);
    discord.hangUp(4009);
    const trouble = await until(async () => {
      const { entries } = (await owner<TConnections>("GET", connections.root))
        .content;
      return entries.find(({ service }) => service === "discord")?.problem;
    });
    expect(trouble).toContain("no longer takes this token");
    expect((await channel()).canSend).toBe(false);
    const before = discord.said.length;
    await Bun.sleep(1_500);
    expect(discord.said).toHaveLength(before);
  });
});

describe("what people write", () => {
  test("to the bot is a chat of their own, answered there", async () => {
    await listening();
    const id = await write(SARI, "Halo, **ini** <:kopi:1> <@32>", {
      ...inPrivate,
      mentions: [DEWI],
    });
    const [chat] = await chats();
    expect(chat).toMatchObject({
      platform: "DISCORD",
      contact: { name: "Sari", discordUsername: "sari.dev", isGroup: false },
    });
    const [first] = await messages(chat?.id as string);
    expect(first).toMatchObject({
      content: "Halo, **ini** :kopi: @dewi",
      sender: "USER",
    });
    const sent = await owner<TCrmMessage>(
      "POST",
      crm.conversationMessages(chat?.id as string),
      { content: "Hai!", senderType: "AGENT", quotedMessageId: first?.id }
    );
    expect(sent.status).toBe(201);
    expect(posts()).toEqual([
      [
        "601",
        {
          content: "Hai!",
          allowed_mentions: { parse: [], replied_user: true },
          message_reference: { message_id: id, fail_if_not_exists: false },
        },
      ],
    ]);
    // What we said comes back over the line, and is here already.
    discord.tell(
      "MESSAGE_CREATE",
      message({ id: BOT, bot: true }, "Hai!", inPrivate)
    );
    await write(SARI, "Makasih", inPrivate);
    expect(await messages(chat?.id as string)).toHaveLength(3);

    // Changed and taken back, by us and by them.
    const at = crm.conversationMessage(chat?.id as string, sent.content.id);
    expect((await owner("PATCH", at, { content: "Hai kak!" })).status).toBe(
      200
    );
    expect((await owner("DELETE", at)).status).toBe(200);
    discord.tell("MESSAGE_UPDATE", {
      ...message(SARI, "Halo lagi", inPrivate),
      id,
      edited_timestamp: new Date().toISOString(),
    });
    await until(async () =>
      (await messages(chat?.id as string)).some(
        ({ content }) => content === "Halo lagi"
      )
    );
    discord.tell("MESSAGE_DELETE", { id, channel_id: "601" });
    await until(async () =>
      (await messages(chat?.id as string)).find(
        (one) => one.id === first?.id && one.isDeleted
      )
    );
  });

  test("in a channel is a group, and a file is one that can be opened", async () => {
    await listening();
    const id = await write(DEWI, "", {
      attachments: [
        { id: "a1", filename: "x.png", content_type: "image/png", size: 5 },
        {
          id: "a2",
          filename: "log.txt",
          content_type: "text/plain; charset=utf-8",
        },
      ],
    });
    const chat = await until(async () => {
      const [one] = await chats();
      return one && (await messages(one.id)).length === 2 ? one : null;
    });
    expect(chat.contact).toMatchObject({
      name: "#general · Senja API",
      isGroup: true,
    });
    const [picture, log] = await messages(chat.id);
    expect(picture).toMatchObject({ mediaType: "image", authorName: "dewi" });
    expect(log).toMatchObject({
      mediaType: "document",
      mediaFilename: "log.txt",
    });
    // Asked for anew each time: Discord's address of it is only good for a day.
    discord.files.set(id, {
      attachments: [{ id: "a1", url: "https://cdn.discordapp.com/x.png?ex=1" }],
    });
    const { app } = await import("./harness");
    const { token } = await signIn("maya@shop.test");
    const file = await app.request(crm.messageMedia(picture?.id as string), {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(await file.text()).toBe("a file");
    // Taken back, all of it goes.
    discord.tell("MESSAGE_DELETE", { id, channel_id: GENERAL });
    await until(async () =>
      (await messages(chat.id)).every(({ isDeleted }) => isDeleted)
    );
  });

  test("reactions, of theirs and of ours", async () => {
    await listening();
    const id = await write(SARI, "Beres!", inPrivate);
    const react = (kind: string, emoji: object, user = "31") =>
      discord.tell(`MESSAGE_REACTION_${kind}`, {
        user_id: user,
        message_id: id,
        channel_id: "601",
        emoji,
      });
    const reactions = async () => {
      const [chat] = await chats();
      const [one] = await messages(chat?.id as string);
      return (one?.reactions ?? []).map(({ emoji }) => emoji);
    };
    react("ADD", { name: "👍", id: null });
    await until(async () => (await reactions())[0] === "👍");
    react("ADD", { name: "kopi", id: "5" });
    await until(async () => (await reactions())[0] === ":kopi:");
    // The one from before: the last one still stands.
    react("REMOVE", { name: "👍", id: null });
    react("REMOVE", { name: "kopi", id: "5" });
    await until(async () => (await reactions()).length === 0);

    const [chat] = await chats();
    const [one] = await messages(chat?.id as string);
    const at = crm.messageReactions(chat?.id as string, one?.id as string);
    await owner("POST", at, { emoji: "❤️" });
    await owner("POST", at, { emoji: "🔥" });
    expect(
      discord.asked
        .map(({ at: path }) => path)
        .filter((path) => path.includes("reactions"))
        .map((path) => decodeURIComponent(path))
    ).toEqual([
      `PUT /channels/601/messages/${id}/reactions/❤️/@me`,
      `DELETE /channels/601/messages/${id}/reactions/❤️/@me`,
      `PUT /channels/601/messages/${id}/reactions/🔥/@me`,
    ]);
  });
});

describe("the AI", () => {
  const replied = async () => {
    for (const chat of await chats()) await AiReply.replyNow(chat.id);
  };

  test("answers who calls it in a channel, and nobody else", async () => {
    await listening();
    await automate({
      chatbotEnabled: true,
      answersGroups: true,
      callWords: ["za"],
    });
    await write(DEWI, "ada yang tau?");
    await write(SARI, "zapi apa sih");
    await replied();
    expect(asked).toHaveLength(0);

    model.push("Ini kak.", "Lewat API.", "Bisa.", "Sip.");
    const tagged = await write(SARI, `<@${BOT}> dokumentasinya mana?`);
    await replied();
    expect(asked[0]).toContain("Discord");
    const role = await write(DEWI, "<@&77> caranya gimana");
    await replied();
    const word = await write(SARI, "za bisa pake bun?");
    await replied();
    // An answer to what it wrote.
    const mine = await prisma.crmMessage.findFirstOrThrow({
      where: { sender: "AI" },
    });
    const back = await write(DEWI, "oke makasih", {
      type: 19,
      message_reference: {
        message_id: mine.externalMessageId?.replace("discord:", ""),
      },
    });
    await replied();
    expect(
      posts().map(([, body]) => [
        (body as { content: string }).content,
        (body as { message_reference: { message_id: string } })
          .message_reference.message_id,
      ])
    ).toEqual([
      ["Ini kak.", tagged],
      ["Lewat API.", role],
      ["Bisa.", word],
      ["Sip.", back],
    ]);
    expect(
      discord.asked.some(({ at }) => at === `POST /channels/${GENERAL}/typing`)
    ).toBe(true);
  });

  test("in the channels that were chosen, and in a thread like in its channel", async () => {
    await listening();
    await automate({
      chatbotEnabled: true,
      answersGroups: true,
      answersNewGroups: false,
      callWords: ["za"],
    });
    await write(SARI, "halo");
    await write(SARI, "halo", { channel_id: HELP });
    const at = crm.channelGroups((await channel()).id);
    const groups = (await owner<TCrmGroup[]>("GET", at)).content;
    expect(groups.every(({ isOn }) => !isOn)).toBe(true);
    const help = groups.find(({ name }) => name.startsWith("#help"));
    await owner("PATCH", at, { ids: [help?.id], isOn: true });

    for (const [id, parent] of [
      ["701", HELP],
      ["702", GENERAL],
    ]) {
      discord.tell("THREAD_CREATE", {
        id,
        name: `Error ${id}`,
        type: 11,
        guild_id: "1",
        parent_id: parent,
      });
      await write(DEWI, "za tolong", { channel_id: id });
    }
    const on = (await owner<TCrmGroup[]>("GET", at)).content
      .filter(({ isOn }) => isOn)
      .map(({ name }) => name);
    expect(on.toSorted()).toEqual([
      "#help · Senja API",
      "Error 701 · Senja API",
    ]);
  });

  test("knows the team by the name nobody else can have", async () => {
    await listening();
    await automate({
      chatbotEnabled: true,
      answersGroups: true,
      callWords: ["za"],
    });
    await owner("PUT", crm.aiConfig, {
      team: ["discord:sari.dev"],
      maxRepliesPerHour: 1,
    });
    model.push(..."abcdef");
    // Dewi calls herself Sari, which anybody can.
    const posing = { ...DEWI, global_name: "sari.dev" };
    for (const who of [SARI, SARI, posing, posing]) {
      await write(who, "za halo");
      await replied();
    }
    expect(posts()).toHaveLength(3);
  });
});

test("what was missed is asked for, and a short break misses nothing", async () => {
  await listening();
  await write(SARI, "satu", inPrivate);
  // It comes back where it was.
  discord.hangUp(4000);
  await until(async () => discord.said.some(({ op }) => op === 6));
  const [chat] = await chats();
  const texts = async () =>
    (await messages(chat?.id as string)).map(({ content }) => content);

  // It begins anew: the rest is asked for, however much it is, and once.
  const rest = Array.from({ length: 101 }, (_, i) => `dua ${i}`);
  discord.missed.set(
    "601",
    rest.map((text, i) =>
      message(SARI, text, {
        channel_id: "601",
        guild_id: undefined,
        timestamp: new Date(Date.now() + i).toISOString(),
      })
    )
  );
  discord.hangUp(4009);
  await until(async () => (await texts()).includes("dua 100"));
  await write(SARI, "tiga", inPrivate);
  // The app asks for a hundred at a time.
  expect(await texts()).toEqual([...rest.slice(-99), "tiga"]);
  expect(await prisma.crmMessage.count()).toBe(103);
  expect(discord.said.filter(({ op }) => op === 2)).toHaveLength(2);
});

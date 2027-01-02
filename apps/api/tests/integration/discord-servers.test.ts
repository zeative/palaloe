import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import {
  apiUrl,
  dmsOf,
  type TCrmConversation,
  type TCrmConversationCounts,
  type TCrmMessage,
  type TDiscordPosts,
  type TDiscordTaggable,
  type TDiscordTree,
  type TPage,
} from "@palaloe/contracts";
import * as Discord from "$modules/crm/discord.service";
import { prisma } from "$pkg/prisma";
import { BOT, fakeDiscord, TOKEN } from "../fake-discord";
import { stubFetch } from "../stub-fetch";
import { addPerson, type as, PASSWORD, signIn, useDatabase } from "./harness";

/** A server as Discord shows it, and what programs say in it. */

useDatabase();

const { connections, crm, team } = apiUrl;
let owner: ReturnType<typeof as>;
let discord: ReturnType<typeof fakeDiscord>;
let channelId: string;

const bit = (...bits: number[]) =>
  String(bits.reduce((all, one) => all | (1n << BigInt(one)), 0n));
const SEE = 10;
const WRITE = 11;
const IN_THREADS = 38;
/** Discord's numbers are times. */
const numberAt = (at: number, n = 0) =>
  String((BigInt(at - 1_420_070_400_000) << 22n) + BigInt(n));
const ME = { id: BOT, username: "za", bot: true };
const SARI = { id: "31", username: "sari.dev", global_name: "Sari" };
const GITHUB = { id: "51", username: "github", bot: true };

const until = async <T>(look: () => Promise<T | undefined | false | null>) => {
  for (let i = 0; i < 150; i++) {
    const found = await look();
    if (found) return found;
    await Bun.sleep(20);
  }
  throw new Error("It did not happen");
};

const channels = [
  { id: "10", name: "Info", type: 4, position: 0 },
  { id: "20", name: "Agents", type: 4, position: 1 },
  { id: "501", name: "general", type: 0, position: 5, parent_id: "20" },
  { id: "502", name: "commands", type: 0, position: 1, parent_id: "20" },
  { id: "503", name: "Rapat", type: 2, position: 0, parent_id: "20" },
  {
    id: "504",
    name: "pengumuman",
    type: 5,
    position: 0,
    parent_id: "10",
    permission_overwrites: [{ id: "1", allow: "0", deny: bit(WRITE) }],
  },
  {
    id: "505",
    name: "rahasia",
    type: 0,
    position: 2,
    parent_id: "20",
    permission_overwrites: [{ id: "1", allow: "0", deny: bit(SEE) }],
  },
  { id: "506", name: "___hidden___", type: 0, position: 3, flags: 1 << 17 },
  {
    id: "507",
    name: "bantuan",
    type: 15,
    position: 9,
    flags: 1 << 4,
    available_tags: [{ id: "1", name: "Bug", emoji_name: "🐛" }],
  },
];
const THREAD = numberAt(Date.now() - 60_000);
const POST = numberAt(Date.now() - 3_600_000);
const guild = {
  id: "1",
  name: "Senja API",
  icon: null,
  owner_id: "31",
  roles: [
    {
      id: "1",
      name: "@everyone",
      permissions: bit(SEE, WRITE, 20, IN_THREADS),
    },
    { id: "77", name: "za", permissions: "0", tags: { bot_id: BOT } },
    { id: "78", name: "Tim Ops", permissions: "0", mentionable: true },
    { id: "79", name: "Diam", permissions: "0" },
  ],
  members: [{ user: ME, roles: ["77"] }],
  emojis: [{ id: "5", name: "kopi" }],
  channels,
  threads: [
    { id: THREAD, name: "Rekap", type: 11, parent_id: "501" },
    { id: POST, name: "Error 500", type: 11, parent_id: "507" },
  ],
};

beforeEach(async () => {
  discord = fakeDiscord();
  stubFetch((call) => {
    const answer = discord.http(call);
    if (answer !== undefined) return answer;
    throw new Error(`Nobody is at ${call.url.href}`);
  });
  await addPerson("OWNER", "maya@shop.test");
  owner = (await signIn("maya@shop.test")).call;
  await owner("PUT", connections.byId("discord"), { values: { token: TOKEN } });
  await until(async () => discord.said.some(({ op }) => op === 2));
  discord.tell("GUILD_CREATE", guild);
  channelId = (
    await prisma.crmChannel.findFirstOrThrow({ where: { type: "DISCORD" } })
  ).id;
  await until(async () => (await tree()).servers.length === 1);
});
afterEach(() => {
  Discord.stopWatching();
  discord.stop();
});

const tree = async () =>
  (await owner<TDiscordTree>("GET", crm.discordTree(channelId))).content;
const allRooms = async () =>
  (await tree()).servers.flatMap(({ categories }) =>
    categories.flatMap((one) => one.channels)
  );
const open = async (room: string) =>
  (await owner<{ id: string }>("POST", crm.discordRoom(channelId, room)))
    .content;
const chats = async () =>
  (await owner<TPage<TCrmConversation>>("GET", crm.conversations)).content
    .entries;
const messages = async (id: string) =>
  (await owner<{ messages: TCrmMessage[] }>("GET", crm.conversationById(id)))
    .content.messages;
const message = (
  author: object,
  content: string,
  more: Record<string, unknown> = {}
) => {
  const at = Number(more.at ?? Date.now());
  return {
    id: numberAt(at, Math.floor(Math.random() * 4_000)),
    type: 0,
    channel_id: "501",
    guild_id: "1",
    author,
    content,
    mentions: [],
    timestamp: new Date(at).toISOString(),
    ...more,
  };
};
const heard = (id: string) =>
  until(() =>
    prisma.crmMessage.findUnique({
      where: { externalMessageId: `discord:${BOT}:${id}` },
    })
  );
const hear = async (...from: Parameters<typeof message>) => {
  const one = message(...from);
  discord.tell("MESSAGE_CREATE", one);
  return { ...(await heard(one.id)), number: one.id };
};

describe("what is in a server", () => {
  test("channels are under their category, in order, as far as the bot sees", async () => {
    const [server] = (await tree()).servers;
    expect(server).toMatchObject({
      name: "Senja API",
      emojis: [{ id: "5", name: "kopi", isAnimated: false }],
    });
    expect(
      server?.categories.map(({ name, channels: inside }) => [
        name,
        inside.map((one) => [one.name, one.kind, one.canWrite]),
      ])
    ).toEqual([
      [null, [["bantuan", "forum", true]]],
      ["Info", [["pengumuman", "announcement", false]]],
      [
        "Agents",
        [
          ["commands", "text", true],
          ["general", "text", true],
          ["Rapat", "voice", true],
        ],
      ],
    ]);
    const forum = (await allRooms()).find(({ id }) => id === "507");
    expect(forum).toMatchObject({
      needsTag: true,
      tags: [{ id: "1", name: "Bug", emoji: "🐛" }],
      threads: [{ id: POST, name: "Error 500", chatId: null }],
    });
  });

  test("it changes as the server does", async () => {
    discord.tell("CHANNEL_CREATE", {
      id: "508",
      guild_id: "1",
      name: "baru",
      type: 0,
      parent_id: "10",
    });
    await until(async () =>
      (await allRooms()).some(({ name }) => name === "baru")
    );
    // A thread that goes to sleep leaves the list, a role can shut the bot out.
    discord.tell("THREAD_UPDATE", {
      id: THREAD,
      guild_id: "1",
      name: "Rekap",
      type: 11,
      parent_id: "501",
      thread_metadata: { archived: true },
    });
    discord.tell("GUILD_ROLE_UPDATE", {
      guild_id: "1",
      role: { id: "1", name: "@everyone", permissions: bit(SEE) },
    });
    await until(async () => (await allRooms()).every((one) => !one.canWrite));
    const general = (await allRooms()).find(({ id }) => id === "501");
    expect(general?.threads).toEqual([]);
    discord.tell("GUILD_DELETE", { id: "1" });
    await until(async () => (await tree()).servers.length === 0);
  });

  test("with channels switched off there is none", async () => {
    await owner("PUT", crm.channelTakes(channelId), { groups: false });
    expect((await tree()).servers).toEqual([]);
  });
});

describe("opening a channel", () => {
  test("shows what was said before, and calls nobody", async () => {
    const at = Date.now() - 48 * 3_600_000;
    discord.missed.set("501", [
      message(SARI, "pagi", { at }),
      message(ME, "Laporan hari ini", { at: at + 1_000 }),
      message(GITHUB, "", {
        at: at + 2_000,
        webhook_id: "9",
        embeds: [{ type: "rich", title: "2 new commits" }],
      }),
    ]);
    const { id } = await open("501");
    expect(
      (await messages(id)).map((one) => [
        one.sender,
        one.authorName,
        one.content,
        one.discord?.isBot ?? false,
      ])
    ).toEqual([
      ["USER", "Sari", "pagi", false],
      ["AGENT", "za", "Laporan hari ini", false],
      ["USER", "github", "", true],
    ]);
    const [chat] = await chats();
    expect(chat).toMatchObject({ id, unreadCount: 0, status: "AGENT_HANDLED" });
    // The same chat the next time, and in the list.
    expect((await open("501")).id).toBe(id);
    const general = (await allRooms()).find((one) => one.id === "501");
    expect(general?.chatId).toBe(id);
  });

  test("what was thrown away here stays away", async () => {
    discord.missed.set("501", [
      message(SARI, "lama", { at: Date.now() - 9e6 }),
    ]);
    const { id } = await open("501");
    expect(await messages(id)).toHaveLength(1);
    await owner("POST", crm.conversationReset(id));
    const rooms = await import("$modules/crm/discord-rooms.service");
    rooms.forgetReads();
    await open("501");
    expect(await messages(id)).toHaveLength(0);
  });

  test("a thread begins with the message it was started on, which is no news", async () => {
    const start = message(SARI, "<@9001> ada bug", {
      at: Date.now() - 120_000,
    });
    const first = message(SARI, "", {
      type: 21,
      channel_id: THREAD,
      referenced_message: start,
    });
    discord.tell("MESSAGE_CREATE", first);
    await hear(SARI, "halo");
    expect((await chats()).map(({ externalId }) => externalId)).toEqual([
      "501",
    ]);
    discord.missed.set(THREAD, [first]);
    const { id } = await open(THREAD);
    expect(await messages(id)).toMatchObject([
      { content: "@za ada bug", authorName: "Sari" },
    ]);
  });

  test("one the bot does not see is not there", async () => {
    for (const room of ["505", "506", "10", "507", "999"]) {
      const { status } = await owner("POST", crm.discordRoom(channelId, room));
      expect([room, status]).toEqual([room, 404]);
    }
  });
});

describe("what programs say", () => {
  test("as our bot, from another system: it is ours, and in the chat", async () => {
    const asked = await hear(SARI, "rekap dong");
    const said = await hear(ME, "Omzet **Rp 7 juta**", {
      type: 20,
      webhook_id: "7001",
      embeds: [
        {
          type: "rich",
          title: "Rekap",
          url: "https://x.test/r",
          description: "Untuk <@31>",
          color: 0x5865f2,
          fields: [{ name: "Retur", value: "4", inline: true }],
        },
        { type: "link", title: "a preview" },
      ],
      components: [
        {
          type: 1,
          components: [
            { type: 2, label: "Buka", url: "https://x.test/r" },
            { type: 2, label: "Detail", custom_id: "d" },
          ],
        },
      ],
    });
    expect(said).toMatchObject({
      conversationId: asked.conversationId,
      sender: "AGENT",
      senderUserId: null,
      authorName: "za",
      deliveryStatus: "SENT",
      content: "Omzet **Rp 7 juta**",
      native: {
        type: "cards",
        cards: [
          {
            title: "Rekap",
            url: "https://x.test/r",
            text: "Untuk @Sari",
            colour: "#5865f2",
            fields: [{ name: "Retur", text: "4", isShort: true }],
          },
        ],
        buttons: [
          { label: "Buka", url: "https://x.test/r" },
          { label: "Detail", url: null },
        ],
      },
    });
    // Nobody on the team has read what Sari asked.
    expect((await chats())[0]?.unreadCount).toBe(1);

    // Another program changes what it said.
    discord.tell("MESSAGE_UPDATE", {
      ...message(ME, "Omzet Rp 8 juta"),
      id: said.number,
      edited_timestamp: new Date().toISOString(),
    });
    await until(async () =>
      (await messages(asked.conversationId)).some(
        ({ content, editedAt }) => content === "Omzet Rp 8 juta" && editedAt
      )
    );
  });

  test("an answer to a command that takes a while comes when it is there", async () => {
    await hear(SARI, "halo");
    const thinking = message(ME, "", { type: 20, flags: 1 << 7 });
    discord.tell("MESSAGE_CREATE", thinking);
    discord.tell("MESSAGE_UPDATE", { ...thinking, content: "Ini jawabannya" });
    expect((await heard(thinking.id)).content).toBe("Ini jawabannya");
  });

  test("as our bot in private, also when it is the first to write", async () => {
    const said = await hear(ME, "Pesanan kamu dikirim", {
      guild_id: undefined,
      channel_id: "699",
    });
    const [chat] = await chats();
    expect(chat).toMatchObject({
      id: said.conversationId,
      contact: { discordUsername: "x", isGroup: false },
      unreadCount: 0,
    });
  });

  test("other programs are heard where a chat is, and wait for nobody", async () => {
    discord.tell("MESSAGE_CREATE", message(GITHUB, "push"));
    await hear(SARI, "halo", { channel_id: "502" });
    expect(await chats()).toHaveLength(1);
    const one = await hear(GITHUB, "push", { channel_id: "502" });
    expect(one.discord).toEqual({ isBot: true });
    const all = await chats();
    expect(all).toHaveLength(1);
    expect(all[0]?.unreadCount).toBe(1);
  });
});

describe("tagging", () => {
  const send = (id: string, data: object) =>
    owner<TCrmMessage>("POST", crm.conversationMessages(id), data);
  const last = () =>
    discord.asked.findLast(({ at }) => /^(POST|PATCH) .*\/messages/.test(at))
      ?.body as Record<string, unknown>;

  test("whom someone picked is told, and a name that just stands there is not", async () => {
    const { id } = await open("501");
    const mentions = [
      { kind: "person", id: "31", text: "@Sari" },
      { kind: "role", id: "78", text: "@Tim Ops" },
      { kind: "room", id: "502", text: "#commands" },
      { kind: "emoji", id: "5", text: ":kopi:" },
    ];
    const text = "@Sari dan @Tim Ops cek #commands :kopi: bukan @Sarinah";
    const sent = await send(id, { content: text, mentions });
    expect(sent.content).toMatchObject({
      content: text,
      discord: { mentions },
    });
    expect(last()).toMatchObject({
      content: "<@31> dan <@&78> cek <#502> <:kopi:5> bukan @Sarinah",
      allowed_mentions: { parse: [], users: ["31"], roles: ["78"] },
    });
    // A channel belongs to everyone in it.
    expect((await chats())[0]?.assignedTo).toBeNull();
    await owner("PATCH", crm.conversationMessage(id, sent.content.id), {
      content: "@Sari aja",
    });
    expect(last()).toMatchObject({
      content: "<@31> aja",
      allowed_mentions: { users: ["31"] },
    });
    await send(id, { content: "@everyone halo" });
    expect(last()).toMatchObject({
      content: "@everyone halo",
      allowed_mentions: { parse: [], users: [], roles: [] },
    });
  });

  test("what others tag can be read, and is known for what it is", async () => {
    const one = await hear(SARI, "<@&78> lihat <#502> <a:joget:9>");
    expect(one.content).toBe("@Tim Ops lihat #commands :joget:");
    expect(one.discord).toEqual({
      mentions: [
        { kind: "role", id: "78", text: "@Tim Ops" },
        { kind: "room", id: "502", text: "#commands" },
        { kind: "emoji", id: "9", text: ":joget:", isAnimated: true },
      ],
    });
  });

  test("people, programs and roles are found by name", async () => {
    discord.members.push(
      { nick: "Sari", user: SARI },
      { nick: "Sarah bot", user: { ...GITHUB, id: "52" } }
    );
    const found = async (query: string) =>
      (
        await owner<TDiscordTaggable[]>(
          "GET",
          `${crm.discordPeople(channelId, "501")}?query=${query}`
        )
      ).content.map(({ kind, name, isBot }) => [kind, name, isBot]);
    expect(await found("Sar")).toEqual([
      ["person", "Sari", false],
      ["person", "Sarah bot", true],
    ]);
    // Without a name only who can be told: "Diam" may not be tagged.
    expect(await found("")).toEqual([["role", "Tim Ops", false]]);
  });
});

describe("posts and threads", () => {
  test("a forum lists its posts, those asleep as well", async () => {
    discord.files.set(POST, { author: SARI, content: "Waktu login" });
    discord.asleep.push({
      id: numberAt(Date.now() - 9e8),
      name: "Lama",
      type: 11,
      parent_id: "507",
      applied_tags: ["1"],
      thread_metadata: { archived: true },
    });
    const { content } = await owner<TDiscordPosts>(
      "GET",
      crm.discordThreads(channelId, "507")
    );
    expect(content.posts).toMatchObject([
      { id: POST, name: "Error 500", author: "Sari", text: "Waktu login" },
      { name: "Lama", tags: ["1"], isClosed: true },
    ]);
    expect(content.before).toBeNull();
  });

  test("a new post is a chat, begun by who wrote it", async () => {
    const at = crm.discordThreads(channelId, "507");
    const post = { name: "Tidak bisa bayar", content: "Sejak pagi" };
    expect((await owner("POST", at, post)).status).toBe(422);
    const made = await owner<{ id: string }>("POST", at, {
      ...post,
      tags: ["1"],
    });
    expect(made.status).toBe(201);
    const [first] = await messages(made.content.id);
    expect(first).toMatchObject({ content: "Sejak pagi", sender: "AGENT" });
    expect(first?.senderUserId).toBeTruthy();
    const forum = (await allRooms()).find(({ id }) => id === "507");
    expect(forum?.threads.map(({ name }) => name)).toContain(post.name);
  });

  test("a thread is started on a message", async () => {
    const one = await hear(SARI, "ada bug");
    const made = await owner<{ id: string }>(
      "POST",
      crm.discordThreads(channelId, "501"),
      { name: "Bug bayar", messageId: one.id }
    );
    expect(made.status).toBe(201);
    expect(discord.asked.map(({ at }) => at)).toContain(
      `POST /channels/501/messages/${one.number}/threads`
    );
    const all = await chats();
    expect(all.map(({ contact }) => contact?.name)).toContain(
      "Bug bayar · Senja API"
    );
  });
});

test("whoever works in another channel has none of it", async () => {
  await addPerson("AGENT", "budi@shop.test");
  await prisma.teamRole.update({
    where: { id: "AGENT" },
    data: { allChannels: false },
  });
  const { call } = await signIn("budi@shop.test");
  for (const path of [
    crm.discordTree(channelId),
    crm.discordThreads(channelId, "507"),
    crm.discordPeople(channelId, "501"),
  ]) {
    expect((await call("GET", path)).status).toBe(404);
  }
  const { status } = await call("POST", crm.discordRoom(channelId, "501"));
  expect(status).toBe(404);
});

describe("a role to which a part of it is closed", () => {
  const AGUS = "agus@shop.test";
  let agent: ReturnType<typeof as>;
  let roleId: string;
  let agentId: string;
  const say = (
    channel: string,
    content: string,
    guildId: string | null = "1"
  ) =>
    discord.tell("MESSAGE_CREATE", {
      id: numberAt(Date.now(), Math.floor(Math.random() * 4_000_000)),
      channel_id: channel,
      ...(guildId ? { guild_id: guildId } : {}),
      author: SARI,
      content,
      type: 0,
      timestamp: new Date().toISOString(),
      mentions: [],
      attachments: [],
      embeds: [],
    });
  const close = (closed: string[]) =>
    owner("PATCH", team.roleById(roleId), { closed });
  const roomsOf = async (call = agent) =>
    (
      await call<TDiscordTree>("GET", crm.discordTree(channelId))
    ).content.servers.flatMap(({ categories }) =>
      categories.flatMap((one) => one.channels.map(({ id }) => id))
    );
  const titles = async (call = agent) =>
    (
      await call<TPage<TCrmConversation>>("GET", crm.conversations)
    ).content.entries
      .map(({ externalId }) => externalId)
      .toSorted();

  beforeEach(async () => {
    const role = await owner<{ id: string }>("POST", team.roles, {
      name: "Discord",
      access: { inbox: "edit", contacts: "edit" },
      channels: [channelId],
      closed: [],
    });
    expect(role.status).toBe(201);
    roleId = role.content.id;
    const added = await owner<{ id: string }>("POST", team.list, {
      fullName: "Agus",
      email: AGUS,
      role: roleId,
      password: PASSWORD,
    });
    agentId = added.content.id;
    agent = (await signIn(AGUS)).call;
    say("501", "di general");
    say("504", "di pengumuman");
    say(THREAD, "di thread");
    await until(async () => (await titles(owner)).length === 3);
  });

  test("leaves out a category, with its channels, threads and chats", async () => {
    expect(await titles()).toHaveLength(3);
    expect((await close(["20"])).status).toBe(200);
    expect(await roomsOf()).toEqual(["507", "504"]);
    expect(await titles()).toEqual(["504"]);
    expect(await titles(owner)).toHaveLength(3);
    // By its number it is not there either: not to read, nor to open or write in.
    const shut = await prisma.crmConversation.findFirstOrThrow({
      where: { externalId: "501" },
    });
    for (const [method, path, body] of [
      ["GET", crm.conversationById(shut.id), undefined],
      ["POST", crm.conversationMessages(shut.id), { content: "x" }],
      ["POST", crm.discordRoom(channelId, "501"), undefined],
      ["POST", crm.discordRoom(channelId, THREAD), undefined],
      ["POST", crm.discordRoom(channelId, "502"), undefined],
    ] as const) {
      expect([path, (await agent(method, path, body)).status]).toEqual([
        path,
        404,
      ]);
    }
    const unread = async (call: typeof agent) =>
      Object.values(
        (await call<TCrmConversationCounts>("GET", crm.conversationCounts))
          .content.accounts
      ).reduce((sum, { unread: n }) => sum + n, 0);
    expect([await unread(owner), await unread(agent)]).toEqual([3, 1]);
  });

  test("a channel alone, or the whole server, and what comes later", async () => {
    await close(["501"]);
    expect(await titles()).toEqual(["504"]);
    expect(await roomsOf()).not.toContain("501");
    expect(await roomsOf()).toContain("502");
    await close(["1"]);
    expect(await roomsOf()).toEqual([]);
    expect(await titles()).toEqual([]);
    await close(["20"]);
    discord.tell("CHANNEL_CREATE", {
      id: "508",
      guild_id: "1",
      name: "baru",
      type: 0,
      parent_id: "20",
    });
    say("508", "halo");
    await until(async () => (await titles(owner)).length === 4);
    expect(await titles()).toEqual(["504"]);
  });

  test("goes along when a channel is moved to another category", async () => {
    await close(["20"]);
    discord.tell("CHANNEL_UPDATE", {
      id: "504",
      guild_id: "1",
      name: "pengumuman",
      type: 5,
      parent_id: "20",
    });
    await until(async () => (await titles()).length === 0);
    discord.tell("CHANNEL_UPDATE", {
      id: "501",
      guild_id: "1",
      name: "general",
      type: 0,
      parent_id: "10",
    });
    // Its thread went along.
    await until(async () => (await titles()).length === 2);
    expect(await titles()).toEqual(["501", THREAD].toSorted());
  });

  test("private chats can be closed as well", async () => {
    say("900", "psst", null);
    await until(async () => (await titles(owner)).length === 4);
    expect(await titles()).toHaveLength(4);
    await close([dmsOf(channelId)]);
    expect(await titles()).toHaveLength(3);
    const people = async (call = agent) =>
      (await call<TPage<{ name: string }>>("GET", crm.contacts)).content.entries
        .length;
    expect([await people(owner), await people()]).toEqual([1, 0]);
  });

  test("what nobody can place is closed, to be sure", async () => {
    await prisma.crmConversation.updateMany({
      where: { externalId: "504" },
      data: { within: ["?"] },
    });
    expect(await titles()).toHaveLength(3);
    await close(["507"]);
    expect(await titles()).toHaveLength(2);
  });

  test("takes back what they held there, and keeps it from them", async () => {
    const chat = await prisma.crmConversation.findFirstOrThrow({
      where: { externalId: "501" },
    });
    await prisma.crmConversation.update({
      where: { id: chat.id },
      data: { assignedTo: agentId },
    });
    await close(["20"]);
    const { assignedTo } = await prisma.crmConversation.findUniqueOrThrow({
      where: { id: chat.id },
    });
    expect(assignedTo).toBeNull();
    const given = await owner("PATCH", crm.conversationStatus(chat.id), {
      status: "AGENT_HANDLED",
      assignedTo: agentId,
    });
    expect(given.status).toBe(422);
  });

  test("nobody hands out more than that", async () => {
    await owner("PATCH", team.roleById(roleId), {
      access: { team: "edit" },
      closed: ["20"],
    });
    const wider = await owner<{ id: string }>("POST", team.roles, {
      name: "Wider",
      access: { inbox: "view" },
      channels: [channelId],
    });
    const someone = { fullName: "Dewi", password: PASSWORD };
    const tries = [
      ["a@shop.test", wider.content.id, 403],
      ["b@shop.test", roleId, 201],
    ] as const;
    for (const [email, role, status] of tries) {
      const made = await agent("POST", team.list, { ...someone, email, role });
      expect([email, made.status]).toEqual([email, status]);
    }
  });

  test("a role without a channel is refused, and the owner has all", async () => {
    const none = await owner("PATCH", team.roleById(roleId), { channels: [] });
    expect(none.status).toBe(400);
    const gone = await owner("PATCH", team.roleById(roleId), {
      channels: ["gone"],
    });
    expect(gone.status).toBe(422);
    expect(
      (await owner("PATCH", team.roleById("OWNER"), { closed: ["1"] })).status
    ).toBe(422);
  });
});

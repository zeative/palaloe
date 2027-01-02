import { beforeEach, describe, expect, test } from "bun:test";
import {
  apiUrl,
  dmsOf,
  groupsOf,
  oneChat,
  type TCrmConversation,
  type TCrmConversationCounts,
  type TPage,
} from "@palaloe/contracts";
import { touchConversation } from "$modules/crm/webhook.service";
import { prisma } from "$pkg/prisma";
import {
  addPerson,
  type as,
  receiveWhatsapp,
  signIn,
  useDatabase,
} from "./harness";

/** A role to which some chats of a WhatsApp number are closed. */

useDatabase();

const { crm, team } = apiUrl;
type TCaller = ReturnType<typeof as>;

let owner: TCaller;
let agent: TCaller;
let agentId: string;
let channelId: string;
/** By whom they are with: Sari, Budi, and a group. */
let chats: Record<string, string>;

const group = async (name: string) => {
  const contact = await prisma.crmContact.create({
    data: { id: `c-${name}`, name, category: "WHATSAPP", isGroup: true },
  });
  const { conversation } = await touchConversation({
    channelId,
    platform: "WHATSAPP",
    contactId: contact.id,
    externalId: `${name}@g.us`,
    at: new Date(),
    sender: "USER",
  });
  return conversation.id;
};
const chatWith = async (noWhatsapp: string) =>
  prisma.crmConversation.findFirstOrThrow({
    where: { contact: { noWhatsapp } },
  });

beforeEach(async () => {
  await addPerson("OWNER", "maya@shop.test");
  owner = (await signIn("maya@shop.test")).call;
  agentId = (await addPerson("AGENT", "agus@shop.test")).id;
  agent = (await signIn("agus@shop.test")).call;
  await receiveWhatsapp({ from: "6281234567890", text: "Halo", name: "Sari" });
  await receiveWhatsapp({ from: "6281234567891", text: "Hai", name: "Budi" });
  const sari = await chatWith("6281234567890");
  const budi = await chatWith("6281234567891");
  channelId = sari.channelId;
  chats = { sari: sari.id, budi: budi.id, dev: await group("Dev") };
});

const close = async (closed: string[]) => {
  const { status } = await owner("PATCH", team.roleById("AGENT"), { closed });
  expect(status).toBe(200);
};
const list = async (call: TCaller, query = "") =>
  (
    await call<TPage<TCrmConversation>>("GET", `${crm.conversations}?${query}`)
  ).content.entries
    .map(({ contact }) => contact?.name)
    .toSorted();

describe("closing chats to a role", () => {
  test("one alone is gone for them, and for nobody else", async () => {
    expect(await list(agent)).toEqual(["Budi", "Dev", "Sari"]);
    await close([oneChat(chats.budi as string)]);
    expect(await list(agent)).toEqual(["Dev", "Sari"]);
    expect(await list(owner)).toEqual(["Budi", "Dev", "Sari"]);
    const { contactId } = await chatWith("6281234567891");
    for (const [method, path, body] of [
      ["GET", crm.conversationById(chats.budi as string), undefined],
      [
        "POST",
        crm.conversationMessages(chats.budi as string),
        { content: "x" },
      ],
      ["GET", crm.contactById(contactId), undefined],
      ["GET", crm.contactTimeline(contactId), undefined],
      ["POST", crm.contactChat(contactId), {}],
    ] as const) {
      const { status } = await agent(method, path, body);
      expect([path, status]).toEqual([path, 404]);
    }
    const people = await agent<TPage<{ name: string }>>("GET", crm.contacts);
    expect(people.content.entries.map(({ name }) => name)).toEqual(["Sari"]);
    const { content } = await agent<TCrmConversationCounts>(
      "GET",
      crm.conversationCounts
    );
    expect(content.accounts[channelId]?.unread).toBe(1);
  });

  test("all groups, or all private chats, with those to come", async () => {
    await close([groupsOf(channelId)]);
    await group("Gudang");
    expect(await list(agent)).toEqual(["Budi", "Sari"]);
    await close([dmsOf(channelId)]);
    await receiveWhatsapp({
      from: "6281234567892",
      text: "Baru",
      name: "Citra",
    });
    expect(await list(agent)).toEqual(["Dev", "Gudang"]);
    expect(await list(owner)).toHaveLength(5);
  });

  test("what they were answering goes back to the others", async () => {
    await prisma.crmConversation.updateMany({ data: { assignedTo: agentId } });
    await close([oneChat(chats.sari as string)]);
    const held = await prisma.crmConversation.findMany({
      where: { assignedTo: agentId },
      select: { id: true },
    });
    expect(held.map(({ id }) => id).toSorted()).toEqual(
      [chats.budi, chats.dev].toSorted() as string[]
    );
    const given = await owner(
      "PATCH",
      crm.conversationStatus(chats.sari as string),
      { status: "AGENT_HANDLED", assignedTo: agentId }
    );
    expect(given.status).toBe(422);
  });

  test("the role's page can ask which those are", async () => {
    await close([oneChat(chats.budi as string), groupsOf(channelId)]);
    const shut = `channelId=${channelId}&closedTo=AGENT`;
    expect(await list(owner, shut)).toEqual(["Budi"]);
    expect(await list(owner, `${shut}&kind=groups`)).toEqual([]);
    expect(await list(owner, "closedTo=VIEWER")).toEqual([]);
    // And that is no way around it.
    expect(await list(agent, shut)).toEqual([]);
  });

  test("a chat on Discord nobody can place has nothing to do with it", async () => {
    await prisma.crmConversation.update({
      where: { id: chats.dev },
      data: { within: ["?"] },
    });
    await close([oneChat(chats.budi as string)]);
    expect(await list(agent)).toEqual(["Dev", "Sari"]);
    await close(["12345"]);
    expect(await list(agent)).toEqual(["Budi", "Sari"]);
  });
});

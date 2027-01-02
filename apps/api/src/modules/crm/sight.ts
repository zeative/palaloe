import { apiPaths } from "@palaloe/contracts";
import { Prisma } from "$generated/prisma/client/client";
import { channelsOf, closedOf } from "$modules/auth/sessions";
import { requestContext } from "$pkg/logger";
import { prisma } from "$pkg/prisma";

/**
 * Someone on the team can work in some of the shop's accounts only: one WhatsApp
 * number, say, and the Instagram. Then the rest is not there for them: its chats, who
 * is in those, and what goes with them. Every list they get asks here, and `guard`
 * (crm.access.ts) asks `reaches` about whatever they name by its id.
 *
 * It is known of the request alone. What goes on without one, and the company's own
 * systems, see everything.
 */

/** On a chat of Discord as long as nobody knows where it is. */
export const NOWHERE = "?";
/**
 * What is not to be seen of these. Whoever something of a server is closed to does not
 * see a chat either that may be in it.
 */
export const shutWith = (shut: string[]): string[] =>
  shut.some((one) => /^\d/.test(one)) ? [...shut, NOWHERE] : shut;

/** What whoever asks may not see of the accounts they work in, as it is on `within`. */
export const closed = (): string[] => requestContext.getStore()?.closed ?? [];
/** Whether something that is in all of these is closed to them. */
export const isClosed = (within: readonly (string | null)[]): boolean =>
  within.some((one) => one !== null && closed().includes(one));

/** The accounts whoever asks works in; null for every one there is. */
export const accounts = (): string[] | null =>
  requestContext.getStore()?.channels ?? null;
const asker = () => requestContext.getStore()?.who?.id ?? "";

export const seesAccount = (channelId: string): boolean =>
  accounts()?.includes(channelId) ?? true;

/** Whether there is anything they do not see. */
export const isLimited = () => accounts() !== null || closed().length > 0;

/** Of what belongs to an account: campaigns, templates. For chats there is `ofChats`. */
export function ofAccounts(): { channelId?: { in: string[] } } {
  const mine = accounts();
  return mine ? { channelId: { in: mine } } : {};
}

/** Of chats some can be closed as well: a category of a server, the groups, or one. */
export const ofChats = (): Prisma.CrmConversationWhereInput =>
  chatsOf(accounts(), closed());
/** The chats someone sees who works in these, and to whom that is closed. */
export const chatsOf = (
  channels: string[] | null,
  shut: string[]
): Prisma.CrmConversationWhereInput => ({
  ...(channels ? { channelId: { in: channels } } : {}),
  ...(shut.length > 0 ? { NOT: { within: { hasSome: shutWith(shut) } } } : {}),
});

/** Whoever wrote there, and whom they look after themselves. */
export const people = (): Prisma.CrmContactWhereInput =>
  isLimited()
    ? {
        OR: [
          { conversations: { some: ofChats() } },
          { ownerId: asker() },
          // With nothing but places closed, who wrote nowhere is for them as well.
          ...(accounts() ? [] : [{ conversations: { none: {} } }]),
        ],
      }
    : {};

/** With someone they see, or theirs. One with nobody is the whole shop's. */
export const deals = (): Prisma.CrmDealWhereInput =>
  isLimited()
    ? { OR: [{ contactId: null }, { ownerId: asker() }, { contact: people() }] }
    : {};

export const tasks = (): Prisma.CrmTaskWhereInput =>
  isLimited()
    ? {
        OR: [
          { contactId: null, dealId: null },
          { assignedTo: asker() },
          { createdBy: asker() },
          { contact: people() },
          { contactId: null, deal: deals() },
        ],
      }
    : {};

/** The same for a question in SQL, where `chat` is the table of chats. */
export function andOfChats(chat: string): Prisma.Sql {
  const mine = accounts();
  const shut = closed();
  const of = Prisma.raw(chat);
  return Prisma.sql`${
    mine ? Prisma.sql`AND ${of}."channelId" = ANY(${mine})` : Prisma.empty
  } ${
    shut.length > 0
      ? Prisma.sql`AND NOT ${of}."within" && ${shutWith(shut)}::text[]`
      : Prisma.empty
  }`;
}

/** Whoever somebody made has to stay in sight for them. */
export const ownerOfNew = <T extends string | null | undefined>(owner: T) =>
  owner ?? (accounts() ? asker() : owner);

/** Whether this chat can be given to them. */
export async function sees(userId: string, conversationId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { teamRole: true },
  });
  return (
    !!user &&
    some(
      await prisma.crmConversation.count({
        where: {
          AND: [
            { id: conversationId },
            chatsOf(channelsOf(user), closedOf(user)),
          ],
        },
      })
    )
  );
}

/** What someone cannot open any more goes back to everyone who can. */
export const giveBack = (
  userId: string,
  { channels, closed: shut }: { channels: string[] | null; closed: string[] }
) =>
  channels === null && shut.length === 0
    ? null
    : prisma.crmConversation.updateMany({
        where: { assignedTo: userId, NOT: chatsOf(channels, shut) },
        data: { assignedTo: null },
      });

// --- One thing, by its id ------------------------------------------------------------

const some = (count: number) => count > 0;
const contact = async (id: string) =>
  some(await prisma.crmContact.count({ where: { AND: [{ id }, people()] } }));
const deal = async (id: string) =>
  some(await prisma.crmDeal.count({ where: { AND: [{ id }, deals()] } }));
const chat = async (id: string) =>
  some(
    await prisma.crmConversation.count({ where: { AND: [{ id }, ofChats()] } })
  );

/** Which of them is a live one is for the calls to say (calls.service.ts). */
let chatOfCall: (id: string) => string | null = () => null;
export function whenAskedOfCalls(find: typeof chatOfCall) {
  chatOfCall = find;
}

/** Which of these chats are there for whoever asks. */
export async function seenOf(ids: string[]): Promise<Set<string>> {
  if (!isLimited() || ids.length === 0) return new Set(ids);
  const rows = await prisma.crmConversation.findMany({
    where: { AND: [{ id: { in: ids } }, ofChats()] },
    select: { id: true },
  });
  return new Set(rows.map(({ id }) => id));
}

async function note(id: string) {
  const row = await prisma.crmNote.findUnique({
    where: { id },
    select: { contactId: true, dealId: true },
  });
  if (row?.dealId) return deal(row.dealId);
  return !row?.contactId || contact(row.contactId);
}

const REACHES = {
  contact,
  deal,
  chat,
  note,
  task: async (id: string) =>
    some(await prisma.crmTask.count({ where: { AND: [{ id }, tasks()] } })),
  message: async (id: string) =>
    some(
      await prisma.crmMessage.count({
        where: { id, conversation: ofChats() },
      })
    ),
  template: async (id: string) =>
    some(await prisma.crmTemplate.count({ where: { id, ...ofAccounts() } })),
  campaign: async (id: string) =>
    some(await prisma.crmBroadcast.count({ where: { id, ...ofAccounts() } })),
  account: async (id: string) => seesAccount(id),
  // One that is over is nobody's, and says so itself.
  call: async (id: string) => {
    const of = chatOfCall(id);
    return of === null || chat(of);
  },
} satisfies Record<string, (id: string) => Promise<boolean>>;
export type TThing = keyof typeof REACHES;

/** Whether it is there for whoever asks. */
export const reaches = async (thing: TThing, id: string): Promise<boolean> =>
  !isLimited() || REACHES[thing](id);

/** The same of several at once, as a form names them; what it leaves out is fine. */
export async function reachesAll(
  named: Partial<Record<TThing, string | null>>
): Promise<boolean> {
  for (const [thing, id] of Object.entries(named)) {
    if (id && !(await reaches(thing as TThing, id))) return false;
  }
  return true;
}

const { crm } = apiPaths;
/**
 * What the id in a path is of, by what the path begins with. `null`: of the whole shop,
 * whichever account it came by.
 */
const THINGS: Record<string, TThing | null> = {
  [crm.contacts]: "contact",
  [crm.conversations]: "chat",
  "/messages": "message",
  [crm.deals]: "deal",
  [crm.tasks]: "task",
  "/notes": "note",
  [crm.calls]: "call",
  [crm.channels]: "account",
  "/marketplace/shops": "account",
  [crm.templates]: "template",
  [crm.broadcasts]: "campaign",
  [crm.companies]: null,
  [crm.dealStages]: null,
  [crm.fields]: null,
  [crm.stages]: null,
  [crm.tags]: null,
  [crm.detectors]: null,
  [crm.automations]: null,
  [crm.snippets]: null,
  [crm.aiAgents]: null,
  [crm.ownTools]: null,
  [crm.mcpServers]: null,
  [crm.aiProviders]: null,
  [crm.knowledge]: null,
  // A face, and a file under a name nobody can guess.
  "/group-members": null,
  // A little picture of a server's own.
  "/discord-emojis": null,
  "/files": null,
};

/** Undefined when nobody said: a test holds every path to this list. */
export const thingAt = (pattern: string): TThing | null | undefined =>
  THINGS[pattern.slice(0, pattern.indexOf("/:"))];

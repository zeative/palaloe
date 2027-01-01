import { apiPaths } from "@palaloe/contracts";
import { Prisma } from "$generated/prisma/client/client";
import { channelsOf } from "$modules/auth/sessions";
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

/** The accounts whoever asks works in; null for every one there is. */
export const accounts = (): string[] | null =>
  requestContext.getStore()?.channels ?? null;
const asker = () => requestContext.getStore()?.who?.id ?? "";

export const seesAccount = (channelId: string): boolean =>
  accounts()?.includes(channelId) ?? true;

/** Of what belongs to an account: chats, campaigns, templates. */
export function ofAccounts(): { channelId?: { in: string[] } } {
  const mine = accounts();
  return mine ? { channelId: { in: mine } } : {};
}

/** Whoever wrote there, and whom they look after themselves. */
export const people = (): Prisma.CrmContactWhereInput =>
  accounts()
    ? { OR: [{ conversations: { some: ofAccounts() } }, { ownerId: asker() }] }
    : {};

/** With someone they see, or theirs. One with nobody is the whole shop's. */
export const deals = (): Prisma.CrmDealWhereInput =>
  accounts()
    ? { OR: [{ contactId: null }, { ownerId: asker() }, { contact: people() }] }
    : {};

export const tasks = (): Prisma.CrmTaskWhereInput =>
  accounts()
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
export function andOfAccounts(chat: string): Prisma.Sql {
  const mine = accounts();
  return mine
    ? Prisma.sql`AND ${Prisma.raw(chat)}."channelId" = ANY(${mine})`
    : Prisma.empty;
}

/** Whoever somebody made has to stay in sight for them. */
export const ownerOfNew = <T extends string | null | undefined>(owner: T) =>
  owner ?? (accounts() ? asker() : owner);

/** Whether a chat of this account can be given to them. */
export async function worksIn(userId: string, channelId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { role: true, allChannels: true, channelIds: true },
  });
  return !!user && (channelsOf(user)?.includes(channelId) ?? true);
}

// --- One thing, by its id ------------------------------------------------------------

const some = (count: number) => count > 0;
const contact = async (id: string) =>
  some(await prisma.crmContact.count({ where: { AND: [{ id }, people()] } }));
const deal = async (id: string) =>
  some(await prisma.crmDeal.count({ where: { AND: [{ id }, deals()] } }));
const chat = async (id: string) =>
  some(await prisma.crmConversation.count({ where: { id, ...ofAccounts() } }));

/** Which of them is a live one is for the calls to say (calls.service.ts). */
let accountOfCall: (id: string) => string | null = () => null;
export function whenAskedOfCalls(find: typeof accountOfCall) {
  accountOfCall = find;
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
        where: { id, conversation: ofAccounts() },
      })
    ),
  template: async (id: string) =>
    some(await prisma.crmTemplate.count({ where: { id, ...ofAccounts() } })),
  campaign: async (id: string) =>
    some(await prisma.crmBroadcast.count({ where: { id, ...ofAccounts() } })),
  account: async (id: string) => seesAccount(id),
  // One that is over is nobody's, and says so itself.
  call: async (id: string) => {
    const account = accountOfCall(id);
    return account === null || seesAccount(account);
  },
} satisfies Record<string, (id: string) => Promise<boolean>>;
export type TThing = keyof typeof REACHES;

/** Whether it is there for whoever asks. */
export const reaches = async (thing: TThing, id: string): Promise<boolean> =>
  accounts() === null || REACHES[thing](id);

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

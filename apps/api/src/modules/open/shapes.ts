import {
  DEFAULT_CURRENCY,
  isGenuineEmail,
  openChannelOf,
  type TCallRecord,
  type TCrmEmail,
  type TDoer,
  type TFieldSubject,
  type TFieldValues,
  type TOpenCall,
  type TOpenChat,
  type TOpenContact,
  type TOpenDeal,
  type TOpenDoer,
  type TOpenMessage,
  type TOpenTask,
} from "@palaloe/contracts";
import type { Prisma } from "$generated/prisma/client/client";
import { textOf } from "$modules/crm/text-of";
import { prisma } from "$pkg/prisma";

/**
 * What is here, the way the company's own systems see it (contracts, open.ts): the
 * same in the open API, in a webhook and in what a tool is told. Names instead of our
 * ids, and nothing a platform keeps of someone.
 */

const iso = (date: Date) => date.toISOString();
const isoOrNull = (date: Date | null) => date?.toISOString() ?? null;

/** The team's emails, by id. */
async function emailsOf(
  ids: (string | null | undefined)[]
): Promise<(id: string | null | undefined) => string | null> {
  const wanted = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  if (wanted.length === 0) return () => null;
  const people = await prisma.user.findMany({
    where: { id: { in: wanted } },
    select: { id: true, email: true },
  });
  const emails = new Map(people.map(({ id, email }) => [id, email]));
  return (id) => emails.get(id ?? "") ?? null;
}

/** The shop's own fields, by name instead of by id. */
async function namedFields(subject: TFieldSubject) {
  const fields = await prisma.crmField.findMany({
    where: { subject },
    orderBy: { position: "asc" },
    select: { id: true, name: true },
  });
  return (stored: unknown): TOpenContact["fields"] => {
    const values = stored as TFieldValues;
    return Object.fromEntries(
      fields.flatMap(({ id, name }) => {
        const value = values[id];
        return value === undefined ? [] : [[name, value]];
      })
    );
  };
}

// --- Contacts -------------------------------------------------------------------------

const CONTACT = {
  stage: { select: { name: true } },
  company: { select: { name: true } },
} satisfies Prisma.CrmContactInclude;
type TContactRow = Prisma.CrmContactGetPayload<{ include: typeof CONTACT }>;

async function contactsFrom(rows: TContactRow[]): Promise<TOpenContact[]> {
  if (rows.length === 0) return [];
  const emailOf = await emailsOf(rows.map(({ ownerId }) => ownerId));
  const named = await namedFields("contact");
  return rows.map((row) => ({
    id: row.id,
    externalId: row.externalId,
    name: row.name,
    channel: openChannelOf(row.category),
    phone: row.noWhatsapp,
    email: row.email,
    instagram: row.instagramUsername,
    discord: row.discordUsername,
    threads: row.threadsUsername,
    stage: row.stage?.name ?? null,
    tags: row.tags,
    company: row.company?.name ?? null,
    owner: emailOf(row.ownerId),
    fields: named(row.fields),
    createdAt: iso(row.createdAt),
    updatedAt: iso(row.updatedAt),
  }));
}

export const contacts = async (
  query: Pick<
    Prisma.CrmContactFindManyArgs,
    "where" | "orderBy" | "skip" | "take"
  >
) =>
  contactsFrom(
    await prisma.crmContact.findMany({ ...query, include: CONTACT })
  );
/** Null for a group too: that is a chat, and nobody. */
export const contact = async (id: string): Promise<TOpenContact | null> =>
  (await contacts({ where: { id, isGroup: false } }))[0] ?? null;

// --- Chats ----------------------------------------------------------------------------

const CHAT = {
  channel: { select: { id: true, name: true } },
} satisfies Prisma.CrmConversationInclude;

export async function chats(
  query: Pick<
    Prisma.CrmConversationFindManyArgs,
    "where" | "orderBy" | "skip" | "take"
  >
): Promise<TOpenChat[]> {
  const rows = await prisma.crmConversation.findMany({
    ...query,
    include: CHAT,
  });
  const emailOf = await emailsOf(rows.map(({ assignedTo }) => assignedTo));
  return rows.map((row) => ({
    id: row.id,
    contactId: row.contactId,
    channel: openChannelOf(row.platform),
    account: row.channel,
    status:
      row.status === "AI_HANDLED"
        ? "ai"
        : row.status === "RESOLVED"
          ? "ended"
          : "team",
    assignedTo: emailOf(row.assignedTo),
    handedOver:
      row.status === "ESCALATED"
        ? { reason: row.escalationReason, at: isoOrNull(row.escalatedAt) }
        : null,
    lastMessageAt: iso(row.lastMessageAt),
    createdAt: iso(row.createdAt),
  }));
}
export const chat = async (id: string): Promise<TOpenChat | null> =>
  (await chats({ where: { id } }))[0] ?? null;

type TMessageRow = {
  id: string;
  conversationId: string;
  sender: "USER" | "AI" | "AGENT";
  isAutomatic: boolean;
  content: string;
  authorName: string | null;
  email?: unknown;
  native?: unknown;
  mediaType: string | null;
  mediaFilename: string | null;
  mediaMimeType: string | null;
  deliveryStatus: string | null;
  deliveryError: string | null;
  createdAt: Date;
};
export const message = (row: TMessageRow): TOpenMessage => ({
  id: row.id,
  chatId: row.conversationId,
  from:
    row.sender === "USER"
      ? "customer"
      : row.sender === "AI"
        ? "ai"
        : row.isAutomatic
          ? "automation"
          : "team",
  author: row.authorName,
  // A place, a poll or a contact has words for it.
  text: row.mediaType ? row.content : textOf(row),
  isDoubtful:
    row.sender === "USER" &&
    Boolean(row.email) &&
    !isGenuineEmail(row.email as TCrmEmail),
  file: row.mediaType
    ? {
        type: row.mediaType,
        name: row.mediaFilename,
        mimeType: row.mediaMimeType,
      }
    : null,
  status:
    row.sender === "USER"
      ? null
      : ((row.deliveryStatus?.toLowerCase() as TOpenMessage["status"]) ?? null),
  problem: row.deliveryError,
  at: iso(row.createdAt),
});

/** `by`: who of the team was on it. */
export async function call(
  messageId: string,
  by: string | null
): Promise<TOpenCall | null> {
  const row = await prisma.crmMessage.findUnique({
    where: { id: messageId },
    include: { conversation: { select: { contactId: true } } },
  });
  const said = row?.native as TCallRecord | null | undefined;
  if (!row || said?.type !== "call") return null;
  const emailOf = await emailsOf([by]);
  return {
    id: row.id,
    chatId: row.conversationId,
    contactId: row.conversation.contactId,
    direction: said.direction,
    outcome: said.outcome,
    seconds: said.seconds,
    answeredBy: said.by === "ai" ? "ai" : emailOf(by),
    lines: (said.lines ?? []).map(({ who, text }) => ({ from: who, text })),
  };
}

// --- Deals and tasks -------------------------------------------------------------------

const DEAL = {
  stage: { select: { name: true } },
  company: { select: { name: true } },
} satisfies Prisma.CrmDealInclude;

export const currency = async () =>
  (await prisma.crmDealSettings.findUnique({ where: { id: "own" } }))
    ?.currency ?? DEFAULT_CURRENCY;

export async function deals(
  query: Pick<Prisma.CrmDealFindManyArgs, "where" | "orderBy" | "skip" | "take">
): Promise<TOpenDeal[]> {
  const rows = await prisma.crmDeal.findMany({ ...query, include: DEAL });
  if (rows.length === 0) return [];
  const emailOf = await emailsOf(rows.map(({ ownerId }) => ownerId));
  const named = await namedFields("deal");
  const money = await currency();
  return rows.map((row) => ({
    id: row.id,
    externalId: row.externalId,
    name: row.name,
    amount: row.amount === null ? null : Number(row.amount),
    currency: money,
    status: row.status as TOpenDeal["status"],
    stage: row.stage?.name ?? null,
    contactId: row.contactId,
    company: row.company?.name ?? null,
    owner: emailOf(row.ownerId),
    closeOn: row.closeOn?.toISOString().slice(0, 10) ?? null,
    lostReason: row.lostReason,
    fields: named(row.fields),
    createdAt: iso(row.createdAt),
    updatedAt: iso(row.updatedAt),
    closedAt: isoOrNull(row.closedAt),
  }));
}
export const deal = async (id: string): Promise<TOpenDeal | null> =>
  (await deals({ where: { id } }))[0] ?? null;

export async function tasks(
  query: Pick<Prisma.CrmTaskFindManyArgs, "where" | "orderBy" | "skip" | "take">
): Promise<TOpenTask[]> {
  const rows = await prisma.crmTask.findMany(query);
  const emailOf = await emailsOf(rows.map(({ assignedTo }) => assignedTo));
  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    dueAt: isoOrNull(row.dueAt),
    isAllDay: row.isAllDay,
    doneAt: isoOrNull(row.doneAt),
    contactId: row.contactId,
    dealId: row.dealId,
    assignedTo: emailOf(row.assignedTo),
    createdAt: iso(row.createdAt),
  }));
}
export const task = async (id: string): Promise<TOpenTask | null> =>
  (await tasks({ where: { id } }))[0] ?? null;

// --- Whose doing it was -----------------------------------------------------------------

export type TBy = TDoer | { by: "customer" };
export async function doer(who: TBy): Promise<TOpenDoer> {
  if (who.by === "team") {
    return { type: "team", name: (await emailsOf([who.userId]))(who.userId) };
  }
  return { type: who.by, name: who.by === "api" ? who.name : null };
}

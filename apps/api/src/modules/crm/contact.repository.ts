import type { TFieldValues } from "@palaloe/contracts";
import { ulid } from "ulid";
import type { CrmPlatform, Prisma } from "$generated/prisma/client/client";
import * as Webhooks from "$modules/developers/webhooks.service";
import * as Shapes from "$modules/open/shapes";
import { requestContext } from "$pkg/logger";
import { prisma } from "$pkg/prisma";
import type { TContactListQuery } from "./crm.validation";
import * as Events from "./events.service";
import { firstStage } from "./labels.service";
import type { TMarketplace } from "./marketplace.repository";
import { personOf } from "./person";
import { isSample } from "./sample-id";
import * as Sight from "./sight";

/** What a contact row exposes; the platform IDs stay on the server. */
export const CONTACT_SELECT = {
  id: true,
  name: true,
  isGroup: true,
  category: true,
  stageId: true,
  noWhatsapp: true,
  instagramUsername: true,
  tiktokUsername: true,
  discordUsername: true,
  threadsUsername: true,
  marketplaceUsername: true,
  email: true,
  tags: true,
  company: { select: { id: true, name: true } },
  ownerId: true,
  fields: true,
  avatarUrl: true,
  lastUpdated: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.CrmContactSelect;

/** Somebody by themselves, rather than beside a chat: with where theirs are. */
const WITH_CHATS = {
  ...CONTACT_SELECT,
  conversations: {
    select: { channelId: true, within: true },
    orderBy: { lastMessageAt: "desc" },
  },
} satisfies Prisma.CrmContactSelect;

const withChats = <
  T extends { conversations: { channelId: string; within: string[] }[] },
>({
  conversations,
  ...contact
}: T) => ({
  ...contact,
  channelIds: conversations
    .filter(
      ({ channelId, within }) =>
        Sight.seesAccount(channelId) && !Sight.isClosed(within)
    )
    .map(({ channelId }) => channelId),
});

/** The people. A group is a chat, not someone to keep a card of. */
function peopleWhere(query: TContactListQuery): Prisma.CrmContactWhereInput {
  const where: Prisma.CrmContactWhereInput = { isGroup: false };
  const and: Prisma.CrmContactWhereInput[] = [Sight.people()];
  if (query.category) and.push({ category: query.category });
  if (query.stage) and.push({ stageId: query.stage });
  if (query.company) and.push({ companyId: query.company });
  if (query.owner) and.push({ ownerId: query.owner });
  if (query.tags.length > 0) and.push({ tags: { hasSome: query.tags } });
  if (query.search) {
    const term = query.search;
    and.push({
      OR: [
        { name: { contains: term, mode: "insensitive" } },
        { noWhatsapp: { contains: term.replace(/\D/g, "") || term } },
        { instagramUsername: { contains: term, mode: "insensitive" } },
        { discordUsername: { contains: term, mode: "insensitive" } },
        { threadsUsername: { contains: term, mode: "insensitive" } },
        { tiktokUsername: { contains: term, mode: "insensitive" } },
        { marketplaceUsername: { contains: term, mode: "insensitive" } },
        { email: { contains: term, mode: "insensitive" } },
        { tags: { has: term } },
        { company: { name: { contains: term, mode: "insensitive" } } },
      ],
    });
  }
  where.AND = and;
  return where;
}

/** One stretch of everyone who matches, for a file. */
export async function exportPage(
  query: TContactListQuery,
  page: number,
  rows: number
) {
  return prisma.crmContact.findMany({
    where: peopleWhere(query),
    select: CONTACT_SELECT,
    orderBy: { id: "asc" },
    skip: (page - 1) * rows,
    take: rows,
  });
}

export const exportSize = (query: TContactListQuery) =>
  prisma.crmContact.count({ where: peopleWhere(query) });

/** Those of them, or everyone who matches; one more than `most` says it is too many. */
export const matching = <S extends Prisma.CrmContactSelect>(
  query: TContactListQuery,
  ids: string[] | undefined,
  select: S,
  most: number
) =>
  prisma.crmContact.findMany({
    where: {
      AND: [
        ids
          ? { AND: [{ id: { in: ids }, isGroup: false }, Sight.people()] }
          : peopleWhere(query),
      ],
    },
    select,
    orderBy: { id: "asc" },
    take: most + 1,
  });

export async function list(query: TContactListQuery) {
  const where = peopleWhere(query);
  const [entries, totalData] = await Promise.all([
    prisma.crmContact.findMany({
      where,
      select: WITH_CHATS,
      orderBy: { [query.orderKey]: query.orderRule },
      skip: (query.page - 1) * query.rows,
      take: query.rows,
    }),
    prisma.crmContact.count({ where }),
  ]);
  return {
    entries: entries.map(withChats),
    totalData,
    totalPage: Math.max(1, Math.ceil(totalData / query.rows)),
  };
}

export async function findById(id: string) {
  const row = await prisma.crmContact.findUnique({
    where: { id },
    select: WITH_CHATS,
  });
  return row && withChats(row);
}

/** The full row, platform IDs included: for sending and linking only. */
export async function findRowById(id: string) {
  return prisma.crmContact.findUnique({ where: { id } });
}

export async function findByWhatsapp(
  phone: string | null,
  userId: string | null
) {
  const or: Prisma.CrmContactWhereInput[] = [];
  if (userId) or.push({ waUserId: userId });
  if (phone) or.push({ noWhatsapp: phone });
  if (or.length === 0) return null;
  return prisma.crmContact.findFirst({ where: { OR: or } });
}

export async function findByDiscordId(discordId: string) {
  return prisma.crmContact.findUnique({ where: { discordId } });
}

export const findByFacebookId = (facebookId: string) =>
  prisma.crmContact.findUnique({ where: { facebookId } });
export const findByThreadsUsername = (threadsUsername: string) =>
  prisma.crmContact.findUnique({ where: { threadsUsername } });

export async function findByInstagramId(instagramId: string) {
  return prisma.crmContact.findUnique({ where: { instagramId } });
}

/** The one a system of the company's own calls that. */
export async function findByExternalId(externalId: string) {
  return prisma.crmContact.findUnique({ where: { externalId } });
}

/** The contact behind the ID a marketplace, or TikTok, has for them. */
export async function findByMarketplaceBuyer(
  platform: TMarketplace,
  buyerId: string
) {
  return prisma.crmContact.findUnique({
    where:
      platform === "SHOPEE"
        ? { shopeeBuyerId: buyerId }
        : platform === "TIKTOK"
          ? { tiktokId: buyerId }
          : { tiktokBuyerId: buyerId },
  });
}

export async function findByInstagramUsername(username: string) {
  return prisma.crmContact.findFirst({
    where: { instagramUsername: { equals: username, mode: "insensitive" } },
  });
}

/** By their address, whichever way they wrote before. */
export async function findByEmail(email: string) {
  return prisma.crmContact.findFirst({
    where: {
      email: { equals: email, mode: "insensitive" },
      isGroup: false,
    },
    orderBy: { createdAt: "asc" },
  });
}

export async function create(data: {
  name: string;
  category: CrmPlatform;
  /** Left out: where everyone starts. A group is at none. */
  stageId?: string | null;
  noWhatsapp?: string | null;
  waUserId?: string | null;
  isGroup?: boolean;
  instagramId?: string | null;
  instagramUsername?: string | null;
  shopeeBuyerId?: string | null;
  tiktokBuyerId?: string | null;
  tiktokId?: string | null;
  tiktokUsername?: string | null;
  discordId?: string | null;
  discordUsername?: string | null;
  facebookId?: string | null;
  threadsUsername?: string | null;
  marketplaceUsername?: string | null;
  avatarUrl?: string | null;
  email?: string | null;
  tags?: string[];
  companyId?: string | null;
  ownerId?: string | null;
  externalId?: string | null;
  fields?: TFieldValues;
}) {
  const stageId =
    data.stageId === undefined && !data.isGroup
      ? await firstStage()
      : data.stageId;
  const row = await prisma.crmContact.create({
    data: { id: ulid(), ...data, stageId },
    select: CONTACT_SELECT,
  });
  tellNew([row.id]);
  return row;
}

/** They are here from now on. Whoever wrote to us did that themselves. */
export function tellNew(ids: string[]) {
  const { who, via } = requestContext.getStore() ?? {};
  const by: Shapes.TBy = who || via ? Events.doerNow() : { by: "customer" };
  for (const id of ids) {
    if (isSample(id)) continue;
    Webhooks.tell("contact.created", by, async () => {
      const contact = await Shapes.contact(id);
      return contact && { contact };
    });
  }
}

/** What of someone is news to others: not that they wrote, nor their picture. */
const TOLD = {
  externalId: "externalId",
  name: "name",
  noWhatsapp: "phone",
  email: "email",
  instagramUsername: "instagram",
  discordUsername: "discord",
  stageId: "stage",
  tags: "tags",
  companyId: "company",
  ownerId: "owner",
  fields: "fields",
} as const satisfies Partial<
  Record<keyof Prisma.CrmContactUncheckedUpdateInput, string>
>;
const TOLD_KEYS = Object.keys(TOLD) as (keyof typeof TOLD)[];
const select = Object.fromEntries(
  TOLD_KEYS.map((key) => [key, true])
) as Record<keyof typeof TOLD, true>;

/** `doer` when it is not whoever asked for it. */
export async function update(
  id: string,
  data: Prisma.CrmContactUncheckedUpdateInput,
  doer: Shapes.TBy = Events.doerNow()
) {
  const before =
    TOLD_KEYS.some((key) => data[key] !== undefined) &&
    !isSample(id) &&
    (await Webhooks.wants("contact.updated"))
      ? await prisma.crmContact.findUnique({ where: { id }, select })
      : null;
  const now = withChats(
    await prisma.crmContact.update({
      where: { id },
      data,
      select: WITH_CHATS,
    })
  );
  if (before) {
    Webhooks.tell("contact.updated", doer, async () => {
      const after = await prisma.crmContact.findUnique({
        where: { id },
        select,
      });
      const changed = TOLD_KEYS.filter(
        (key) => JSON.stringify(before[key]) !== JSON.stringify(after?.[key])
      ).map((key) => TOLD[key]);
      const contact = changed.length > 0 ? await Shapes.contact(id) : null;
      return contact && { contact, changed };
    });
  }
  return now;
}

export async function remove(id: string) {
  const contact = (await Webhooks.wants("contact.deleted"))
    ? await Shapes.contact(id)
    : null;
  const gone = await prisma.crmContact.delete({
    where: { id },
    select: { noWhatsapp: true, waUserId: true, discordId: true },
  });
  // What the AI remembers of them goes along.
  await prisma.crmMemory.deleteMany({
    where: { person: personOf({ contact: { id, ...gone } }) },
  });
  if (contact && !isSample(id)) {
    Webhooks.tell("contact.deleted", Events.doerNow(), async () => ({
      contact,
    }));
  }
  return { id };
}

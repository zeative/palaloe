import type { TFieldValues } from "@palaloe/contracts";
import { ulid } from "ulid";
import type { CrmPlatform, Prisma } from "$generated/prisma/client/client";
import { prisma } from "$pkg/prisma";
import type { TContactListQuery } from "./crm.validation";
import { firstStage } from "./labels.service";
import type { TMarketplace } from "./marketplace.repository";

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

/** The people. A group is a chat, not someone to keep a card of. */
function peopleWhere(query: TContactListQuery): Prisma.CrmContactWhereInput {
  const where: Prisma.CrmContactWhereInput = { isGroup: false };
  const and: Prisma.CrmContactWhereInput[] = [];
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
        { tiktokUsername: { contains: term, mode: "insensitive" } },
        { marketplaceUsername: { contains: term, mode: "insensitive" } },
        { email: { contains: term, mode: "insensitive" } },
        { tags: { has: term } },
        { company: { name: { contains: term, mode: "insensitive" } } },
      ],
    });
  }
  if (and.length > 0) where.AND = and;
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

export async function list(query: TContactListQuery) {
  const where = peopleWhere(query);
  const [entries, totalData] = await Promise.all([
    prisma.crmContact.findMany({
      where,
      select: CONTACT_SELECT,
      orderBy: { [query.orderKey]: query.orderRule },
      skip: (query.page - 1) * query.rows,
      take: query.rows,
    }),
    prisma.crmContact.count({ where }),
  ]);
  return {
    entries,
    totalData,
    totalPage: Math.max(1, Math.ceil(totalData / query.rows)),
  };
}

export async function findById(id: string) {
  return prisma.crmContact.findUnique({
    where: { id },
    select: CONTACT_SELECT,
  });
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

export async function findByInstagramId(instagramId: string) {
  return prisma.crmContact.findUnique({ where: { instagramId } });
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
  marketplaceUsername?: string | null;
  avatarUrl?: string | null;
  email?: string | null;
  tags?: string[];
  companyId?: string | null;
  ownerId?: string | null;
  fields?: TFieldValues;
}) {
  const stageId =
    data.stageId === undefined && !data.isGroup
      ? await firstStage()
      : data.stageId;
  return prisma.crmContact.create({
    data: { id: ulid(), ...data, stageId },
    select: CONTACT_SELECT,
  });
}

export async function update(
  id: string,
  data: Prisma.CrmContactUncheckedUpdateInput
) {
  return prisma.crmContact.update({
    where: { id },
    data,
    select: CONTACT_SELECT,
  });
}

export async function remove(id: string) {
  return prisma.crmContact.delete({ where: { id }, select: { id: true } });
}

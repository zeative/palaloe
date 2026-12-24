import { ulid } from "ulid";
import type {
  CrmSnippetChannel,
  Prisma,
} from "$generated/prisma/client/client";
import { prisma } from "$pkg/prisma";
import type { TSnippetListQuery } from "./crm.validation";

export async function list(query: TSnippetListQuery) {
  const where: Prisma.CrmSnippetWhereInput = {};
  if (query.channel) {
    // A WhatsApp composer also offers the snippets meant for every channel.
    where.channel =
      query.channel === "ALL" ? "ALL" : { in: [query.channel, "ALL"] };
  }
  if (query.search) {
    where.OR = [
      { title: { contains: query.search, mode: "insensitive" } },
      { shortcut: { contains: query.search, mode: "insensitive" } },
      { content: { contains: query.search, mode: "insensitive" } },
    ];
  }
  const [entries, totalData] = await Promise.all([
    prisma.crmSnippet.findMany({
      where,
      orderBy: [{ shortcut: "asc" }],
      skip: (query.page - 1) * query.rows,
      take: query.rows,
    }),
    prisma.crmSnippet.count({ where }),
  ]);
  return {
    entries,
    totalData,
    totalPage: Math.max(1, Math.ceil(totalData / query.rows)),
  };
}

export async function findById(id: string) {
  return prisma.crmSnippet.findUnique({ where: { id } });
}

export async function findByShortcut(shortcut: string) {
  return prisma.crmSnippet.findUnique({ where: { shortcut } });
}

export async function create(data: {
  title: string;
  shortcut: string;
  content: string;
  attachments: Prisma.InputJsonValue;
  channel: CrmSnippetChannel;
  createdById: string;
}) {
  return prisma.crmSnippet.create({ data: { id: ulid(), ...data } });
}

export async function update(
  id: string,
  data: {
    title: string;
    shortcut: string;
    content: string;
    attachments: Prisma.InputJsonValue;
    channel: CrmSnippetChannel;
  }
) {
  return prisma.crmSnippet.update({ where: { id }, data });
}

export async function remove(id: string) {
  return prisma.crmSnippet.delete({ where: { id } });
}

/** Author names for a page of snippets; a deleted author reads as null. */
export async function authorNames(ids: string[]) {
  if (ids.length === 0) return new Map<string, string>();
  const users = await prisma.user.findMany({
    where: { id: { in: ids } },
    select: { id: true, fullName: true },
  });
  return new Map(users.map((user) => [user.id, user.fullName]));
}

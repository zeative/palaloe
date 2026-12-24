import {
  CRM_PLATFORMS,
  type TCrmConversationCounts,
  type TCrmConversationQueue,
} from "@palaloe/contracts";
import { ulid } from "ulid";
import type {
  CrmConversationStatus,
  CrmPlatform,
  Prisma,
} from "$generated/prisma/client/client";
import { prisma } from "$pkg/prisma";
import { CONTACT_SELECT } from "./contact.repository";
import type { TConversationListQuery } from "./crm.validation";

/** Messages the conversation view opens with, oldest first. */
export const CONVERSATION_HISTORY_LIMIT = 100;

/** What a message row exposes; `mediaId` stays inside. */
export const MESSAGE_SELECT = {
  id: true,
  conversationId: true,
  sender: true,
  senderUserId: true,
  content: true,
  mediaUrl: true,
  mediaType: true,
  mediaFilename: true,
  mediaMimeType: true,
  externalMessageId: true,
  reactions: true,
  quotedMessageId: true,
  quotedContent: true,
  quotedSender: true,
  isDeleted: true,
  editedAt: true,
  deliveryStatus: true,
  deliveryError: true,
  aiSources: true,
  correctedFaqId: true,
  createdAt: true,
} satisfies Prisma.CrmMessageSelect;

/** Which threads each queue holds, for the caller. */
const queueFilters = (callerId: string) =>
  ({
    mine: { status: { not: "RESOLVED" }, assignedTo: callerId },
    unassigned: {
      status: { in: ["ESCALATED", "AGENT_HANDLED"] },
      assignedTo: null,
    },
    ai: { status: "AI_HANDLED" },
  }) satisfies Record<TCrmConversationQueue, Prisma.CrmConversationWhereInput>;

export async function list(query: TConversationListQuery, callerId: string) {
  const where: Prisma.CrmConversationWhereInput = {};
  if (query.queue) where.AND = queueFilters(callerId)[query.queue];
  if (query.unread) where.unreadCount = { gt: 0 };
  if (query.channelId) where.channelId = query.channelId;
  if (query.status) where.status = query.status;
  if (query.platform) where.platform = query.platform;
  if (query.search) {
    const term = query.search;
    const digits = term.replace(/\D/g, "");
    where.contact = {
      OR: [
        { name: { contains: term, mode: "insensitive" } },
        { instagramUsername: { contains: term, mode: "insensitive" } },
        { marketplaceUsername: { contains: term, mode: "insensitive" } },
        { email: { contains: term, mode: "insensitive" } },
        ...(digits ? [{ noWhatsapp: { contains: digits } }] : []),
      ],
    };
  }

  const [entries, totalData] = await Promise.all([
    prisma.crmConversation.findMany({
      where,
      include: {
        contact: { select: CONTACT_SELECT },
        channel: true,
        messages: {
          select: MESSAGE_SELECT,
          orderBy: { createdAt: "desc" },
          take: 1,
        },
      },
      orderBy: { lastMessageAt: "desc" },
      skip: (query.page - 1) * query.rows,
      take: query.rows,
    }),
    prisma.crmConversation.count({ where }),
  ]);
  return {
    entries,
    totalData,
    totalPage: Math.max(1, Math.ceil(totalData / query.rows)),
  };
}

/** Threads per queue, and what each channel has waiting. */
export async function counts(
  callerId: string,
  platform?: CrmPlatform
): Promise<TCrmConversationCounts> {
  const filters = queueFilters(callerId);
  const inQueue = (queue: TCrmConversationQueue) =>
    prisma.crmConversation.count({
      where: { AND: [filters[queue], platform ? { platform } : {}] },
    });
  const perPlatform = async (where: Prisma.CrmConversationWhereInput) => {
    const rows = await prisma.crmConversation.groupBy({
      by: ["platform"],
      where,
      _count: { _all: true },
    });
    return new Map(rows.map((row) => [row.platform, row._count._all]));
  };
  const [mine, unassigned, ai, unread, escalated] = await Promise.all([
    inQueue("mine"),
    inQueue("unassigned"),
    inQueue("ai"),
    perPlatform({ unreadCount: { gt: 0 } }),
    perPlatform({ status: "ESCALATED" }),
  ]);
  return {
    queues: { mine, unassigned, ai },
    platforms: Object.fromEntries(
      CRM_PLATFORMS.map((name) => [
        name,
        { unread: unread.get(name) ?? 0, escalated: escalated.get(name) ?? 0 },
      ])
    ) as TCrmConversationCounts["platforms"],
  };
}

/** Clears the count; false when there was nothing unread. */
export async function clearUnread(id: string): Promise<boolean> {
  const { count } = await prisma.crmConversation.updateMany({
    where: { id, unreadCount: { gt: 0 } },
    data: { unreadCount: 0 },
  });
  return count > 0;
}

export async function findDetail(id: string) {
  const conversation = await prisma.crmConversation.findUnique({
    where: { id },
    include: {
      contact: { select: CONTACT_SELECT },
      channel: true,
      messages: {
        select: MESSAGE_SELECT,
        orderBy: { createdAt: "desc" },
        take: CONVERSATION_HISTORY_LIMIT,
      },
    },
  });
  if (conversation) conversation.messages.reverse();
  return conversation;
}

/** A thread as the inbox list shows it, without messages: for live events. */
export async function findForEvent(id: string) {
  return prisma.crmConversation.findUnique({
    where: { id },
    include: { contact: { select: CONTACT_SELECT }, channel: true },
  });
}

/** The row with its contact and channel, platform IDs included. */
export async function findForSending(id: string) {
  return prisma.crmConversation.findUnique({
    where: { id },
    include: {
      contact: true,
      channel: {
        include: { marketplaceShop: { select: { status: true } } },
      },
    },
  });
}

export async function findByChannelAndContact(
  channelId: string,
  contactId: string
) {
  return prisma.crmConversation.findUnique({
    where: { channelId_contactId: { channelId, contactId } },
  });
}

export async function create(data: {
  platform: CrmPlatform;
  externalId: string;
  contactId: string;
  channelId: string;
  status: CrmConversationStatus;
  lastMessageAt: Date;
  lastInboundAt: Date | null;
}) {
  return prisma.crmConversation.create({ data: { id: ulid(), ...data } });
}

export async function update(
  id: string,
  data: Prisma.CrmConversationUncheckedUpdateInput
) {
  return prisma.crmConversation.update({ where: { id }, data });
}

export async function clearMessages(conversationId: string) {
  return prisma.crmMessage.deleteMany({ where: { conversationId } });
}

export async function findMessage(id: string) {
  return prisma.crmMessage.findUnique({ where: { id } });
}

export async function findMessageByExternalId(externalMessageId: string) {
  return prisma.crmMessage.findUnique({ where: { externalMessageId } });
}

export async function latestInboundExternalId(conversationId: string) {
  const row = await prisma.crmMessage.findFirst({
    where: { conversationId, sender: "USER", externalMessageId: { not: null } },
    orderBy: { createdAt: "desc" },
    select: { externalMessageId: true },
  });
  return row?.externalMessageId ?? null;
}

/** The last `take` messages, oldest first, for the AI's context. */
export async function recentMessages(conversationId: string, take: number) {
  const rows = await prisma.crmMessage.findMany({
    where: { conversationId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take,
    select: {
      id: true,
      sender: true,
      content: true,
      mediaType: true,
      isDeleted: true,
      createdAt: true,
    },
  });
  return rows.reverse();
}

export async function createMessage(
  data: Omit<Prisma.CrmMessageUncheckedCreateInput, "id">
) {
  return prisma.crmMessage.create({
    data: { id: ulid(), ...data },
    select: MESSAGE_SELECT,
  });
}

export async function updateMessage(
  id: string,
  data: Prisma.CrmMessageUncheckedUpdateInput
) {
  return prisma.crmMessage.update({
    where: { id },
    data,
    select: MESSAGE_SELECT,
  });
}

// ---------------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------------

export async function countMessagesBySender(since: Date) {
  const rows = await prisma.crmMessage.groupBy({
    by: ["sender"],
    where: { createdAt: { gte: since } },
    _count: { _all: true },
  });
  return Object.fromEntries(
    rows.map((row) => [row.sender, row._count._all])
  ) as Partial<Record<"USER" | "AI" | "AGENT", number>>;
}

export async function countActiveConversations(since: Date) {
  return prisma.crmConversation.count({
    where: { lastMessageAt: { gte: since } },
  });
}

export async function countByStatus(status: CrmConversationStatus) {
  return prisma.crmConversation.count({ where: { status } });
}

export async function countActiveByPlatform(since: Date) {
  return prisma.crmConversation.groupBy({
    by: ["platform"],
    where: { lastMessageAt: { gte: since } },
    _count: { _all: true },
  });
}

/** Messages per Jakarta calendar day and sender, from `since`. */
export async function dailyMessageCounts(since: Date) {
  return prisma.$queryRaw<{ day: string; sender: string; count: bigint }[]>`
		SELECT to_char(("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD') AS day,
		       "sender"::text AS sender,
		       COUNT(*) AS count
		FROM "CrmMessage"
		WHERE "createdAt" >= ${since}
		GROUP BY 1, 2
		ORDER BY 1`;
}

export async function listByStatus(
  status: CrmConversationStatus,
  take: number
) {
  return prisma.crmConversation.findMany({
    where: { status },
    include: { contact: { select: CONTACT_SELECT } },
    orderBy: { lastMessageAt: "desc" },
    take,
  });
}

export async function listRecent(take: number) {
  return prisma.crmConversation.findMany({
    include: {
      contact: { select: CONTACT_SELECT },
      messages: {
        select: {
          content: true,
          sender: true,
          mediaType: true,
          createdAt: true,
        },
        orderBy: { createdAt: "desc" },
        take: 1,
      },
    },
    orderBy: { lastMessageAt: "desc" },
    take,
  });
}

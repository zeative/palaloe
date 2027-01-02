import {
  CRM_PLATFORMS,
  dmsOf,
  groupsOf,
  oneChat,
  type TCrmConversationCounts,
  type TCrmConversationQueue,
  type TShownNative,
} from "@palaloe/contracts";
import {
  type CrmConversationStatus,
  type CrmPlatform,
  Prisma,
} from "$generated/prisma/client/client";
import { nextId } from "$lib/id";
import { storable } from "$lib/storable";
import * as Webhooks from "$modules/developers/webhooks.service";
import * as Shapes from "$modules/open/shapes";
import { prisma } from "$pkg/prisma";
import { CONTACT_SELECT } from "./contact.repository";
import type { TConversationListQuery } from "./crm.validation";
import * as Events from "./events.service";
import { isSample } from "./sample-id";
import * as Sight from "./sight";

/** Messages the conversation view opens with, oldest first. */
export const CONVERSATION_HISTORY_LIMIT = 100;

/** What a message row exposes; `mediaId` stays inside. */
export const MESSAGE_SELECT = {
  id: true,
  conversationId: true,
  sender: true,
  senderUserId: true,
  isAutomatic: true,
  content: true,
  mediaUrl: true,
  mediaType: true,
  mediaFilename: true,
  mediaMimeType: true,
  native: true,
  email: true,
  discord: true,
  link: true,
  externalMessageId: true,
  reactions: true,
  quotedMessageId: true,
  quotedContent: true,
  quotedSender: true,
  authorId: true,
  authorName: true,
  quotedAuthor: true,
  isDeleted: true,
  editedAt: true,
  deliveryStatus: true,
  deliveryError: true,
  aiSources: true,
  correctedFaqId: true,
  transcript: true,
  scan: true,
  createdAt: true,
} satisfies Prisma.CrmMessageSelect;

/** Which threads each queue holds, for the caller. */
const queueFilters = (callerId: string) =>
  ({
    mine: { status: { not: "RESOLVED" }, assignedTo: callerId },
    // A group is people talking to each other: nobody in it is waiting.
    unassigned: {
      status: { in: ["ESCALATED", "AGENT_HANDLED"] },
      assignedTo: null,
      contact: { isGroup: false },
    },
    ai: { status: "AI_HANDLED" },
  }) satisfies Record<TCrmConversationQueue, Prisma.CrmConversationWhereInput>;

/** The single chats that are closed to a role. */
const shutTo = async (role: string) =>
  (
    await prisma.teamRole.findUnique({
      where: { id: role },
      select: { closed: true },
    })
  )?.closed.filter((one) => one.startsWith(oneChat(""))) ?? [];

export async function list(query: TConversationListQuery, callerId: string) {
  const where: Prisma.CrmConversationWhereInput = {
    AND: [
      Sight.ofChats(),
      query.queue ? queueFilters(callerId)[query.queue] : {},
    ],
  };
  if (query.unread) where.unreadCount = { gt: 0 };
  if (query.channelId) where.channelId = query.channelId;
  if (query.closedTo) where.within = { hasSome: await shutTo(query.closedTo) };
  if (query.status) where.status = query.status;
  if (query.platform) where.platform = query.platform;
  if (query.kind) where.contact = { isGroup: query.kind === "groups" };
  if (query.search) {
    const term = query.search;
    const digits = term.replace(/\D/g, "");
    where.contact = {
      ...(query.kind ? { isGroup: query.kind === "groups" } : {}),
      OR: [
        { name: { contains: term, mode: "insensitive" } },
        { instagramUsername: { contains: term, mode: "insensitive" } },
        { tiktokUsername: { contains: term, mode: "insensitive" } },
        { discordUsername: { contains: term, mode: "insensitive" } },
        { threadsUsername: { contains: term, mode: "insensitive" } },
        { marketplaceUsername: { contains: term, mode: "insensitive" } },
        { email: { contains: term, mode: "insensitive" } },
        ...(digits ? [{ noWhatsapp: { contains: digits } }] : []),
      ],
    };
  }

  const [chats, totalData] = await Promise.all([
    prisma.crmConversation.findMany({
      where,
      include: { contact: { select: CONTACT_SELECT }, channel: true },
      orderBy: { lastMessageAt: "desc" },
      skip: (query.page - 1) * query.rows,
      take: query.rows,
    }),
    prisma.crmConversation.count({ where }),
  ]);
  const latest = await latestMessages(chats.map(({ id }) => id));
  return {
    entries: chats.map((chat) => {
      const message = latest.get(chat.id);
      return { ...chat, messages: message ? [message] : [] };
    }),
    totalData,
    totalPage: Math.max(1, Math.ceil(totalData / query.rows)),
  };
}

/**
 * The last message of each chat. As part of the chats, Prisma would fetch every
 * message they have and drop all but one.
 */
export async function latestMessages(chats: string[]) {
  const ids = await prisma.$queryRaw<{ id: string }[]>`
    SELECT latest.id FROM unnest(${chats}::text[]) AS chat (id)
    CROSS JOIN LATERAL (
      SELECT id FROM "CrmMessage" WHERE "conversationId" = chat.id
      ORDER BY "createdAt" DESC LIMIT 1
    ) AS latest`;
  const messages = await prisma.crmMessage.findMany({
    where: { id: { in: ids.map(({ id }) => id) } },
    select: MESSAGE_SELECT,
  });
  return new Map(messages.map((one) => [one.conversationId, one]));
}

/** Threads per queue, and what each channel and account has waiting. */
export async function counts(
  callerId: string,
  only: { platform?: CrmPlatform; channelId?: string } = {}
): Promise<TCrmConversationCounts> {
  const filters = queueFilters(callerId);
  const inQueue = (queue: TCrmConversationQueue) =>
    prisma.crmConversation.count({
      where: { AND: [Sight.ofChats(), filters[queue], only] },
    });
  const perAccount = (where: Prisma.CrmConversationWhereInput) =>
    prisma.crmConversation.groupBy({
      by: ["platform", "channelId"],
      where: { ...where, ...Sight.ofChats() },
      _count: { _all: true },
    });
  const [mine, unassigned, ai, unread, escalated] = await Promise.all([
    inQueue("mine"),
    inQueue("unassigned"),
    inQueue("ai"),
    perAccount({ unreadCount: { gt: 0 } }),
    perAccount({ status: "ESCALATED" }),
  ]);
  const nothing = () => ({ unread: 0, escalated: 0 });
  const platforms = Object.fromEntries(
    CRM_PLATFORMS.map((name) => [name, nothing()])
  ) as TCrmConversationCounts["platforms"];
  const accounts: TCrmConversationCounts["accounts"] = {};
  for (const [kind, rows] of [
    ["unread", unread],
    ["escalated", escalated],
  ] as const) {
    for (const { platform, channelId, _count } of rows) {
      platforms[platform][kind] += _count._all;
      accounts[channelId] ??= nothing();
      accounts[channelId][kind] += _count._all;
    }
  }
  return { queues: { mine, unassigned, ai }, platforms, accounts };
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

/** By what the platform calls it, on one account. */
export const findByPlace = (channelId: string, externalId: string) =>
  prisma.crmConversation.findFirst({ where: { channelId, externalId } });

/** The chat a contact was last in, on whatever account; `among` leaves some out. */
export const latestOf = (
  contactId: string,
  among: Prisma.CrmConversationWhereInput = {}
) =>
  prisma.crmConversation.findFirst({
    where: { ...among, contactId },
    orderBy: { lastMessageAt: "desc" },
    select: { id: true, channelId: true, platform: true },
  });

export async function statusOf(id: string) {
  const row = await prisma.crmConversation.findUnique({
    where: { id },
    select: { status: true },
  });
  return row?.status ?? null;
}

/**
 * What a chat is in (crm/sight.ts): whether it is with one person or many, and itself.
 * Where on Discord one is, whoever opens it says.
 */
async function placesOf(id: string, channelId: string, contactId: string) {
  const contact = await prisma.crmContact.findUnique({
    where: { id: contactId },
    select: { isGroup: true },
  });
  return [
    contact?.isGroup ? groupsOf(channelId) : dmsOf(channelId),
    oneChat(id),
  ];
}

export async function create({
  within,
  ...data
}: {
  platform: CrmPlatform;
  externalId: string;
  contactId: string;
  channelId: string;
  status: CrmConversationStatus;
  lastMessageAt: Date;
  lastInboundAt: Date | null;
  within?: string[];
}) {
  const id = nextId();
  return prisma.crmConversation.create({
    data: {
      id,
      ...data,
      within: within ?? (await placesOf(id, data.channelId, data.contactId)),
    },
  });
}

/** `doer` when it is not whoever asked for it. */
export async function update(
  id: string,
  data: Prisma.CrmConversationUncheckedUpdateInput,
  doer: Shapes.TBy = Events.doerNow()
) {
  const before =
    ("status" in data || "assignedTo" in data) &&
    (await Webhooks.wants("chat.updated"))
      ? await prisma.crmConversation.findUnique({ where: { id } })
      : null;
  const now = await prisma.crmConversation.update({ where: { id }, data });
  if (
    before &&
    !isSample(id) &&
    (before.status !== now.status || before.assignedTo !== now.assignedTo)
  ) {
    Webhooks.tell("chat.updated", doer, () => aboutChat(id));
  }
  return now;
}

/** A chat and whom it is with, for whoever is told of it. */
async function aboutChat(id: string) {
  const chat = await Shapes.chat(id);
  return chat && { chat, contact: await Shapes.contact(chat.contactId) };
}

type TStored = Awaited<ReturnType<typeof updateMessage>>;
/** An old mailbox brings years of mail along: that is no news. */
const NEWS_MS = 24 * 60 * 60_000;
function tellOf(
  event: "message.received" | "message.sent" | "message.failed",
  row: TStored
) {
  // A call says so when it is over.
  const isCall = (row.native as TShownNative | null)?.type === "call";
  const isOld = Date.now() - row.createdAt.getTime() > NEWS_MS;
  if (isCall || isOld || isSample(row.conversationId)) return;
  // What follows from someone's doing by itself is not theirs.
  const now = Events.doerNow();
  const by: Shapes.TBy =
    row.sender === "USER"
      ? { by: "customer" }
      : row.sender === "AI"
        ? Events.AI
        : row.senderUserId
          ? { by: "team", userId: row.senderUserId }
          : row.isAutomatic
            ? now.by === "api"
              ? now
              : Events.AUTOMATION
            : { by: "team", userId: null };
  Webhooks.tell(event, by, async () => {
    const about = await aboutChat(row.conversationId);
    return about && { message: Shapes.message(row), ...about };
  });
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

/** Several at once, by what their platform calls them. */
export const findByExternalIds = (keys: string[]) =>
  prisma.crmMessage.findMany({
    where: { externalMessageId: { in: keys } },
    select: { id: true, conversationId: true, isDeleted: true },
  });

/** Which of them are here already. */
export const knownOf = async (keys: string[]) =>
  new Set(
    (
      await prisma.crmMessage.findMany({
        where: { externalMessageId: { in: keys } },
        select: { externalMessageId: true },
      })
    ).map(({ externalMessageId }) => externalMessageId)
  );

/** The chats of an account with these channels of Discord. */
export const ofRooms = (channelId: string, rooms: string[]) =>
  prisma.crmConversation.findMany({
    where: { channelId, contact: { isGroup: true, discordId: { in: rooms } } },
    select: {
      id: true,
      unreadCount: true,
      lastMessageAt: true,
      contact: { select: { discordId: true, avatarUrl: true } },
    },
  });

/** Where people wrote last to an account, in private or in groups, and what it was. */
export async function lastHeard(
  channelId: string,
  isGroup: boolean,
  take: number
) {
  const chats = await prisma.crmConversation.findMany({
    where: { channelId, contact: { isGroup } },
    orderBy: { lastMessageAt: "desc" },
    take,
    select: {
      externalId: true,
      messages: {
        // Not what we sent from here: that may have gone out while nobody listened.
        where: {
          externalMessageId: { not: null },
          OR: [
            { sender: "USER" },
            { sender: "AGENT", senderUserId: null, isAutomatic: false },
          ],
        },
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { externalMessageId: true },
      },
    },
  });
  return chats.flatMap(({ externalId, messages: [last] }) =>
    last?.externalMessageId
      ? { externalId, isGroup, key: last.externalMessageId }
      : []
  );
}

/** The email last written there, by anyone: a reply goes on from it. */
export async function latestEmail(
  conversationId: string,
  { byPeople = false } = {}
) {
  return prisma.crmMessage.findFirst({
    where: {
      conversationId,
      email: { not: Prisma.AnyNull },
      ...(byPeople ? { sender: { not: "AI" }, isAutomatic: false } : {}),
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { email: true, sender: true },
  });
}

export const keepOriginal = (messageId: string, html: string) =>
  prisma.crmEmailOriginal.create({ data: { messageId, html } });
export const originalOf = async (messageId: string) =>
  (await prisma.crmEmailOriginal.findUnique({ where: { messageId } }))?.html ??
  null;

/**
 * What the AI answered one person in groups. Each answer there points at the message
 * it is for, and that one says who wrote it.
 */
export async function aiAnswersTo(author: string, since: Date) {
  const [row] = await prisma.$queryRaw<{ count: bigint }[]>`
    SELECT count(*) FROM "CrmMessage" answer
    JOIN "CrmMessage" asked ON asked.id = answer."quotedMessageId"
    WHERE answer.sender = 'AI' AND answer."createdAt" > ${since}
      AND asked."authorId" = ${author}`;
  return Number(row?.count ?? 0);
}

/** How often the AI answered, in one chat or in all of them. */
export const aiRepliesSince = (since: Date, conversationId?: string) =>
  prisma.crmMessage.count({
    where: {
      sender: "AI",
      isAutomatic: false,
      createdAt: { gt: since },
      ...(conversationId ? { conversationId } : {}),
    },
  });

/** The AI knows nothing of before `at`: in one chat, or in all of them. */
export const startOver = (at: Date, id?: string) =>
  prisma.crmConversation.updateMany({
    where: { ...(id ? { id } : {}) },
    data: { aiSince: at },
  });

/** The last `take` messages, oldest first, for the AI's context. */
export async function recentMessages(
  conversationId: string,
  take: number,
  /** Only what came later. */
  since?: Date | null
) {
  const rows = await prisma.crmMessage.findMany({
    where: { conversationId, ...(since ? { createdAt: { gt: since } } : {}) },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take,
    select: {
      id: true,
      sender: true,
      content: true,
      authorId: true,
      authorName: true,
      externalMessageId: true,
      quotedContent: true,
      native: true,
      mediaType: true,
      mediaUrl: true,
      transcript: true,
      scan: true,
      aiSources: true,
      isDeleted: true,
      email: true,
      createdAt: true,
    },
  });
  return rows.reverse();
}

export async function createMessage(
  data: Omit<Prisma.CrmMessageUncheckedCreateInput, "id">,
  /** It is no news to anyone, other systems included. */
  isPast = false
) {
  const row = await prisma.crmMessage.create({
    data: { id: nextId(), ...storable(data) },
    select: MESSAGE_SELECT,
  });
  if (isPast) return row;
  if (row.sender === "USER") tellOf("message.received", row);
  // Written on the phone, or by a campaign: it is out already.
  else if (row.deliveryStatus === "SENT") tellOf("message.sent", row);
  return row;
}

export async function updateMessage(
  id: string,
  data: Prisma.CrmMessageUncheckedUpdateInput
) {
  const row = await prisma.crmMessage.update({
    where: { id },
    data,
    select: MESSAGE_SELECT,
  });
  if (data.deliveryStatus === "SENT") tellOf("message.sent", row);
  if (data.deliveryStatus === "FAILED") tellOf("message.failed", row);
  return row;
}

// ---------------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------------

export async function countMessagesBySender(since: Date) {
  const rows = await prisma.crmMessage.groupBy({
    by: ["sender"],
    where: { createdAt: { gte: since }, conversation: Sight.ofChats() },
    _count: { _all: true },
  });
  return Object.fromEntries(
    rows.map((row) => [row.sender, row._count._all])
  ) as Partial<Record<"USER" | "AI" | "AGENT", number>>;
}

export async function countActiveConversations(since: Date) {
  return prisma.crmConversation.count({
    where: { lastMessageAt: { gte: since }, ...Sight.ofChats() },
  });
}

export async function countByStatus(status: CrmConversationStatus) {
  return prisma.crmConversation.count({
    where: { status, ...Sight.ofChats() },
  });
}

export async function countActiveByPlatform(since: Date) {
  return prisma.crmConversation.groupBy({
    by: ["platform"],
    where: { lastMessageAt: { gte: since }, ...Sight.ofChats() },
    _count: { _all: true },
  });
}

/** Messages (`m`) of the accounts whoever asks works in; nothing to add for all. */
const ofSeen = () =>
  Sight.isLimited()
    ? Prisma.sql`JOIN "CrmConversation" chat
        ON chat."id" = m."conversationId" ${Sight.andOfChats("chat")}`
    : Prisma.empty;

/**
 * Messages per sender in steps of `seconds` from `since`: each row's `step` is
 * how many of them lie between the two.
 */
export async function messageCountsByStep(since: Date, seconds: number) {
  return prisma.$queryRaw<{ step: number; sender: string; count: bigint }[]>`
		SELECT FLOOR(EXTRACT(EPOCH FROM (m."createdAt" - ${since}::timestamp)) / ${seconds}::int)::int AS step,
		       m."sender"::text AS sender,
		       COUNT(*) AS count
		FROM "CrmMessage" m ${ofSeen()}
		WHERE m."createdAt" >= ${since}
		GROUP BY 1, 2`;
}

/** Customers' messages per weekday (1 is Monday) and hour in Jakarta. */
export async function incomingByHour(since: Date) {
  return prisma.$queryRaw<{ day: number; hour: number; count: bigint }[]>`
		SELECT EXTRACT(ISODOW FROM t)::int AS day,
		       EXTRACT(HOUR FROM t)::int AS hour,
		       COUNT(*) AS count
		FROM (
		  SELECT (m."createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Jakarta' AS t
		  FROM "CrmMessage" m ${ofSeen()}
		  WHERE m."createdAt" >= ${since} AND m."sender" = 'USER'
		) AS incoming
		GROUP BY 1, 2`;
}

export async function countIncoming(from: Date, to: Date) {
  return prisma.crmMessage.count({
    where: {
      sender: "USER",
      createdAt: { gte: from, lt: to },
      conversation: Sight.ofChats(),
    },
  });
}

export async function any() {
  const one = await prisma.crmConversation.findFirst({
    where: Sight.ofChats(),
    select: { id: true },
  });
  return one !== null;
}

export async function listByStatus(
  status: CrmConversationStatus,
  take: number
) {
  return prisma.crmConversation.findMany({
    where: { status, ...Sight.ofChats() },
    include: { contact: { select: CONTACT_SELECT } },
    orderBy: { lastMessageAt: "desc" },
    take,
  });
}

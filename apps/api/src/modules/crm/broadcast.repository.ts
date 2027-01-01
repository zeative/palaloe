import { ulid } from "ulid";
import type {
  CrmBroadcastStatus,
  CrmPlatform,
  CrmRecipientStatus,
  Prisma,
} from "$generated/prisma/client/client";
import { prisma } from "$pkg/prisma";
import { firstStage } from "./labels.service";
import { SAMPLE_PREFIX } from "./sample-id";
import * as Sight from "./sight";

/** The most contacts one campaign is made for. */
export const MAX_AUDIENCE = 50_000;
const RECIPIENT_CHUNK = 1000;

const BROADCAST_INCLUDE = {
  template: { select: { id: true, displayName: true, name: true } },
  channel: {
    select: { id: true, name: true, type: true, externalChannelId: true },
  },
} satisfies Prisma.CrmBroadcastInclude;

/** Each recipient status's counter; PENDING has none. */
const COUNTER: Record<CrmRecipientStatus, string | null> = {
  PENDING: null,
  SENT: "sentCount",
  DELIVERED: "deliveredCount",
  READ: "readCount",
  FAILED: "failedCount",
  SKIPPED: "skippedCount",
};

export type TAudienceFilter = {
  channelId: string;
  channelType: "WHATSAPP" | "INSTAGRAM";
  /** Linked by its QR code: it reaches anyone, and can be told not to. */
  viaPhone: boolean;
  /** Only whoever wrote to this number before. */
  onlyKnown: boolean;
  filterStages: string[];
  filterTags: string[];
  /**
   * Instagram only takes a message within 24 hours of the contact's last;
   * set, only contacts inside that window count. Unset, every contact who
   * has talked to the channel does, and the closed ones are skipped at send.
   */
  windowStart: Date | null;
};

const wroteTo = (channelId: string) => ({
  channelId,
  lastInboundAt: { not: null },
});

/**
 * Who a filtered campaign reaches: contacts the channel can address, with
 * one of the labels and one of the tags when either is given. Never the
 * sample shop's.
 */
export function audienceWhere(
  filter: TAudienceFilter
): Prisma.CrmContactWhereInput {
  return {
    NOT: { id: { startsWith: SAMPLE_PREFIX } },
    // Nobody writes to people they cannot see.
    AND: Sight.people(),
    ...(filter.channelType === "WHATSAPP"
      ? {
          isGroup: false,
          OR: [
            { noWhatsapp: { not: null } },
            // An address without a number behind it works only where it came from.
            filter.viaPhone
              ? { conversations: { some: { channelId: filter.channelId } } }
              : {
                  waUserId: { not: null },
                  NOT: { waUserId: { contains: "@" } },
                },
          ],
          ...(filter.viaPhone && filter.onlyKnown
            ? { conversations: { some: wroteTo(filter.channelId) } }
            : {}),
        }
      : {
          instagramId: { not: null },
          conversations: {
            some: {
              channelId: filter.channelId,
              ...(filter.windowStart
                ? { lastInboundAt: { gte: filter.windowStart } }
                : {}),
            },
          },
        }),
    ...(filter.filterStages.length > 0
      ? { stageId: { in: filter.filterStages } }
      : {}),
    ...(filter.filterTags.length > 0
      ? { tags: { hasSome: filter.filterTags } }
      : {}),
  };
}

export async function countAudience(where: Prisma.CrmContactWhereInput) {
  return prisma.crmContact.count({ where });
}

export async function sampleAudience(where: Prisma.CrmContactWhereInput) {
  return prisma.crmContact.findMany({
    where,
    select: { id: true, name: true, noWhatsapp: true },
    orderBy: { lastUpdated: "desc" },
    take: 5,
  });
}

const AUDIENCE_SELECT = {
  id: true,
  name: true,
  email: true,
  noWhatsapp: true,
} satisfies Prisma.CrmContactSelect;

export async function listAudience(where: Prisma.CrmContactWhereInput) {
  return prisma.crmContact.findMany({
    where,
    select: AUDIENCE_SELECT,
    orderBy: { id: "asc" },
    take: MAX_AUDIENCE + 1,
  });
}

export async function findContactsByPhones(phones: string[]) {
  const found = [];
  for (let i = 0; i < phones.length; i += RECIPIENT_CHUNK) {
    found.push(
      ...(await prisma.crmContact.findMany({
        where: { noWhatsapp: { in: phones.slice(i, i + RECIPIENT_CHUNK) } },
        select: AUDIENCE_SELECT,
      }))
    );
  }
  return found;
}

/** How many of these numbers have written to this account before. */
export async function countKnown(channelId: string, phones: string[]) {
  let known = 0;
  for (let i = 0; i < phones.length; i += RECIPIENT_CHUNK) {
    known += await prisma.crmContact.count({
      where: {
        noWhatsapp: { in: phones.slice(i, i + RECIPIENT_CHUNK) },
        conversations: { some: wroteTo(channelId) },
      },
    });
  }
  return known;
}

export async function createContacts(
  contacts: { name: string; noWhatsapp: string }[]
) {
  const stageId = await firstStage();
  for (let i = 0; i < contacts.length; i += RECIPIENT_CHUNK) {
    await prisma.crmContact.createMany({
      data: contacts.slice(i, i + RECIPIENT_CHUNK).map((contact) => ({
        id: ulid(),
        name: contact.name,
        noWhatsapp: contact.noWhatsapp,
        category: "WHATSAPP" as const,
        stageId,
      })),
      // A number added since it was looked up stays as it is.
      skipDuplicates: true,
    });
  }
}

/** The campaign and every recipient, in one transaction. */
export async function create(
  data: Omit<Prisma.CrmBroadcastUncheckedCreateInput, "id">,
  recipients: { contactId: string; variables: Record<string, string> }[]
) {
  const id = ulid();
  await prisma.$transaction(
    async (tx) => {
      await tx.crmBroadcast.create({
        data: { id, ...data, totalRecipients: recipients.length },
      });
      for (let i = 0; i < recipients.length; i += RECIPIENT_CHUNK) {
        await tx.crmBroadcastRecipient.createMany({
          data: recipients.slice(i, i + RECIPIENT_CHUNK).map((recipient) => ({
            id: ulid(),
            broadcastId: id,
            contactId: recipient.contactId,
            variables: recipient.variables,
          })),
        });
      }
    },
    { timeout: 120_000 }
  );
  return id;
}

export async function listAll(platform?: CrmPlatform) {
  return prisma.crmBroadcast.findMany({
    where: {
      ...(platform ? { channel: { type: platform } } : {}),
      ...Sight.ofAccounts(),
    },
    include: BROADCAST_INCLUDE,
    orderBy: { createdAt: "desc" },
    take: 500,
  });
}

export async function findById(id: string) {
  return prisma.crmBroadcast.findUnique({
    where: { id },
    include: BROADCAST_INCLUDE,
  });
}

export async function listRecipients(
  broadcastId: string,
  query: { page: number; limit: number; status?: CrmRecipientStatus }
) {
  const where = {
    broadcastId,
    ...(query.status ? { status: query.status } : {}),
  };
  const [recipients, total] = await prisma.$transaction([
    prisma.crmBroadcastRecipient.findMany({
      where,
      select: {
        id: true,
        status: true,
        sentAt: true,
        deliveredAt: true,
        readAt: true,
        errorMessage: true,
        contact: { select: { id: true, name: true, noWhatsapp: true } },
      },
      orderBy: { id: "asc" },
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
    prisma.crmBroadcastRecipient.count({ where }),
  ]);
  return { recipients, total, page: query.page, limit: query.limit };
}

/** Moves a campaign on only from one of `from`; false when it was not there. */
export async function transition(
  id: string,
  from: CrmBroadcastStatus[],
  data: Prisma.CrmBroadcastUncheckedUpdateManyInput
) {
  const { count } = await prisma.crmBroadcast.updateMany({
    where: { id, status: { in: from } },
    data,
  });
  return count === 1;
}

/** Campaigns with something to send now, oldest first. */
export async function listDue(now: Date) {
  return prisma.crmBroadcast.findMany({
    where: {
      status: { in: ["QUEUED", "RUNNING"] },
      OR: [{ scheduledAt: null }, { scheduledAt: { lte: now } }],
    },
    select: { id: true, channelId: true },
    orderBy: { createdAt: "asc" },
    take: 500,
  });
}

/** Takes the campaign's lease when it is free, abandoned or already ours. */
export async function acquireLease(
  id: string,
  owner: string,
  staleBefore: Date
) {
  const { count } = await prisma.crmBroadcast.updateMany({
    where: {
      id,
      status: { in: ["QUEUED", "RUNNING"] },
      OR: [
        { lockedAt: null },
        { lockedAt: { lt: staleBefore } },
        { lockedBy: owner },
      ],
    },
    data: { lockedAt: new Date(), lockedBy: owner },
  });
  return count === 1;
}

/** Extends the lease; false when another process has taken it. */
export async function renewLease(id: string, owner: string) {
  const { count } = await prisma.crmBroadcast.updateMany({
    where: { id, lockedBy: owner },
    data: { lockedAt: new Date() },
  });
  return count === 1;
}

export async function releaseLease(id: string, owner: string) {
  await prisma.crmBroadcast.updateMany({
    where: { id, lockedBy: owner },
    data: { lockedAt: null, lockedBy: null },
  });
}

export async function statusOf(id: string) {
  const row = await prisma.crmBroadcast.findUnique({
    where: { id },
    select: { status: true },
  });
  return row?.status ?? null;
}

/**
 * Claims up to `size` pending recipients for one batch. A claim is a token,
 * so two processes can never both send to the same row; a claim older than
 * `staleBefore` was left by a crash and is taken over.
 */
export async function claimBatch(
  broadcastId: string,
  token: string,
  staleBefore: Date,
  size: number
) {
  const claimable = {
    broadcastId,
    status: "PENDING" as const,
    OR: [{ claimedAt: null }, { claimedAt: { lt: staleBefore } }],
  };
  const ids = await prisma.crmBroadcastRecipient.findMany({
    where: claimable,
    select: { id: true },
    orderBy: { id: "asc" },
    take: size,
  });
  if (ids.length === 0) return [];
  await prisma.crmBroadcastRecipient.updateMany({
    where: { ...claimable, id: { in: ids.map((row) => row.id) } },
    data: { claimedAt: new Date(), claimedBy: token },
  });
  return prisma.crmBroadcastRecipient.findMany({
    where: { broadcastId, claimedBy: token, status: "PENDING" },
    select: {
      id: true,
      variables: true,
      contact: {
        select: {
          id: true,
          name: true,
          email: true,
          noWhatsapp: true,
          waUserId: true,
          instagramId: true,
        },
      },
    },
    orderBy: { id: "asc" },
  });
}

/** Hands claimed rows back, untouched, for a later batch. */
export async function unclaim(ids: string[]) {
  if (ids.length === 0) return;
  await prisma.crmBroadcastRecipient.updateMany({
    where: { id: { in: ids }, status: "PENDING" },
    data: { claimedAt: null, claimedBy: null },
  });
}

/**
 * Moves one recipient from `from` to `to` and its campaign's counters with
 * it, atomically. False when the row was no longer in `from` (a receipt that
 * arrived twice, or out of order).
 */
export async function moveRecipient(
  recipient: { id: string; broadcastId: string },
  from: CrmRecipientStatus[],
  to: CrmRecipientStatus,
  data: Omit<
    Prisma.CrmBroadcastRecipientUncheckedUpdateManyInput,
    "status"
  > = {}
) {
  return prisma.$transaction(async (tx) => {
    const current = await tx.crmBroadcastRecipient.findUnique({
      where: { id: recipient.id },
      select: { status: true },
    });
    if (!current || !from.includes(current.status)) return false;
    const { count } = await tx.crmBroadcastRecipient.updateMany({
      where: { id: recipient.id, status: current.status },
      data: { ...data, status: to },
    });
    if (count !== 1) return false;
    const down = COUNTER[current.status];
    const up = COUNTER[to];
    if (down !== up) {
      await tx.crmBroadcast.update({
        where: { id: recipient.broadcastId },
        data: {
          ...(down ? { [down]: { decrement: 1 } } : {}),
          ...(up ? { [up]: { increment: 1 } } : {}),
        },
      });
    }
    return true;
  });
}

export async function findRecipientByExternalId(externalMessageId: string) {
  return prisma.crmBroadcastRecipient.findFirst({
    where: { externalMessageId },
    select: { id: true, broadcastId: true, status: true },
  });
}

export async function countPending(broadcastId: string) {
  return prisma.crmBroadcastRecipient.count({
    where: { broadcastId, status: "PENDING" },
  });
}

/** Sets every counter from the rows themselves, for a campaign that ended. */
export async function recount(broadcastId: string) {
  const groups = await prisma.crmBroadcastRecipient.groupBy({
    by: ["status"],
    where: { broadcastId },
    _count: { _all: true },
  });
  const counts = {
    sentCount: 0,
    deliveredCount: 0,
    readCount: 0,
    failedCount: 0,
    skippedCount: 0,
  };
  for (const group of groups) {
    const field = COUNTER[group.status] as keyof typeof counts | null;
    if (field) counts[field] = group._count._all;
  }
  await prisma.crmBroadcast.update({
    where: { id: broadcastId },
    data: counts,
  });
}

export type TClaimedRecipient = Awaited<ReturnType<typeof claimBatch>>[number];

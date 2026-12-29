import { CRM_AI_LANGUAGE_AUTO } from "@palaloe/contracts";
import { ulid } from "ulid";
import type {
  CrmAiAudience,
  CrmReplyGuardMode,
  Prisma,
} from "$generated/prisma/client/client";
import { prisma } from "$pkg/prisma";
import type { TAiPlatform } from "./ai-prompt";
import type { TAgentListQuery } from "./crm.validation";

export const AI_CONFIG_ID = "default";

// --- Agents ---------------------------------------------------------------

export async function listAgents(query: TAgentListQuery) {
  const where: Prisma.CrmAiAgentWhereInput = {};
  if (query.agentType) where.agentType = query.agentType;
  if (query.isActive !== undefined) where.isActive = query.isActive;
  if (query.search) {
    where.OR = [
      { name: { contains: query.search, mode: "insensitive" } },
      { description: { contains: query.search, mode: "insensitive" } },
    ];
  }
  const [entries, totalData] = await Promise.all([
    prisma.crmAiAgent.findMany({
      where,
      orderBy: [{ [query.orderKey]: query.orderRule }, { id: "asc" }],
      skip: (query.page - 1) * query.rows,
      take: query.rows,
    }),
    prisma.crmAiAgent.count({ where }),
  ]);
  return {
    entries,
    totalData,
    totalPage: Math.max(1, Math.ceil(totalData / query.rows)),
  };
}

export async function findAgent(id: string) {
  return prisma.crmAiAgent.findUnique({ where: { id } });
}

/** The number customers know the shop by. */
export async function ownNumber(): Promise<string | null> {
  const channel = await prisma.crmChannel.findFirst({
    where: { type: "WHATSAPP", phone: { not: null } },
    orderBy: { createdAt: "asc" },
    select: { phone: true },
  });
  return channel?.phone ?? null;
}

/** What the AI speaks here: the first agent's language that was given one. */
export async function spokenLanguage(): Promise<string | null> {
  const agent = await prisma.crmAiAgent.findFirst({
    where: { isActive: true, language: { not: CRM_AI_LANGUAGE_AUTO } },
    orderBy: { createdAt: "asc" },
    select: { language: true },
  });
  return agent?.language ?? null;
}

export async function createAgent(
  data: Omit<Prisma.CrmAiAgentCreateInput, "id" | "channels">
) {
  return prisma.crmAiAgent.create({ data: { id: ulid(), ...data } });
}

export async function updateAgent(
  id: string,
  data: Prisma.CrmAiAgentUpdateInput
) {
  return prisma.crmAiAgent.update({ where: { id }, data });
}

export async function removeAgent(id: string) {
  // Channels using it fall back to the defaults (onDelete: SetNull).
  return prisma.crmAiAgent.delete({ where: { id } });
}

// --- Defaults -------------------------------------------------------------

/** The single defaults row, created with the schema defaults on first read. */
export async function getConfig() {
  const where = { id: AI_CONFIG_ID };
  const row = await prisma.crmAiConfig.findUnique({ where });
  if (row) return row;
  // Several may ask at once on a new install; one of them makes it.
  await prisma.crmAiConfig.createMany({ data: where, skipDuplicates: true });
  return prisma.crmAiConfig.findUniqueOrThrow({ where });
}

export async function updateConfig(
  data: Omit<Prisma.CrmAiConfigCreateInput, "id">
) {
  return prisma.crmAiConfig.upsert({
    where: { id: AI_CONFIG_ID },
    create: { id: AI_CONFIG_ID, ...data },
    update: data,
  });
}

// --- Channels -------------------------------------------------------------

const CHANNEL_INCLUDE = {
  agentConfig: { select: { id: true, name: true } },
  // Never the tokens: only what the Accounts page shows.
  marketplaceShop: {
    select: {
      platform: true,
      shopId: true,
      region: true,
      status: true,
      authorizationExpiresAt: true,
      accessTokenExpiresAt: true,
      lastError: true,
      lastRefreshedAt: true,
      lastSyncedAt: true,
    },
  },
} satisfies Prisma.CrmChannelInclude;

export async function listChannels() {
  return prisma.crmChannel.findMany({
    include: CHANNEL_INCLUDE,
    orderBy: { createdAt: "asc" },
  });
}

export async function findChannel(id: string) {
  return prisma.crmChannel.findUnique({
    where: { id },
    include: CHANNEL_INCLUDE,
  });
}

export async function setChannelAgent(
  id: string,
  agentConfigId: string | null
) {
  return prisma.crmChannel.update({
    where: { id },
    data: { agentConfigId },
    include: CHANNEL_INCLUDE,
  });
}

export async function setChannelAutomation(
  id: string,
  data: {
    chatbotEnabled?: boolean;
    replyGuardMode?: CrmReplyGuardMode;
    answersGroups?: boolean;
    answersNewGroups?: boolean;
    callWords?: string[];
    answersTo?: CrmAiAudience;
  }
) {
  return prisma.$transaction(async (tx) => {
    const groups = { channelId: id, contact: { isGroup: true } };
    if (data.answersNewGroups !== undefined) {
      // It is about those to come: the ones that are there stay as they are.
      for (const isOn of [true, false]) {
        await tx.crmConversation.updateMany({
          where: {
            ...groups,
            answersHere: null,
            channel: { answersNewGroups: isOn },
          },
          data: { answersHere: isOn },
        });
      }
    }
    const channel = await tx.crmChannel.update({
      where: { id },
      data,
      include: CHANNEL_INCLUDE,
    });
    // Threads the AI was answering go to the team when it is switched off,
    // or they would wait for a reply nobody sends.
    if (data.chatbotEnabled === false) {
      await tx.crmConversation.updateMany({
        where: { channelId: id, status: "AI_HANDLED" },
        data: { status: "AGENT_HANDLED" },
      });
    }
    // A group is not waiting for anyone, so those there are go along at once, but for
    // those someone took it out of.
    const isInGroups = channel.chatbotEnabled && channel.answersGroups;
    if (
      data.answersGroups !== undefined ||
      (data.chatbotEnabled && isInGroups)
    ) {
      await tx.crmConversation.updateMany({
        where: {
          ...groups,
          ...(isInGroups
            ? {
                status: "AGENT_HANDLED",
                OR: [
                  { answersHere: true },
                  // Nobody chose: unless someone on the team has it.
                  ...(channel.answersNewGroups
                    ? [{ answersHere: null, assignedTo: null }]
                    : []),
                ],
              }
            : { status: "AI_HANDLED" }),
        },
        data: { status: isInGroups ? "AI_HANDLED" : "AGENT_HANDLED" },
      });
    }
    return channel;
  });
}

// --- Reply guard log ------------------------------------------------------

export async function addGuardLog(data: {
  channelId: string;
  conversationId: string;
  platform: TAiPlatform;
  mode: CrmReplyGuardMode;
  verdict: string;
  silenced: boolean;
  topScore: number | null;
  message: string;
}) {
  return prisma.crmReplyGuardLog.create({ data: { id: ulid(), ...data } });
}

export async function guardLogs(channelId: string, since: Date, take: number) {
  const where = { channelId, createdAt: { gte: since } };
  const [entries, byVerdict, silenced] = await Promise.all([
    prisma.crmReplyGuardLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take,
    }),
    prisma.crmReplyGuardLog.groupBy({
      by: ["verdict"],
      where,
      _count: { _all: true },
    }),
    prisma.crmReplyGuardLog.count({ where: { ...where, silenced: true } }),
  ]);
  return {
    entries,
    byVerdict: byVerdict.map((row) => ({
      verdict: row.verdict,
      count: row._count._all,
    })),
    silenced,
  };
}

/** Keeps the guard log to a few months. */
export async function pruneGuardLogs(before: Date) {
  return prisma.crmReplyGuardLog.deleteMany({
    where: { createdAt: { lt: before } },
  });
}

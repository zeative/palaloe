import {
  type crmGroupsSchema,
  GROUPS_MAX,
  isViaPhone,
  type TCrmGroup,
} from "@palaloe/contracts";
import type { z } from "zod";
import type { CrmChannel } from "$generated/prisma/client/client";
import { fail, ok, type Result } from "$lib/result";
import { prisma } from "$pkg/prisma";
import * as AiSettingsRepository from "./ai-settings.repository";
import { isOfTeam } from "./person";
import * as Realtime from "./realtime";

/**
 * Whom the AI answers on an account where it is on: which of its groups, and whose
 * private chats. That is where a chat starts out. Whoever looks after one can still
 * give it to the AI, or take it back.
 */

type TReach = Pick<
  CrmChannel,
  "id" | "answersGroups" | "answersNewGroups" | "answersTo"
>;

export async function isFor(
  { id: channelId, answersGroups, answersNewGroups, answersTo }: TReach,
  contactId: string
): Promise<boolean> {
  const contact = await prisma.crmContact.findUnique({
    where: { id: contactId },
  });
  if (contact?.isGroup) {
    if (!answersGroups) return false;
    const chat = await prisma.crmConversation.findUnique({
      where: { channelId_contactId: { channelId, contactId } },
      select: { answersHere: true },
    });
    return chat?.answersHere ?? answersNewGroups;
  }
  if (answersTo === "EVERYONE" || !contact) return answersTo === "EVERYONE";
  const { team } = await AiSettingsRepository.getConfig();
  return isOfTeam(team, { platform: contact.category, contact });
}

/**
 * Those that are there already, on accounts where it only answers the team: theirs go
 * to it, unless a person has them, and the others to the people. Only of `people` when
 * they are given.
 */
export async function settle({
  channelId,
  people,
}: {
  channelId?: string;
  people?: string[];
}): Promise<void> {
  const { team } = await AiSettingsRepository.getConfig();
  const chats = await prisma.crmConversation.findMany({
    where: {
      ...(channelId ? { channelId } : {}),
      channel: { answersTo: "TEAM", chatbotEnabled: true },
      contact: { isGroup: false },
      OR: [
        { status: "AI_HANDLED" },
        { status: "AGENT_HANDLED", assignedTo: null },
      ],
    },
    select: { id: true, platform: true, status: true, contact: true },
  });
  for (const status of ["AI_HANDLED", "AGENT_HANDLED"] as const) {
    const ids = chats
      .filter(
        (chat) =>
          chat.status !== status &&
          (!people || isOfTeam(people, chat)) &&
          isOfTeam(team, chat) === (status === "AI_HANDLED")
      )
      .map(({ id }) => id);
    if (ids.length === 0) continue;
    await prisma.crmConversation.updateMany({
      where: { id: { in: ids } },
      data: { status },
    });
  }
}

// --- Its groups --------------------------------------------------------------------------

const groupsOf = (channelId: string) => ({
  channelId,
  contact: { isGroup: true },
});

export async function groups(channelId: string): Promise<Result<TCrmGroup[]>> {
  const rows = await prisma.crmConversation.findMany({
    where: groupsOf(channelId),
    orderBy: { lastMessageAt: "desc" },
    take: GROUPS_MAX,
    select: {
      id: true,
      status: true,
      lastMessageAt: true,
      contact: { select: { name: true, avatarUrl: true } },
    },
  });
  return ok(
    rows.map(({ id, status, lastMessageAt, contact }) => ({
      id,
      ...contact,
      isOn: status === "AI_HANDLED",
      lastMessageAt: lastMessageAt.toISOString(),
    }))
  );
}

export async function setGroups(
  channelId: string,
  { ids, isOn }: z.output<typeof crmGroupsSchema>
): Promise<Result<TCrmGroup[]>> {
  const channel = await prisma.crmChannel.findUnique({
    where: { id: channelId },
  });
  if (!channel) return fail("Channel not found", 404);
  if (!isViaPhone(channel)) {
    return fail("Only a number linked by its QR code has groups", 422);
  }
  const where = { ...groupsOf(channelId), ...(ids ? { id: { in: ids } } : {}) };
  const isLive = channel.chatbotEnabled && channel.answersGroups;
  await prisma.crmConversation.updateMany({
    where,
    data: {
      answersHere: isOn,
      ...(isOn && !isLive
        ? {}
        : { status: isOn ? "AI_HANDLED" : "AGENT_HANDLED" }),
    },
  });
  if (ids?.length === 1 && (isLive || !isOn)) {
    Realtime.publish("WHATSAPP", "conversation_updated", {
      conversationId: ids[0] as string,
      status: isOn ? "AI_HANDLED" : "AGENT_HANDLED",
    });
  }
  return groups(channelId);
}

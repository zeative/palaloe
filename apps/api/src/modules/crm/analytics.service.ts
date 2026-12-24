import type { TCrmAnalyticsRange } from "@palaloe/contracts";
import { ok, type Result } from "$lib/result";
import * as ConversationRepository from "./conversation.repository";

/** The store works on Jakarta time (UTC+7, no daylight saving). */
const JAKARTA_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Midnight in Jakarta, as an instant, of the day `at` falls on there. */
function jakartaMidnight(at: Date): Date {
  const local = new Date(at.getTime() + JAKARTA_OFFSET_MS);
  local.setUTCHours(0, 0, 0, 0);
  return new Date(local.getTime() - JAKARTA_OFFSET_MS);
}

export function rangeStart(range: TCrmAnalyticsRange, now = new Date()): Date {
  const today = jakartaMidnight(now);
  if (range === "today") return today;
  if (range === "month") {
    const local = new Date(today.getTime() + JAKARTA_OFFSET_MS);
    local.setUTCDate(1);
    return new Date(local.getTime() - JAKARTA_OFFSET_MS);
  }
  return new Date(today.getTime() - (Number(range) - 1) * DAY_MS);
}

function jakartaDay(at: Date): string {
  return new Date(at.getTime() + JAKARTA_OFFSET_MS).toISOString().slice(0, 10);
}

const percent = (part: number, whole: number) =>
  whole > 0 ? Math.round((part / whole) * 100) : 0;

function customerName(
  contact: {
    name: string;
    noWhatsapp: string | null;
    instagramUsername: string | null;
  } | null
): string {
  return (
    contact?.name ||
    contact?.noWhatsapp ||
    (contact?.instagramUsername ? `@${contact.instagramUsername}` : "") ||
    "Unknown"
  );
}

/** Everything Palaloe dashboard shows, in one response. */
export async function overview(
  range: TCrmAnalyticsRange
): Promise<Result<unknown>> {
  const now = new Date();
  const since = rangeStart(range, now);

  const [
    bySender,
    active,
    openEscalations,
    byPlatform,
    daily,
    escalated,
    recent,
  ] = await Promise.all([
    ConversationRepository.countMessagesBySender(since),
    ConversationRepository.countActiveConversations(since),
    ConversationRepository.countByStatus("ESCALATED"),
    ConversationRepository.countActiveByPlatform(since),
    ConversationRepository.dailyMessageCounts(since),
    ConversationRepository.listByStatus("ESCALATED", 5),
    ConversationRepository.listRecent(8),
  ]);

  const aiReplies = bySender.AI ?? 0;
  const agentReplies = bySender.AGENT ?? 0;
  const replies = aiReplies + agentReplies;

  // One point per Jakarta day in the range, zeros included.
  const trend = new Map<
    string,
    { date: string; incoming: number; ai: number; agent: number }
  >();
  for (let at = since.getTime(); at <= now.getTime(); at += DAY_MS) {
    const date = jakartaDay(new Date(at));
    trend.set(date, { date, incoming: 0, ai: 0, agent: 0 });
  }
  for (const row of daily) {
    const point = trend.get(row.day);
    if (!point) continue;
    const count = Number(row.count);
    if (row.sender === "USER") point.incoming += count;
    else if (row.sender === "AI") point.ai += count;
    else if (row.sender === "AGENT") point.agent += count;
  }

  const platformTotal = byPlatform.reduce(
    (sum, row) => sum + row._count._all,
    0
  );

  return ok({
    range,
    since: since.toISOString(),
    generatedAt: now.toISOString(),
    kpis: {
      incomingMessages: bySender.USER ?? 0,
      activeConversations: active,
      aiReplies,
      agentReplies,
      aiReplyShare: percent(aiReplies, replies),
      agentReplyShare: percent(agentReplies, replies),
      openEscalations,
    },
    trend: [...trend.values()],
    platforms: byPlatform
      .map((row) => ({
        platform: row.platform,
        count: row._count._all,
        share: percent(row._count._all, platformTotal),
      }))
      .sort((a, b) => b.count - a.count),
    escalations: escalated.map((conversation) => ({
      conversationId: conversation.id,
      platform: conversation.platform,
      customerName: customerName(conversation.contact),
      reason: conversation.escalationReason,
      at: conversation.lastMessageAt.toISOString(),
    })),
    recent: recent.map((conversation) => {
      const last = conversation.messages[0];
      return {
        conversationId: conversation.id,
        platform: conversation.platform,
        status: conversation.status,
        customerName: customerName(conversation.contact),
        lastMessage:
          last?.content || (last?.mediaType ? `[${last.mediaType}]` : ""),
        lastSender: last?.sender ?? null,
        at: (last?.createdAt ?? conversation.lastMessageAt).toISOString(),
      };
    }),
  });
}

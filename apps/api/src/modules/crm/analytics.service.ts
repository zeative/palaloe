import type {
  TCrmAnalyticsRange,
  TCrmOverview,
  TCrmVolumePoint,
} from "@palaloe/contracts";
import { ok, type Result } from "$lib/result";
import * as ConversationRepository from "./conversation.repository";
import * as Deals from "./deals.service";

/** The store works on Jakarta time (UTC+7, no daylight saving). */
const JAKARTA_OFFSET_MS = 7 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** How finely each range is drawn: enough strokes to see a day's rhythm. */
const STEPS: Record<TCrmAnalyticsRange, TCrmOverview["step"]> = {
  today: "hour",
  "7": "hour",
  "30": "quarter",
  month: "quarter",
  "90": "day",
};
const STEP_MS = { hour: HOUR_MS, quarter: 6 * HOUR_MS, day: DAY_MS } as const;
/** The busy hours need a few of each weekday to say anything. */
const HOURS_WINDOW_MS = 28 * DAY_MS;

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

/** Everything the dashboard shows, in one response. */
export async function overview(
  range: TCrmAnalyticsRange,
  { deals: withDeals, chats: withChats }: { deals: boolean; chats: boolean }
): Promise<Result<TCrmOverview>> {
  const now = new Date();
  const since = rangeStart(range, now);
  const step = STEPS[range];
  const stepMs = STEP_MS[step];
  const before = new Date(since.getTime() - (now.getTime() - since.getTime()));
  const hoursSince = new Date(
    Math.min(
      since.getTime(),
      jakartaMidnight(now).getTime() - HOURS_WINDOW_MS + DAY_MS
    )
  );

  const [
    bySender,
    incomingBefore,
    active,
    openEscalations,
    byPlatform,
    byStep,
    byHour,
    escalated,
    hasChats,
    deals,
  ] = await Promise.all([
    ConversationRepository.countMessagesBySender(since),
    ConversationRepository.countIncoming(before, since),
    ConversationRepository.countActiveConversations(since),
    ConversationRepository.countByStatus("ESCALATED"),
    ConversationRepository.countActiveByPlatform(since),
    ConversationRepository.messageCountsByStep(since, stepMs / 1000),
    ConversationRepository.incomingByHour(hoursSince),
    // Who they are and what they want is in the inbox.
    withChats ? ConversationRepository.listByStatus("ESCALATED", 5) : [],
    ConversationRepository.any(),
    withDeals ? Deals.totals(before, since) : null,
  ]);

  const aiReplies = bySender.AI ?? 0;
  const agentReplies = bySender.AGENT ?? 0;
  const replies = aiReplies + agentReplies;

  // One point per step to the end of today, zeros included, so the drawing is
  // as wide in the morning as in the evening.
  const end = jakartaMidnight(now).getTime() + DAY_MS;
  const trend: TCrmVolumePoint[] = [];
  for (let at = since.getTime(); at < end; at += stepMs) {
    trend.push({
      at: new Date(at).toISOString(),
      incoming: 0,
      ai: 0,
      agent: 0,
    });
  }
  for (const row of byStep) {
    const point = trend[row.step];
    if (!point) continue;
    const count = Number(row.count);
    if (row.sender === "USER") point.incoming += count;
    else if (row.sender === "AI") point.ai += count;
    else if (row.sender === "AGENT") point.agent += count;
  }

  const hours = Array.from({ length: 7 }, () => Array<number>(24).fill(0));
  for (const row of byHour) {
    const day = hours[row.day - 1];
    if (day) day[row.hour] = Number(row.count);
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
      incomingBefore,
      activeConversations: active,
      aiReplies,
      agentReplies,
      aiReplyShare: percent(aiReplies, replies),
      agentReplyShare: percent(agentReplies, replies),
      openEscalations,
    },
    step,
    trend,
    hours,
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
    deals,
    hasChats,
  });
}

"use client";

import { CHANNEL_PLATFORM } from "@/constants/platforms";
import { useChatCounts } from "@/services/inbox";
import { cn } from "@/utils/classname";
import { INBOX_AREA, type TNavArea } from "../_constants/nav";

export type TWaiting = { unread: number; escalated: number };
export const NOTHING: TWaiting = { unread: 0, escalated: 0 };

/** Red for chats the AI handed over, saffron for unread ones. */
export const waitingLook = (waiting: TWaiting) =>
  waiting.escalated > 0
    ? "bg-destructive text-destructive-foreground"
    : "bg-brand text-brand-foreground";

/** What waits in an area: its account's or channel's chats, or everyone's in the inbox. */
export function useWaiting() {
  const { data: counts } = useChatCounts();
  return (area: TNavArea, accountId?: string): TWaiting => {
    if (!counts) return NOTHING;
    if (accountId) return counts.accounts[accountId] ?? NOTHING;
    if (area.channel) return counts.platforms[CHANNEL_PLATFORM[area.channel]];
    if (area.id !== INBOX_AREA.id) return NOTHING;
    return Object.values(counts.platforms).reduce((sum, platform) => ({
      unread: sum.unread + platform.unread,
      escalated: sum.escalated + platform.escalated,
    }));
  };
}

/** How many are waiting. One number at a time, the more urgent one. */
export function WaitingCount({
  waiting,
  className,
}: {
  waiting: TWaiting;
  className?: string;
}) {
  const count = waiting.escalated || waiting.unread;
  if (count === 0) return null;
  return (
    <span
      className={cn(
        "grid h-4 min-w-4 place-items-center rounded-full px-1 text-[10px] leading-none font-semibold tabular-nums",
        waitingLook(waiting),
        className,
      )}
    >
      {count > 99 ? "99+" : count}
      <span className="sr-only">
        {waiting.escalated > 0 ? " escalated" : " unread"}
      </span>
    </span>
  );
}

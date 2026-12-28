/**
 * What the AI was asked and paid for without a message to show for it: an answer that
 * was held back or came too late, and the time it spends on a call. The messages it
 * sent are counted in the database; these are counted here, for the limits of a day.
 *
 * Kept in this process. A restart forgets them, and nothing else.
 */

const DAY_MS = 24 * 60 * 60_000;
const MAX_KEPT = 100_000;
const spent: { at: number; conversationId: string }[] = [];

export function note(conversationId: string, now = Date.now()): void {
  spent.push({ at: now, conversationId });
  let old = 0;
  while (old < spent.length && now - (spent[old]?.at ?? 0) > DAY_MS) old++;
  if (spent.length - old > MAX_KEPT) old = spent.length - MAX_KEPT;
  if (old > 0) spent.splice(0, old);
}

/** Since then, in one chat or in all of them. */
export const since = (from: Date, conversationId?: string): number =>
  spent.reduce(
    (sum, one) =>
      one.at > from.getTime() &&
      (conversationId === undefined || one.conversationId === conversationId)
        ? sum + 1
        : sum,
    0
  );

/** As after a start. */
export const forget = () => {
  spent.length = 0;
};

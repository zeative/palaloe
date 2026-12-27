import { randomBytes } from "node:crypto";

/**
 * Something this process remembers for a short while, under a name nobody can
 * guess. It is handed out once and works once: a copy of it is worth nothing.
 *
 * They live in memory, which is enough while the API runs as one container.
 */
export function createTickets<T>(lastsMs: number, most = 1_000) {
  const kept = new Map<string, { value: T; expiresAt: number }>();

  /** What is behind it, or null when it is unknown or too old. */
  const look = (ticket: string | null | undefined, now = Date.now()) => {
    const entry = ticket ? kept.get(ticket) : undefined;
    return entry && entry.expiresAt > now ? entry.value : null;
  };

  return {
    look,
    mint(value: T, now = Date.now()): string {
      for (const [ticket, { expiresAt }] of kept) {
        if (expiresAt <= now) kept.delete(ticket);
      }
      // Oldest first: a Map keeps its order, and a flood cannot grow it.
      if (kept.size >= most) {
        const oldest = kept.keys().next().value;
        if (oldest !== undefined) kept.delete(oldest);
      }
      const ticket = randomBytes(32).toString("base64url");
      kept.set(ticket, { value, expiresAt: now + lastsMs });
      return ticket;
    },
    /** The same as `look`, and it is spent. */
    redeem(ticket: string | null | undefined, now = Date.now()): T | null {
      const value = look(ticket, now);
      if (ticket) kept.delete(ticket);
      return value;
    },
    clear: () => kept.clear(),
  };
}

import { randomBytes } from "node:crypto";

/**
 * Handshake tickets for Palaloe's live inbox socket.
 *
 * A browser cannot set an Authorization header on a WebSocket handshake, and
 * a session token in the `wss://` URL would end up in proxy access logs. So the
 * web app's server trades the session for a ticket (`GET /ws`), and
 * the browser opens the socket with that: opaque, single-use, and dead after
 * `TICKET_TTL_MS`, so a copy in a log is worth nothing.
 *
 * Tickets live in this process's memory. That is enough while the API runs as
 * one container; a second replica would need them (and the broadcast) in Redis.
 */

export const TICKET_TTL_MS = 30_000;

/** Ceiling on unredeemed tickets, so a flood of GET /ws cannot grow memory. */
export const MAX_OPEN_TICKETS = 1_000;

export type TTicketSession = {
  /** The session behind the ticket: when it ends, the socket is closed. */
  sessionId: string;
  /** In ms since epoch. */
  sessionExpiresAt: number;
  /** Whose it is. */
  userId: string;
};

type TTicketEntry = TTicketSession & { expiresAt: number };

const tickets = new Map<string, TTicketEntry>();

function prune(now: number) {
  for (const [ticket, entry] of tickets) {
    if (entry.expiresAt <= now) tickets.delete(ticket);
  }
}

/** Issues a ticket for an already-authenticated admin session. */
export function mintTicket(
  session: TTicketSession,
  now = Date.now()
): { ticket: string; expiresInMs: number } {
  prune(now);
  if (tickets.size >= MAX_OPEN_TICKETS) {
    // Oldest first: Map keeps insertion order.
    const oldest = tickets.keys().next().value;
    if (oldest !== undefined) tickets.delete(oldest);
  }
  const ticket = randomBytes(32).toString("base64url");
  tickets.set(ticket, { ...session, expiresAt: now + TICKET_TTL_MS });
  return { ticket, expiresInMs: TICKET_TTL_MS };
}

/** Burns the ticket and returns its session, or null if it is unknown or stale. */
export function redeemTicket(
  ticket: string | null | undefined,
  now = Date.now()
): TTicketSession | null {
  if (!ticket) return null;
  const entry = tickets.get(ticket);
  if (!entry) return null;
  tickets.delete(ticket);
  if (entry.expiresAt <= now || entry.sessionExpiresAt <= now) return null;
  return {
    sessionId: entry.sessionId,
    userId: entry.userId,
    sessionExpiresAt: entry.sessionExpiresAt,
  };
}

/** For tests. */
export function clearTickets() {
  tickets.clear();
}

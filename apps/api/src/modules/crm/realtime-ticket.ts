import type { TAccess } from "@palaloe/contracts";
import { createTickets } from "$lib/tickets";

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
  /** What their role opens, looked up again while the socket lives. */
  access: TAccess;
  /** The accounts they work in, as well; null for all of them. */
  channels: string[] | null;
  /** What of those is closed to them. */
  closed: string[];
};

const tickets = createTickets<TTicketSession>(TICKET_TTL_MS, MAX_OPEN_TICKETS);

/** Issues a ticket for an already-authenticated admin session. */
export const mintTicket = (
  session: TTicketSession,
  now = Date.now()
): { ticket: string; expiresInMs: number } => ({
  ticket: tickets.mint(session, now),
  expiresInMs: TICKET_TTL_MS,
});

/** Burns the ticket and returns its session, or null if it is unknown or stale. */
export function redeemTicket(
  ticket: string | null | undefined,
  now = Date.now()
): TTicketSession | null {
  const session = tickets.redeem(ticket, now);
  return session && session.sessionExpiresAt > now ? session : null;
}

/** For tests. */
export const clearTickets = tickets.clear;

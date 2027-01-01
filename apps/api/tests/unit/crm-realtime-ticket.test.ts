import { beforeEach, describe, expect, test } from "bun:test";
import { FULL_ACCESS } from "@palaloe/contracts";
import {
  clearTickets,
  MAX_OPEN_TICKETS,
  mintTicket,
  redeemTicket,
  TICKET_TTL_MS,
} from "$modules/crm/realtime-ticket";

/** Pure: the ticket store never touches the database. */
const NOW = 1_800_000_000_000;
const session = {
  sessionId: "01J00000000000000000000000",
  userId: "u1",
  access: FULL_ACCESS,
  channels: null,
  closed: [],
  sessionExpiresAt: NOW + 15 * 60 * 1000,
};

describe("CRM socket tickets", () => {
  beforeEach(() => clearTickets());

  test("a ticket opens one socket for its session", () => {
    const { ticket, expiresInMs } = mintTicket(session, NOW);
    expect(expiresInMs).toBe(TICKET_TTL_MS);
    expect(ticket.length).toBeGreaterThanOrEqual(40);
    expect(redeemTicket(ticket, NOW + 1)).toEqual(session);
  });

  test("a ticket is burned on first use", () => {
    const { ticket } = mintTicket(session, NOW);
    redeemTicket(ticket, NOW);
    expect(redeemTicket(ticket, NOW)).toBeNull();
  });

  test("a ticket dies after its TTL", () => {
    const { ticket } = mintTicket(session, NOW);
    expect(redeemTicket(ticket, NOW + TICKET_TTL_MS)).toBeNull();
  });

  test("a ticket is worthless once its session has expired", () => {
    const { ticket } = mintTicket(
      { ...session, sessionExpiresAt: NOW + 1_000 },
      NOW
    );
    expect(redeemTicket(ticket, NOW + 1_000)).toBeNull();
  });

  test("unknown, empty and missing tickets are refused", () => {
    expect(redeemTicket("not-a-ticket", NOW)).toBeNull();
    expect(redeemTicket("", NOW)).toBeNull();
    expect(redeemTicket(null, NOW)).toBeNull();
  });

  test("tickets are unguessable: no two alike", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 200; i++) seen.add(mintTicket(session, NOW).ticket);
    expect(seen.size).toBe(200);
  });

  test("the store is bounded: the oldest ticket gives way", () => {
    const first = mintTicket(session, NOW).ticket;
    for (let i = 0; i < MAX_OPEN_TICKETS; i++) mintTicket(session, NOW);
    expect(redeemTicket(first, NOW)).toBeNull();
  });
});

import type { TResponse } from "@palaloe/contracts";

/**
 * Handshake and reconnect plumbing for the live inbox socket. The API lets a
 * socket in with a single-use ticket, because a browser cannot set headers on
 * a WebSocket handshake.
 */

/** Close codes the backend uses when a socket's credential stops being valid. */
export const WS_CLOSE_UNAUTHENTICATED = 4401;

export const WS_BASE_RECONNECT_MS = 3000;
export const WS_MAX_RECONNECT_MS = 30000;
/** The session itself is bad — REST calls will bounce the user out anyway; idle here. */
export const WS_DENIED_RETRY_MS = 15000;
/** Server closed us for expiry/revocation: fetch a fresh ticket almost immediately. */
export const WS_AUTH_RECONNECT_MS = 1000;

export type WsTarget =
  | { status: "ok"; url: string }
  /** The session is over or not enough: back off, do not hammer. */
  | { status: "denied" }
  /** No ticket right now: try again with the usual backoff. */
  | { status: "unavailable" };

/** Asks this app's server for a ticket and the address to open with it. */
export async function resolveWsTarget(): Promise<WsTarget> {
  try {
    const response = await fetch("/api/ws-ticket", { cache: "no-store" });
    if (response.status === 401 || response.status === 403) {
      return { status: "denied" };
    }
    const { content } = (await response.json()) as TResponse<{ url: string }>;
    if (!content) return { status: "unavailable" };
    // Often a path: the page knows best how it was reached.
    const url = new URL(content.url, window.location.origin);
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    return { status: "ok", url: url.href };
  } catch {
    return { status: "unavailable" };
  }
}

/** Exponential backoff with jitter, so a backend restart doesn't get a thundering herd. */
export function wsReconnectDelay(attempt: number): number {
  const exponential = Math.min(
    WS_MAX_RECONNECT_MS,
    WS_BASE_RECONNECT_MS * 2 ** Math.max(0, attempt - 1),
  );
  const jitter = exponential * 0.2 * (Math.random() - 0.5);

  return Math.round(exponential + jitter);
}

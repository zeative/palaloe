import { apiPaths } from "@palaloe/contracts";
import type { ServerWebSocket, WebSocketHandler } from "bun";
import type {
  CrmConversationStatus,
  CrmDeliveryStatus,
  CrmPlatform,
} from "$generated/prisma/client/client";
import * as Sessions from "$modules/auth/sessions";
import { log } from "$pkg/logger";
import type * as ConversationRepository from "./conversation.repository";
import { redeemTicket, type TTicketSession } from "./realtime-ticket";

/**
 * Palaloe's live inbox: every admin with Palaloe open holds a socket on
 * `/ws`, and whatever changes a thread (a webhook, another admin's reply) is
 * pushed to all of them. Palaloe names events `<platform>:<event>`, e.g.
 * `whatsapp:message_received`, and only reads; nothing is accepted from a
 * socket but a keepalive ping.
 *
 * One process: sockets and tickets are in memory, which holds while the API
 * runs as a single container. A second replica needs a shared bus (Redis).
 */

/** The web app takes this as "get a new ticket", not "back off". */
export const WS_CLOSE_UNAUTHENTICATED = 4401;
/** Server shutdown: Palaloe reconnects with its normal backoff. */
const WS_CLOSE_GOING_AWAY = 1001;

/** How often open sockets are checked against their session. */
const SESSION_CHECK_MS = 30_000;
/** A client only ever sends `{"event":"ping"}`. */
const MAX_CLIENT_MESSAGE_BYTES = 1024;

type TSocketData = TTicketSession;
type TSocket = ServerWebSocket<TSocketData>;

type TMessage = Awaited<
  ReturnType<typeof ConversationRepository.updateMessage>
>;
type TConversation = NonNullable<
  Awaited<ReturnType<typeof ConversationRepository.findForEvent>>
>;

/** What each event carries; the shapes Palaloe's handlers read. */
export type TCrmRealtimeEvents = {
  message_received: {
    conversation: TConversation;
    message: TMessage;
    isNewConversation: boolean;
  };
  message_sent: { conversationId: string; message: TMessage };
  message_updated: {
    conversationId: string;
    messageId: string;
    updates: Partial<TMessage>;
  };
  message_status_update: {
    conversationId: string;
    messageId: string;
    deliveryStatus: CrmDeliveryStatus;
    deliveryError?: string | null;
  };
  message_reaction: {
    conversationId: string;
    messageId: string;
    reactions: TMessage["reactions"];
  };
  /** The AI is writing a reply in this thread, or has stopped. */
  ai_typing_start: { conversationId: string };
  ai_typing_stop: { conversationId: string };
  conversation_updated: {
    conversationId: string;
    status: CrmConversationStatus;
    assignedTo?: string | null;
    escalationReason?: string | null;
    escalationResolved?: boolean;
    escalationMessageId?: string | null;
    escalatedAt?: Date | null;
    unreadCount?: number;
  };
  /** Someone opened the thread: nothing in it is unread any more. */
  conversation_read: { conversationId: string };
};

const sockets = new Set<TSocket>();
let sessionTimer: ReturnType<typeof setInterval> | null = null;

const frame = (event: string, data: unknown) =>
  JSON.stringify({ event, data, timestamp: new Date().toISOString() });

/** Pushes an event to every open CRM. Never throws: realtime is best effort. */
export function publish<E extends keyof TCrmRealtimeEvents>(
  platform: CrmPlatform,
  event: E,
  data: TCrmRealtimeEvents[E]
) {
  if (sockets.size === 0) return;
  try {
    const message = frame(`${platform.toLowerCase()}:${event}`, data);
    for (const ws of sockets) ws.send(message);
  } catch (error) {
    log.error("Realtime publish failed", { event, error });
  }
}

export function isUpgradeRequest(req: Request): boolean {
  return (
    req.headers.get("upgrade")?.toLowerCase() === "websocket" &&
    new URL(req.url).pathname === apiPaths.site.realtime
  );
}

/** The part of Bun's server this needs; a stand-in in tests. */
type TUpgrader = {
  upgrade(req: Request, options: { data: TSocketData }): boolean;
};

/**
 * Opens a socket for a valid ticket. Bun wants `undefined` back once the
 * connection is upgraded, and a Response otherwise.
 */
export function upgrade(req: Request, server: TUpgrader): Response | undefined {
  const ticket = new URL(req.url).searchParams.get("ticket");
  const session = redeemTicket(ticket);
  if (!session) return new Response("Unauthorized", { status: 401 });
  if (server.upgrade(req, { data: session })) return undefined;
  return new Response("Expected a WebSocket upgrade", { status: 400 });
}

/**
 * Ends sockets whose session is over: signed out, expired, or its person
 * removed. The web app answers 4401 by asking for a new ticket, which checks
 * the session again.
 */
async function checkSessions() {
  let live: Set<string>;
  try {
    live = await Sessions.stillLive(
      [...sockets].map((ws) => ws.data.sessionId)
    );
  } catch (error) {
    // The database is unreachable: keep the sockets, check again later.
    log.warn("Live inbox sessions could not be checked", { error });
    return;
  }
  for (const ws of sockets) {
    if (!live.has(ws.data.sessionId)) {
      ws.close(WS_CLOSE_UNAUTHENTICATED, "Session over");
    }
  }
}

function startSessionChecks() {
  if (sessionTimer) return;
  sessionTimer = setInterval(() => void checkSessions(), SESSION_CHECK_MS);
  sessionTimer.unref?.();
}

function stopSessionChecks() {
  if (!sessionTimer) return;
  clearInterval(sessionTimer);
  sessionTimer = null;
}

export const websocket: WebSocketHandler<TSocketData> = {
  data: {} as TSocketData,
  maxPayloadLength: MAX_CLIENT_MESSAGE_BYTES,
  open(ws) {
    sockets.add(ws);
    startSessionChecks();
    ws.send(frame("connected", null));
  },
  message(ws, message) {
    if (typeof message !== "string") return;
    try {
      const parsed = JSON.parse(message) as { event?: unknown };
      if (parsed?.event === "ping") ws.send(frame("pong", null));
    } catch {
      // Not JSON: nothing a client should send. Ignore it.
    }
  },
  close(ws) {
    sockets.delete(ws);
    if (sockets.size === 0) stopSessionChecks();
  },
};

/** For graceful shutdown: tell every CRM to reconnect elsewhere / later. */
export function closeAll() {
  stopSessionChecks();
  for (const ws of sockets) ws.close(WS_CLOSE_GOING_AWAY, "Server restarting");
  sockets.clear();
}

/** How many CRMs are listening; for tests and logs. */
export const openSockets = () => sockets.size;

import {
  apiPaths,
  CALL_FRAME,
  can,
  type TCall,
  type TCompanyRef,
  type TFeature,
  type TFieldValues,
  type TTask,
} from "@palaloe/contracts";
import type { ServerWebSocket, WebSocketHandler } from "bun";
import type {
  CrmConversationStatus,
  CrmDeliveryStatus,
  CrmPlatform,
} from "$generated/prisma/client/client";
import * as Sessions from "$modules/auth/sessions";
import { log } from "$pkg/logger";
import { prisma } from "$pkg/prisma";
import type * as ConversationRepository from "./conversation.repository";
import { redeemTicket, type TTicketSession } from "./realtime-ticket";
import { shutWith } from "./sight";

/**
 * Palaloe's live inbox: every admin with Palaloe open holds a socket on
 * `/ws`, and whatever changes a thread (a webhook, another admin's reply) is
 * pushed to all of them. Palaloe names events `<platform>:<event>`, e.g.
 * `whatsapp:message_received`, and only reads; nothing is accepted from a
 * socket but a keepalive ping. A socket opened for a call (`?call=`) carries its
 * sound both ways, and nothing else.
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
/** A ping, or a frame of a call: 60 ms of sound. */
const MAX_CLIENT_MESSAGE_BYTES = CALL_FRAME * 2;

type TSocketData = TTicketSession & {
  /** Set on a socket that carries the sound of a call instead of events. */
  call?: string;
};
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
    /** Nobody is called to it: a program wrote it. */
    isQuiet?: boolean;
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
  /** Their picture has come in, or someone sorted or renamed them. */
  contact_updated: {
    contactId: string;
    changes: {
      name?: string;
      avatarUrl?: string | null;
      stageId?: string | null;
      tags?: string[];
      email?: string | null;
      company?: TCompanyRef | null;
      ownerId?: string | null;
      fields?: TFieldValues;
    };
  };
  /** The picture of someone who writes in a group. */
  author_picture: { authorId: string; url: string | null };
  /** An account was connected, taken out, or stopped working. */
  channels_changed: Record<string, never>;
  /** A call rings, is picked up, or is over. */
  call_changed: { call: TCall };
  /** Someone opened the thread: nothing in it is unread any more. */
  conversation_read: { conversationId: string };
  /** A bot's servers look different: a channel, a thread, or what it may do there. */
  servers_changed: { channelId: string };
};

/** What is not of any one platform: `crm:<event>`. */
export type TRecordEvents = {
  /** Something about them is new. Ids only: whoever may see it asks for it. */
  records_changed: {
    contactId: string | null;
    companyId: string | null;
    dealId: string | null;
  };
  /** A task's time has come. */
  task_due: { task: TTask };
};

const sockets = new Set<TSocket>();
/** Whoever does not see all there is. */
const isLimited = ({ data: { channels, closed } }: TSocket) =>
  channels !== null || closed.length > 0;
let sessionTimer: ReturnType<typeof setInterval> | null = null;

const frame = (event: string, data: unknown) =>
  JSON.stringify({ event, data, timestamp: new Date().toISOString() });

/** Where something is: its account, and what it is in there. */
type TPlace = { channelId: string; within: string[] };
const WHERE = { channelId: true, within: true } as const;
/** Which account a chat is in never changes, and what it is there; on Discord it can. */
const placeOfChat = new Map<string, TPlace>();
const CHATS_KEPT = 5_000;
async function placeOf(conversationId: string): Promise<TPlace | null> {
  const known = placeOfChat.get(conversationId);
  if (known) return known;
  const chat = await prisma.crmConversation.findUnique({
    where: { id: conversationId },
    select: WHERE,
  });
  // What is not Discord's own says what it is of: "dm:", "group:", "chat:".
  if (!chat?.within.every((one) => one.includes(":"))) return chat;
  if (placeOfChat.size >= CHATS_KEPT) placeOfChat.clear();
  placeOfChat.set(conversationId, chat);
  return chat;
}

/** Whose it is to know: where it is, and who looks after them. */
async function aboutWhom(
  data: TCrmRealtimeEvents[keyof TCrmRealtimeEvents]
): Promise<{ places: TPlace[]; ownerId?: string | null } | "everyone"> {
  const ofAccount = (channelId: string) => ({
    places: [{ channelId, within: [] }],
  });
  const ofChat = async (id: string) => {
    const place = await placeOf(id);
    return { places: place ? [place] : [] };
  };
  if ("conversation" in data) return ofChat(data.conversation.id);
  if ("call" in data) return ofChat(data.call.conversationId);
  if ("channelId" in data) return ofAccount(data.channelId);
  if ("conversationId" in data) return ofChat(data.conversationId);
  if ("contactId" in data) {
    const contact = await prisma.crmContact.findUnique({
      where: { id: data.contactId },
      select: {
        ownerId: true,
        conversations: { select: WHERE },
      },
    });
    return {
      places: contact?.conversations ?? [],
      ownerId: contact?.ownerId,
    };
  }
  return "everyone";
}

/** One after the other, so that nothing overtakes what came before it. */
let telling: Promise<void> = Promise.resolve();

/**
 * Pushes an event to every open CRM whose person works in the account it is from.
 * Never throws: realtime is best effort.
 */
export function publish<E extends keyof TCrmRealtimeEvents>(
  platform: CrmPlatform,
  event: E,
  data: TCrmRealtimeEvents[E]
) {
  if (sockets.size === 0) return;
  try {
    const message = frame(`${platform.toLowerCase()}:${event}`, data);
    let isForSome = false;
    for (const ws of sockets) {
      if (isLimited(ws)) isForSome = true;
      else ws.send(message);
    }
    if (isForSome) {
      telling = telling
        .then(() => publishToSome(message, data))
        .catch((error) =>
          log.error("Realtime publish failed", { event, error })
        );
    }
  } catch (error) {
    log.error("Realtime publish failed", { event, error });
  }
}

async function publishToSome(
  message: string,
  data: TCrmRealtimeEvents[keyof TCrmRealtimeEvents]
) {
  const about = await aboutWhom(data);
  for (const ws of sockets) {
    const { channels, closed, userId } = ws.data;
    if (!isLimited(ws)) continue;
    const shut = shutWith(closed);
    const isTheirs =
      about === "everyone" ||
      (about.ownerId != null && about.ownerId === userId) ||
      about.places.some(
        ({ channelId, within }) =>
          (channels?.includes(channelId) ?? true) &&
          !within.some((one) => shut.includes(one))
      );
    if (isTheirs) ws.send(message);
  }
}

/** What someone needs to see, to be told of it. The others name nothing but ids. */
const FOR: Partial<Record<keyof TRecordEvents, TFeature>> = {
  task_due: "tasks",
};

/** The same for what is of no platform; with `userId`, to that person only. */
export function tell<E extends keyof TRecordEvents>(
  event: E,
  data: TRecordEvents[E],
  userId?: string
) {
  if (sockets.size === 0) return;
  try {
    const message = frame(`crm:${event}`, data);
    const feature = FOR[event];
    for (const ws of sockets) {
      if (userId && ws.data.userId !== userId) continue;
      if (feature && !can(ws.data.access, feature)) continue;
      // Of nobody in particular: it may be of an account they do not work in.
      if (feature && !userId && isLimited(ws)) continue;
      ws.send(message);
    }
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
  const { searchParams } = new URL(req.url);
  const session = redeemTicket(searchParams.get("ticket"));
  if (!session) return new Response("Unauthorized", { status: 401 });
  const call = searchParams.get("call") ?? undefined;
  if (server.upgrade(req, { data: { ...session, call } })) return undefined;
  return new Response("Expected a WebSocket upgrade", { status: 400 });
}

/**
 * Ends sockets whose session is over: signed out, expired, or its person
 * removed. The web app answers 4401 by asking for a new ticket, which checks
 * the session again.
 */
async function checkSessions() {
  let live: Map<string, Sessions.TSight>;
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
    const sight = live.get(ws.data.sessionId);
    if (sight) Object.assign(ws.data, sight);
    else ws.close(WS_CLOSE_UNAUTHENTICATED, "Session over");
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

/** The other end of a socket with sound on it (calls.service). */
export type TEarpiece = {
  heard: (frame: Uint8Array) => void;
  closed: () => void;
};
let pickUp: (
  call: string,
  userId: string,
  play: (frame: Uint8Array) => void,
  close: () => void
) => TEarpiece | null = () => null;
export function whenSpeaking(run: typeof pickUp) {
  pickUp = run;
}
const earpieces = new Map<TSocket, TEarpiece>();

export const websocket: WebSocketHandler<TSocketData> = {
  data: {} as TSocketData,
  maxPayloadLength: MAX_CLIENT_MESSAGE_BYTES,
  open(ws) {
    const { call, userId } = ws.data;
    if (call) {
      const end = pickUp(
        call,
        userId,
        (frame) => void ws.sendBinary(frame),
        () => ws.close(1000, "The call is over")
      );
      if (end) earpieces.set(ws, end);
      else ws.close(1000, "There is no such call");
      return;
    }
    sockets.add(ws);
    startSessionChecks();
    ws.send(frame("connected", null));
  },
  message(ws, message) {
    if (typeof message !== "string") {
      earpieces.get(ws)?.heard(message);
      return;
    }
    try {
      const parsed = JSON.parse(message) as { event?: unknown };
      if (parsed?.event === "ping") ws.send(frame("pong", null));
    } catch {
      // Not JSON: nothing a client should send. Ignore it.
    }
  },
  close(ws) {
    earpieces.get(ws)?.closed();
    earpieces.delete(ws);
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

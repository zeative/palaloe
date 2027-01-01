import { log } from "$pkg/logger";
import { DiscordError, request, type TJson } from "./rest";

/**
 * Discord's gateway: a connection that is kept open, over which everything that
 * happens comes in. One that breaks is taken up where it was, so nothing is missed;
 * where that is not possible a new one begins, and whoever listens is told, to ask for
 * what was said in between.
 *
 * https://docs.discord.com/developers/events/gateway
 */

/** Servers and their emojis, messages in them and to us, and what people react with. */
export const INTENTS =
  (1 << 0) |
  (1 << 3) |
  (1 << 9) |
  (1 << 10) |
  (1 << 12) |
  (1 << 13) |
  (1 << 15);

const OP = {
  dispatch: 0,
  heartbeat: 1,
  identify: 2,
  resume: 6,
  reconnect: 7,
  invalid: 9,
  hello: 10,
  ack: 11,
} as const;

/** Trying again changes nothing about these. */
export type TTrouble = "token" | "content" | "large" | "other";
const FINAL: Record<number, TTrouble> = {
  4004: "token",
  4010: "other",
  4011: "large",
  4012: "other",
  4013: "other",
  // Reading messages has to be switched on for the bot.
  4014: "content",
};
/** The session is over: the next one is new. */
const FORGOTTEN = new Set([4007, 4009]);

/** How long it waits before it tries again; tests make it shorter. */
export const waiting = { scale: 1 };
const FIRST_WAIT_MS = 1_000;
const MOST_WAIT_MS = 60_000;
const HELLO_MS = 20_000;
/** In a row, after about half a minute: the address of the session may be gone. */
const TRIES_AT_SESSION = 5;
/** After about four minutes someone should know. */
const TRIES_UNTOLD = 9;

export type TListener = {
  /** In the order they happened. */
  event: (type: string, data: TJson) => void;
  /** Connected. `isNew`: what happened before is not told any more. */
  ready: (isNew: boolean) => void;
  /** It will not connect again by itself. */
  trouble: (trouble: TTrouble) => void;
  /** It has not been connected for a while, and goes on trying. */
  away: () => void;
};

export function listen(
  token: string,
  { event, ready, trouble, away }: TListener
): { stop: () => void } {
  let socket: WebSocket | null = null;
  let beat: ReturnType<typeof setTimeout> | null = null;
  let again: ReturnType<typeof setTimeout> | null = null;
  let session: { id: string; url: string } | null = null;
  let last: number | null = null;
  let isHeard = true;
  let isStopped = false;
  let wait = FIRST_WAIT_MS;
  let tries = 0;

  const quiet = () => {
    if (beat) clearTimeout(beat);
    beat = null;
  };
  /** Not with 1000 or 1001: those end the session. */
  const drop = (one: WebSocket) => {
    quiet();
    if (socket === one) socket = null;
    one.onmessage = null;
    one.onclose = null;
    one.onerror = null;
    try {
      one.close(4000);
    } catch {
      // It was not open yet.
    }
  };
  const later = (ms: number) => {
    if (isStopped || again) return;
    again = setTimeout(() => {
      again = null;
      void open();
    }, ms);
    again.unref?.();
  };
  const forget = () => {
    session = null;
    last = null;
  };
  const connected = (isNew: boolean) => {
    wait = FIRST_WAIT_MS;
    tries = 0;
    ready(isNew);
  };
  const retry = () => {
    tries++;
    if (tries === TRIES_AT_SESSION) forget();
    if (tries === TRIES_UNTOLD) away();
    // Not all at the same moment, after Discord was down for everyone.
    later(waiting.scale * wait * (0.5 + Math.random() / 2));
    wait = Math.min(MOST_WAIT_MS, wait * 2);
  };

  async function address(): Promise<string | null> {
    if (session) return session.url;
    try {
      const found = await request<{
        url: string;
        session_start_limit?: { remaining: number; reset_after: number };
      }>(token, "GET", "/gateway/bot");
      const { remaining = 1, reset_after = 0 } =
        found.session_start_limit ?? {};
      if (remaining > 0) return found.url;
      log.warn("Discord lets this bot connect no more today", { reset_after });
      later(reset_after);
      return null;
    } catch (error) {
      if (error instanceof DiscordError && error.status === 401) {
        trouble("token");
        return null;
      }
      retry();
      return null;
    }
  }

  async function open() {
    const url = await address();
    if (!url || isStopped) return;
    const one = new WebSocket(`${url.replace(/\/$/, "")}/?v=10&encoding=json`);
    socket = one;
    const say = (op: number, d: unknown) => {
      if (one.readyState === WebSocket.OPEN) {
        one.send(JSON.stringify({ op, d }));
      }
    };
    const lost = () => {
      drop(one);
      retry();
    };
    const hello = setTimeout(lost, HELLO_MS);
    hello.unref?.();

    const pulse = (every: number) => {
      // No answer to the last one: the line is dead, whatever it says.
      if (!isHeard) return lost();
      isHeard = false;
      say(OP.heartbeat, last);
      beat = setTimeout(() => pulse(every), every);
      beat.unref?.();
    };

    one.onmessage = ({ data }) => {
      let packet: { op: number; d: TJson; s: number | null; t: string | null };
      try {
        packet = JSON.parse(String(data));
      } catch {
        return;
      }
      const { op, d, s, t } = packet;
      if (typeof s === "number") last = s;
      switch (op) {
        case OP.hello: {
          clearTimeout(hello);
          const every = Number(d.heartbeat_interval) || 41_250;
          isHeard = true;
          beat = setTimeout(() => pulse(every), every * Math.random());
          beat.unref?.();
          if (session) {
            say(OP.resume, { token, session_id: session.id, seq: last });
          } else {
            say(OP.identify, {
              token,
              intents: INTENTS,
              properties: {
                os: "linux",
                browser: "palaloe",
                device: "palaloe",
              },
            });
          }
          return;
        }
        case OP.ack:
          isHeard = true;
          return;
        case OP.heartbeat:
          say(OP.heartbeat, last);
          return;
        case OP.reconnect:
          drop(one);
          later(0);
          return;
        case OP.invalid:
          drop(one);
          if ((d as unknown) !== true) forget();
          // "Wait a random amount of time between 1 and 5 seconds."
          later(1_000 + Math.random() * 4_000);
          return;
        case OP.dispatch:
          if (t === "READY") {
            session = {
              id: String(d.session_id),
              url: String(d.resume_gateway_url),
            };
            event(t, d);
            connected(true);
          } else if (t === "RESUMED") connected(false);
          else if (t) event(t, d);
      }
    };
    one.onerror = () => undefined;
    one.onclose = ({ code }) => {
      clearTimeout(hello);
      drop(one);
      if (isStopped) return;
      const final = FINAL[code];
      if (final) {
        trouble(final);
        return;
      }
      if (FORGOTTEN.has(code)) forget();
      retry();
    };
  }

  void open();
  return {
    stop: () => {
      isStopped = true;
      if (again) clearTimeout(again);
      if (socket) drop(socket);
    },
  };
}

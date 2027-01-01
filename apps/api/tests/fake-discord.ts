import type { TCall } from "./stub-fetch";

/**
 * Stands in for Discord: its gateway, really there on a port of its own, and its HTTP
 * API, for a test's `stubFetch`.
 */

export const BOT = "9001";
export const TOKEN = "bot-token";
const CONTENT_LIMITED = 1 << 19;

type TPacket = { op: number; d: Record<string, unknown> };

export function fakeDiscord({ reads = true, lets = true } = {}) {
  let flags = reads ? CONTENT_LIMITED : 0;
  let messages = 0;
  let sessions = 0;
  let seq = 0;
  let line: Bun.ServerWebSocket<unknown> | null = null;
  /** What the bot said on the line, heartbeats left out. */
  const said: TPacket[] = [];
  /** What was asked over HTTP: "POST /channels/1/messages". */
  const asked: { at: string; body: unknown; headers: Headers }[] = [];
  /** What was written while nobody listened, by channel. */
  const missed = new Map<string, Record<string, unknown>[]>();
  const files = new Map<string, Record<string, unknown>>();
  /** Posts that went to sleep, and who is in the server. */
  const asleep: Record<string, unknown>[] = [];
  const members: Record<string, unknown>[] = [];
  let closesWith: number | null = null;
  /** The servers it is in, which are told of one by one after READY. */
  const servers: string[] = [];
  let resumesAt: string | null = null;

  const server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    fetch: (request, it) =>
      it.upgrade(request) ? undefined : new Response("", { status: 400 }),
    websocket: {
      open(ws) {
        line = ws;
        ws.send(JSON.stringify({ op: 10, d: { heartbeat_interval: 41_250 } }));
      },
      message(ws, text) {
        const packet = JSON.parse(String(text)) as TPacket;
        if (packet.op === 1) {
          ws.send(JSON.stringify({ op: 11 }));
          return;
        }
        said.push(packet);
        if (closesWith !== null) {
          ws.close(closesWith);
          return;
        }
        if (packet.op === 2) {
          seq = 0;
          tell("READY", {
            session_id: `s${++sessions}`,
            resume_gateway_url: resumesAt ?? at,
            guilds: servers.map((id) => ({ id, unavailable: true })),
            user: { id: BOT, username: "za" },
          });
        }
        if (packet.op === 6) tell("RESUMED", {});
      },
    },
  });
  const at = `ws://127.0.0.1:${server.port}`;
  const tell = (t: string, d: Record<string, unknown>) =>
    line?.send(JSON.stringify({ op: 0, t, s: ++seq, d }));

  return {
    said,
    asked,
    missed,
    files,
    asleep,
    members,
    servers,
    tell,
    /** Where a broken line is to be taken up again, from the next session on. */
    resumeAt: (url: string) => {
      resumesAt = url;
    },
    /** The line breaks, or Discord ends it with a reason of its own. */
    hangUp: (code = 4000) => line?.close(code),
    closeWith: (code: number | null) => {
      closesWith = code;
    },
    stop: () => server.stop(true),
    /** Undefined: not one of Discord's. */
    http({ url, method, headers, body }: TCall): unknown {
      if (url.host !== "discord.com") return undefined;
      const path = url.pathname.replace("/api/v10", "");
      asked.push({ at: `${method} ${path}`, body, headers });
      if (headers.get("authorization") !== `Bot ${TOKEN}`) {
        return Response.json(
          { message: "401: Unauthorized", code: 0 },
          { status: 401 }
        );
      }
      if (path === "/gateway/bot") return { url: at, shards: 1 };
      if (path === "/users/@me") return { id: BOT, username: "za" };
      if (path === "/applications/@me") {
        if (method === "PATCH" && lets) {
          flags = (body as { flags: number }).flags;
        }
        return { id: "7001", flags };
      }
      const [, channel = "", message] =
        /^\/channels\/(\d+)\/messages(?:\/(\d+))?/.exec(path) ?? [];
      if (method === "GET" && message) {
        return (
          files.get(message) ??
          Response.json({ code: 10008, message: "Unknown" }, { status: 404 })
        );
      }
      if (method === "GET" && channel) {
        // The newest first, as Discord has them.
        const { after, before, limit } = Object.fromEntries(url.searchParams);
        const most = Number(limit);
        const there = (missed.get(channel) ?? []).filter(
          ({ id }) =>
            Number(id) > Number(after ?? 0) &&
            Number(id) < Number(before ?? Number.POSITIVE_INFINITY)
        );
        // With "after" the ones next to it, or else the newest.
        return (after ? there.slice(0, most) : there.slice(-most)).toReversed();
      }
      if (path.endsWith("/members/search")) {
        const query = url.searchParams.get("query") ?? "";
        return members.filter(({ nick }) => String(nick).startsWith(query));
      }
      if (path.endsWith("/threads/archived/public")) {
        return { threads: asleep, members: [], has_more: false };
      }
      if (method === "POST" && path.endsWith("/threads")) {
        const { name, message: first } = body as Record<string, unknown>;
        const id = String(900_000 + ++messages);
        return {
          id,
          name,
          type: 11,
          parent_id: path.split("/")[2],
          guild_id: "1",
          ...(first ? { message: { id } } : {}),
        };
      }
      // A private one, with whoever it is with.
      if (method === "GET" && path === "/channels/699") {
        return {
          id: "699",
          type: 1,
          recipients: [{ id: "39", username: "x" }],
        };
      }
      if (method === "GET" && path.startsWith("/channels/")) {
        return { id: path.split("/")[2], name: "late", type: 0, guild_id: "1" };
      }
      if (method === "GET") return { id: path.split("/")[2], avatar: null };
      if (method === "POST" && path.endsWith("/messages")) {
        return { id: String(800_000 + ++messages) };
      }
      return new Response(null, { status: 204 });
    },
  };
}

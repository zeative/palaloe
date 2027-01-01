#!/usr/bin/env bun
/**
 * Stands in for the program behind QR-linked numbers ($pkg/whatsapp-web), as
 * far as the API uses it, in the shapes GOWA 10.9 answers with. A test plays
 * the phone through /test/scan, and reads what was sent from /test/calls.
 */
import { mkdirSync, writeFileSync } from "node:fs";

const { APP_PORT, APP_BASIC_AUTH, APP_HOST } = process.env;
const devices = new Map<string, { jid: string; name: string }>();
const calls: { at: string; device: string | null; body: unknown }[] = [];
let sent = 0;
/** What WhatsApp says to every message, until it is told otherwise. */
let refusal: { status: number; code: string } | null = null;
/** The one call there can be: what is said into it comes back. */
let phoneCall: { call_id: string; state: string } | null = null;
let earpiece: Bun.ServerWebSocket<unknown> | null = null;
const hungUp = () => {
  if (phoneCall) phoneCall.state = "ended";
  earpiece?.close();
};

const answer = (results: unknown, status = 200, code = "SUCCESS") =>
  Response.json({ code, message: code, results }, { status });

Bun.serve({
  hostname: APP_HOST,
  port: Number(APP_PORT),
  websocket: {
    open(ws) {
      earpiece = ws;
    },
    message(ws, data) {
      if (data === "token") ws.send("ready");
      else if (phoneCall && phoneCall.state !== "calling") {
        phoneCall.state = "active";
        ws.send(data);
      }
    },
    close() {
      earpiece = null;
    },
  },
  async fetch(request, server) {
    const given = request.headers.get("authorization");
    if (given !== `Basic ${btoa(APP_BASIC_AUTH ?? "")}`) {
      return new Response(null, { status: 401 });
    }
    const { pathname } = new URL(request.url);
    const device = request.headers.get("x-device-id");
    const type = request.headers.get("content-type") ?? "";
    const body = type.includes("json")
      ? await request.json()
      : type.includes("form")
        ? Object.fromEntries(
            [...(await request.formData())].map(([name, value]) => [
              name,
              typeof value === "string" ? value : `file:${value.name}`,
            ])
          )
        : null;
    const at = `${request.method} ${pathname}`;
    if (pathname === "/health") return new Response("OK");
    if (pathname === "/test/calls") return Response.json(calls);
    if (pathname === "/test/env") return Response.json(process.env);
    if (pathname === "/call/audio") {
      server.upgrade(request);
      return;
    }
    // The other side: picks up, or hangs up.
    if (pathname === "/test/pick-up") {
      if (phoneCall) phoneCall.state = "connecting";
      return answer(null);
    }
    if (pathname === "/test/hang-up") {
      hungUp();
      return answer(null);
    }
    if (pathname === "/test/scan") {
      const scan = body as { device: string; jid: string; name: string };
      devices.set(scan.device, scan);
      return answer(null);
    }
    if (pathname === "/test/refuse") {
      refusal = (body as { status?: number }).status
        ? (body as typeof refusal)
        : null;
      return answer(null);
    }
    calls.push({ at, device, body });

    if (at === "POST /devices") {
      devices.set((body as { device_id: string }).device_id, {
        jid: "",
        name: "",
      });
      return answer({});
    }
    if (at === "GET /devices") {
      return answer({
        data: [...devices].map(([id, { name }]) => ({
          id,
          display_name: name,
        })),
      });
    }
    const [, id = "", action] =
      /^\/devices\/([^/]+)\/?(.*)$/.exec(pathname) ?? [];
    if (id) {
      const known = devices.get(id);
      if (!known) return answer(null, 404, "DEVICE_NOT_FOUND");
      if (action === "status") {
        return answer({ is_logged_in: known.jid !== "", jid: known.jid });
      }
      if (action === "login") {
        const link = `http://${APP_HOST}:${APP_PORT}/statics/qr.png`;
        return answer({ qr_link: link, qr_duration: 30 });
      }
      if (action === "login/code") return answer({ pair_code: "ABCD-1234" });
      devices.delete(id);
      return answer(null);
    }
    if (pathname === "/statics/qr.png") return new Response("png");
    if (!devices.get(device ?? "")?.jid) {
      return answer(null, 409, "DEVICE_NOT_READY");
    }
    if (pathname.endsWith("/download")) {
      const name = pathname.includes("PAGE") ? "page.html" : "photo.png";
      mkdirSync("statics/media", { recursive: true });
      writeFileSync(`statics/media/${name}`, "a photo");
      return answer({ file_path: `statics/media/${name}` });
    }
    if (pathname === "/user/avatar") {
      const phone = new URL(request.url).searchParams.get("phone") ?? "";
      return phone.startsWith("6285550009")
        ? answer(null, 404, "AVATAR_NOT_SET")
        : answer({ url: `https://pictures.test/${phone}.png` });
    }
    if (pathname === "/user/my/contacts/detailed") {
      return answer({
        data: [
          { jid: "6285550001111@s.whatsapp.net", full_name: "Sari Langganan" },
          { jid: "6285550007001@s.whatsapp.net", full_name: "Pak Budi" },
          // Only what they call themselves: nobody saved them.
          { jid: "6285550007002@s.whatsapp.net", push_name: "someone" },
          { jid: "999@lid", full_name: "Hidden" },
        ],
      });
    }
    if (pathname === "/call/status") {
      return answer(phoneCall ?? { state: "idle" });
    }
    if (pathname === "/call/start" || pathname === "/call/answer") {
      const { call_id: id } = body as { call_id?: string };
      phoneCall = id
        ? { call_id: id, state: "connecting" }
        : { call_id: `OUT${++sent}`, state: "calling" };
      return answer({ ...phoneCall, audio_token: "token" });
    }
    if (pathname === "/call/hangup" || pathname === "/call/reject") {
      hungUp();
      return answer(null);
    }
    if (pathname === "/group/info") {
      const id = new URL(request.url).searchParams.get("group_id");
      return answer({ jid: id, name: "Reseller Bandung" });
    }
    if (pathname.startsWith("/send/") && pathname !== "/send/chat-presence") {
      if (refusal) return answer(null, refusal.status, refusal.code);
      // Nobody is on WhatsApp under these.
      const { phone } = body as { phone: string };
      if (phone.startsWith("6285550404"))
        return answer(null, 400, "INVALID_JID");
    }
    return answer({ message_id: `SENT${++sent}` });
  },
});

import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
} from "bun:test";
import { createHmac } from "node:crypto";
import {
  apiUrl,
  CALL_FRAME,
  oneChat,
  type TCall,
  type TCallReadiness,
  type TCrmConversation,
  type TCrmMessage,
  type TLink,
  type TPage,
} from "@palaloe/contracts";
import type { ServerWebSocket } from "bun";
import * as AiSpent from "$modules/crm/ai-spent";
import * as Calls from "$modules/crm/calls.service";
import * as Realtime from "$modules/crm/realtime";
import * as Ai from "$pkg/ai";
import { prisma } from "$pkg/prisma";
import { openPeer } from "$pkg/voice/peer";
import * as Engine from "$pkg/whatsapp-web/engine";
import { stubFetch } from "../stub-fetch";
import { addPerson, app, type as, signIn, useDatabase } from "./harness";

/** Calls, with a stand-in for the engine, a real socket, and an AI of our own. */

useDatabase();

const { crm, connections, site, team } = apiUrl;
const PHONE = "6281234567890";
const CUSTOMER = "6285550001111@s.whatsapp.net";
let owner: ReturnType<typeof as>;
let device = "";
let server: ReturnType<typeof Bun.serve>;

beforeAll(() => {
  server = Bun.serve({
    port: 0,
    fetch: (request, self) =>
      Realtime.isUpgradeRequest(request)
        ? Realtime.upgrade(request, self as never)
        : app.fetch(request),
    websocket: Realtime.websocket,
  } as Parameters<typeof Bun.serve>[0]);
});
afterAll(() => server.stop(true));

const engine = async (path: string, body?: object) => {
  const { base, authorization } = await Engine.start();
  return fetch(`${base}${path}`, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: authorization,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body && JSON.stringify(body),
  });
};
const report = (event: string, payload: object) => {
  const body = JSON.stringify({ event, device_id: device, payload });
  const time = String(Math.floor(Date.now() / 1000));
  const signature = createHmac("sha256", Engine.webhookSecret)
    .update(`${time}.${body}`)
    .digest("hex");
  return app.request(crm.whatsappWebWebhook, {
    method: "POST",
    headers: {
      "X-Webhook-Timestamp": time,
      "X-Webhook-Signature-256": `sha256=${signature}`,
    },
    body,
  });
};

/** The stand-in forgets its phones when it starts again; the real one does not. */
const scan = (id: string) =>
  engine("/test/scan", {
    device: id,
    jid: `${PHONE}:7@s.whatsapp.net`,
    name: "Kopi Senja",
  });
const link = async () => {
  const { content } = await owner<TLink>("POST", connections.links, {});
  await scan(content.id);
  await owner("GET", connections.linkById(content.id));
  await owner("DELETE", connections.linkById(content.id));
  device = content.id;
};
const setCalls = async (calls: "OFF" | "TEAM" | "AI") => {
  const channel = await prisma.crmChannel.findFirstOrThrow({
    where: { externalChannelId: `web:${PHONE}` },
  });
  const { status } = await owner("PUT", crm.channelTakes(channel.id), {
    calls,
  });
  await Calls.listen();
  await scan(device);
  return status;
};

beforeEach(async () => {
  await addPerson("OWNER", "maya@shop.test");
  owner = (await signIn("maya@shop.test")).call;
  await link();
});
afterEach(async () => {
  await Calls.stopAll();
  await Engine.stop();
});

const until = async <T>(
  what: () => T | Promise<T>
): Promise<NonNullable<T>> => {
  for (const end = Date.now() + 6_000; Date.now() < end; await Bun.sleep(40)) {
    const found = await what();
    if (found) return found;
  }
  throw new Error("It never came");
};
const rings = (id = "CALL1") =>
  report("call.offer", {
    call_id: id,
    from: CUSTOMER,
    sender_display_name: "Sari",
  });
const now = async () => (await owner<TCall[]>("GET", crm.callsNow)).content;
const lastMessage = async () => {
  const { content } = await owner<TPage<TCrmConversation>>(
    "GET",
    crm.conversations
  );
  const [chat] = content.entries;
  return { chat, message: chat?.messages[0] as TCrmMessage | undefined };
};
const listen = async (call: string) => {
  const { content } = await owner<{ ticket: string }>("GET", site.realtime);
  const socket = new WebSocket(
    `ws://127.0.0.1:${server.port}${site.realtime}?ticket=${content.ticket}&call=${call}`
  );
  socket.binaryType = "arraybuffer";
  const heard: Int16Array[] = [];
  let isClosed = false;
  socket.onmessage = ({ data }) => heard.push(new Int16Array(data));
  socket.onclose = () => {
    isClosed = true;
  };
  await until(() => socket.readyState === WebSocket.OPEN || isClosed);
  return { socket, heard, isClosed: () => isClosed };
};

describe("someone calls", () => {
  test("it does not ring for whom the chat is closed to", async () => {
    expect(await setCalls("TEAM")).toBe(200);
    await addPerson("AGENT", "agus@shop.test");
    const { call: agent } = await signIn("agus@shop.test");
    await rings("CALL0");
    const [first] = await now();
    const callsOf = async () =>
      (await agent<TCall[]>("GET", crm.callsNow)).content.length;
    expect(await callsOf()).toBe(1);
    await owner("PATCH", team.roleById("AGENT"), {
      closed: [oneChat(first?.conversationId as string)],
    });
    expect(await callsOf()).toBe(0);
    const id = first?.id as string;
    expect((await agent("POST", crm.callAnswer(id))).status).toBe(404);

    const { content } = await agent<{ ticket: string }>("GET", site.realtime);
    const socket = new WebSocket(
      `ws://127.0.0.1:${server.port}${site.realtime}?ticket=${content.ticket}`
    );
    const told: string[] = [];
    socket.onmessage = ({ data }) => told.push(JSON.parse(String(data)).event);
    await until(() => told.includes("connected"));
    await owner("POST", crm.callEnd(id));
    await until(async () => (await now()).length === 0);
    // Something everyone is told of: whatever came before it has arrived.
    Realtime.publish("WHATSAPP", "channels_changed", {});
    await until(() => told.includes("whatsapp:channels_changed"));
    expect(told).toEqual(["connected", "whatsapp:channels_changed"]);
    socket.close();
  });

  test("it rings here, is picked up, and both are heard", async () => {
    expect(await setCalls("TEAM")).toBe(200);
    await rings();
    const [call] = await now();
    expect(call).toMatchObject({
      state: "ringing",
      direction: "in",
      contact: { name: "Sari" },
    });
    const id = call?.id as string;
    // Told twice, it still rings once.
    await rings();
    expect(await now()).toHaveLength(1);

    expect((await owner("POST", crm.callAnswer(id))).status).toBe(200);
    expect((await owner("POST", crm.callAnswer(id))).status).toBe(409);
    const { socket, heard } = await listen(id);
    await until(async () => (await now())[0]?.state === "active");
    const say = setInterval(
      () => socket.send(new Int16Array(CALL_FRAME).fill(1234)),
      60
    );
    await until(() => heard.some((frame) => frame[0] === 1234));
    clearInterval(say);

    await owner("POST", crm.callEnd(id));
    expect(await now()).toEqual([]);
    const { chat, message } = await lastMessage();
    expect(message?.native).toMatchObject({
      type: "call",
      outcome: "answered",
      by: "agent",
    });
    expect(chat?.unreadCount).toBe(0);
  });

  test("nobody picks up: a missed call waits in the chat", async () => {
    await setCalls("TEAM");
    await rings();
    await report("call.terminate", { call_id: "CALL1", from: CUSTOMER });
    const { chat, message } = await lastMessage();
    expect(message?.native).toMatchObject({ outcome: "missed", by: null });
    expect(chat?.unreadCount).toBe(1);
  });

  test("with calls off, only what became of it is noted", async () => {
    await rings();
    expect(await now()).toEqual([]);
    await report("call.accept", {
      call_id: "CALL1",
      from: CUSTOMER,
      by: `${PHONE}@s.whatsapp.net`,
    });
    const { message } = await lastMessage();
    expect(message?.native).toMatchObject({ outcome: "elsewhere" });
    const { WHATSAPP_VOIP_ENABLED: isOn } = (await (
      await engine("/test/env")
    ).json()) as Record<string, string>;
    expect(isOn).toBe("false");
  });

  test("turning it away tells them", async () => {
    await setCalls("TEAM");
    await rings();
    const [call] = await now();
    await owner("POST", crm.callEnd(call?.id as string));
    const asked = (await (await engine("/test/calls")).json()) as {
      at: string;
    }[];
    expect(asked.map(({ at }) => at)).toContain("POST /call/reject");
    expect((await lastMessage()).message?.native).toMatchObject({
      outcome: "declined",
    });
  });

  test("someone else's socket is not let into a call", async () => {
    await setCalls("TEAM");
    await rings();
    const [call] = await now();
    const before = await listen(call?.id as string);
    await until(before.isClosed);
  });
});

test("a call the server went down in is over when it is back", async () => {
  await rings();
  await Calls.tidy();
  expect((await lastMessage()).message?.native).toMatchObject({
    outcome: "failed",
  });
});

describe("calling them", () => {
  const chat = async () => {
    await rings();
    await report("call.terminate", { call_id: "CALL1", from: CUSTOMER });
    return (await lastMessage()).chat?.id as string;
  };

  test("rings, and starts when they pick up", async () => {
    await setCalls("TEAM");
    const id = await chat();
    const ready = await owner<TCallReadiness>("GET", crm.conversationCall(id));
    expect(ready.content).toMatchObject({ canCall: true, reason: null });
    const { content } = await owner<TCall>("POST", crm.conversationCall(id), {
      by: "me",
    });
    expect(content).toMatchObject({ state: "ringing", direction: "out" });
    const { isClosed } = await listen(content.id);
    // One number, one call.
    const second = await owner("POST", crm.conversationCall(id), { by: "me" });
    expect(second.status).toBe(409);
    await engine("/test/pick-up");
    await until(async () => (await now())[0]?.state === "active");
    await engine("/test/hang-up");
    await until(isClosed);
    expect((await lastMessage()).message?.native).toMatchObject({
      direction: "out",
      outcome: "answered",
    });
  });

  test("is not possible while calls are off", async () => {
    const id = await chat();
    const { status } = await owner("POST", crm.conversationCall(id), {
      by: "me",
    });
    expect(status).toBe(422);
  });
});

describe("the AI on the phone", () => {
  type TEvent = { type: string } & Record<string, unknown>;
  const asBefore = Ai.BASE_URLS.openai;
  let ai: ReturnType<typeof Bun.serve>;
  let model: ServerWebSocket<unknown> | null = null;
  let told: TEvent[] = [];
  const says = (event: object) => model?.send(JSON.stringify(event));

  beforeAll(() => {
    ai = Bun.serve({
      port: 0,
      fetch(request, self) {
        if (self.upgrade(request, { data: undefined })) return;
        return Response.json({
          data: [{ id: "gpt-realtime-2.1" }, { id: "gpt-realtime-2.5" }],
        });
      },
      websocket: {
        open(ws) {
          model = ws;
        },
        message(ws, data) {
          const event = JSON.parse(String(data)) as TEvent;
          told.push(event);
          if (event.type === "session.update") {
            ws.send('{"type":"session.updated"}');
          }
        },
      },
    });
  });
  afterAll(() => {
    ai.stop(true);
    Ai.BASE_URLS.openai = asBefore;
  });
  beforeEach(async () => {
    told = [];
    Ai.BASE_URLS.openai = `http://127.0.0.1:${ai.port}/v1`;
    const Providers = await import("$modules/crm/ai-providers.service");
    const { encrypt } = await import("$pkg/secrets");
    await prisma.crmAiProvider.create({
      data: {
        id: "openai",
        encryptedKey: encrypt("sk-test"),
        keyHint: "test",
        models: [],
      },
    });
    Providers.forget();
  });
  afterEach(async () => {
    (await import("$modules/crm/ai-providers.service")).forget();
  });

  test("past its limit for the day it lets the phone ring for the team", async () => {
    await owner("PUT", crm.aiConfig, { maxRepliesPerDay: 2 });
    await setCalls("AI");
    await rings("C1");
    const call = await until(async () =>
      (await now()).find(({ state }) => state === "active")
    );
    expect(call.by).toBe("ai");
    await until(() => told.length > 0);
    await owner("POST", crm.callEnd(call.id));
    // A minute on the phone is one answer, and here is the other.
    AiSpent.note({ conversationId: call.conversationId });

    await rings("C2");
    await Bun.sleep(5_000);
    const [second] = await now();
    expect(second).toMatchObject({ state: "ringing", by: null });
    await owner("POST", crm.callEnd(second?.id as string));
  }, 20_000);

  const write = (content: string) =>
    prisma.crmKnowledgeDocument.create({
      data: {
        id: "hours",
        type: "FAQ",
        title: "Hours",
        question: "Jam berapa buka?",
        content,
        charLength: content.length,
      },
    });

  test("knows by heart what a small shop wrote down", async () => {
    await write("Dari jam sembilan sampai jam sembilan malam.");
    await setCalls("AI");
    await rings();
    await until(() => told.length > 0);
    const { session } = told[0] as unknown as {
      session: { instructions: string; tools: { name: string }[] };
    };
    expect(session.instructions).toContain("sampai jam sembilan malam");
    expect(session.tools.map(({ name }) => name)).not.toContain(
      "search_knowledge"
    );
    const [call] = await now();
    await owner("POST", crm.callEnd(call?.id as string));
  }, 20_000);

  test("has its first words ready while the phone still rings", async () => {
    await setCalls("AI");
    await rings();
    await until(() => told.find(({ type }) => type === "response.create"));
    const [ringing] = await now();
    expect(ringing).toMatchObject({ state: "ringing", by: null, lines: [] });
    // It has thought of them, and nobody hears or reads them yet.
    says({ type: "response.created", response: { id: "r1" } });
    says({
      type: "response.output_audio.delta",
      item_id: "i1",
      delta: Buffer.from(new Int16Array(24_000).fill(900).buffer).toString(
        "base64"
      ),
    });
    says({
      type: "response.output_audio_transcript.done",
      transcript: "Halo, dengan Kopi Senja.",
    });
    await Bun.sleep(300);
    expect((await now())[0]).toMatchObject({ state: "ringing", lines: [] });
    const picked = await until(async () =>
      (await now()).find(({ state }) => state === "active")
    );
    expect(picked).toMatchObject({
      by: "ai",
      lines: [{ who: "us", text: "Halo, dengan Kopi Senja." }],
    });
    // One line to the model, not a second one after it picked up.
    expect(told.filter(({ type }) => type === "response.create")).toHaveLength(
      1
    );
    await owner("POST", crm.callEnd(picked.id));
    await until(() => model?.readyState !== WebSocket.OPEN);
  }, 20_000);

  test("lets go of it when somebody on the team is quicker", async () => {
    await setCalls("AI");
    await rings();
    await until(() => told.find(({ type }) => type === "response.create"));
    const [call] = await now();
    const id = call?.id as string;
    expect((await owner("POST", crm.callAnswer(id))).status).toBe(200);
    await until(() => model?.readyState !== WebSocket.OPEN);
    expect((await now())[0]?.by).not.toBe("ai");
    await owner("POST", crm.callEnd(id));
  }, 20_000);

  test("picks up, speaks, looks things up, and gives way to a person", async () => {
    // More than anyone knows by heart.
    await write("Buka setiap hari. ".repeat(2000));
    expect(await setCalls("AI")).toBe(200);
    await rings();
    const [call] = await now();
    const id = call?.id as string;
    const answered = await until(async () =>
      (await now()).find(({ state }) => state === "active")
    );
    expect(answered.by).toBe("ai");
    await until(() => told.find(({ type }) => type === "response.create"));
    const { session } = told[0] as unknown as {
      session: { instructions: string; tools: { name: string }[] };
    };
    expect(session.instructions).toContain("AI assistant");
    expect(session.tools.map(({ name }) => name)).toContain("hang_up");

    // What it says goes out on the line, whose other end repeats it to it.
    const sound = Buffer.from(new Int16Array(24_000).fill(900).buffer).toString(
      "base64"
    );
    says({ type: "response.output_audio.delta", delta: sound });
    await until(() =>
      told.find(
        ({ type, audio }) =>
          type === "input_audio_buffer.append" &&
          new Int16Array(
            new Uint8Array(Buffer.from(String(audio), "base64")).buffer
          ).some((one) => one > 500)
      )
    );
    says({
      type: "conversation.item.input_audio_transcription.completed",
      transcript: "Arabika Gayo masih ada?",
    });
    says({
      type: "response.done",
      response: {
        output: [
          {
            type: "function_call",
            name: "search_knowledge",
            call_id: "f1",
            arguments: '{"question":"arabika gayo"}',
          },
        ],
      },
    });
    const looked = await until(() =>
      told.find(
        ({ item }) =>
          (item as TEvent | undefined)?.type === "function_call_output"
      )
    );
    expect(looked.item).toMatchObject({
      type: "function_call_output",
      call_id: "f1",
    });

    expect((await owner("POST", crm.callTake(id))).status).toBe(200);
    await until(() => model?.readyState !== WebSocket.OPEN);
    const { heard, socket } = await listen(id);
    socket.send(new Int16Array(CALL_FRAME).fill(77));
    await until(() => heard.some((frame) => frame.includes(77)));
    await owner("POST", crm.callEnd(id));
    expect((await lastMessage()).message?.native).toMatchObject({
      outcome: "answered",
      lines: [{ who: "customer", text: "Arabika Gayo masih ada?" }],
    });
  }, 20_000);
});

describe("a number at Meta", () => {
  const NUMBER = "100200300";
  const event = (value: object) => {
    const body = JSON.stringify({
      object: "whatsapp_business_account",
      entry: [
        {
          id: "1",
          changes: [
            {
              field: "calls",
              value: {
                messaging_product: "whatsapp",
                metadata: { phone_number_id: NUMBER },
                contacts: [
                  { wa_id: "6285550001111", profile: { name: "Sari" } },
                ],
                ...value,
              },
            },
          ],
        },
      ],
    });
    const signature = createHmac("sha256", "test-meta-app-secret")
      .update(body)
      .digest("hex");
    return app.request(crm.metaWebhook, {
      method: "POST",
      headers: { "X-Hub-Signature-256": `sha256=${signature}` },
      body,
    });
  };
  /** WhatsApp's own end, which hears and speaks like ours does. */
  const phone = async () => {
    const heard: Int16Array[] = [];
    const peer = await openPeer({
      heard: (frame) => heard.push(frame),
      connected: () => undefined,
      lost: () => undefined,
    });
    return { peer, heard };
  };
  const isLoud = (frame: Int16Array) =>
    frame.some((one) => Math.abs(one) > 4_000);
  const buzz = Int16Array.from({ length: CALL_FRAME }, (_, i) =>
    Math.round(9_000 * Math.sin((2 * Math.PI * 400 * i) / 16_000))
  );

  test("a customer calls, over WebRTC, and both are heard", async () => {
    const channel = await prisma.crmChannel.findFirstOrThrow({
      where: { externalChannelId: NUMBER },
    });
    const { peer, heard } = await phone();
    const offer = await peer.offer();
    const asked = stubFetch(async ({ url, body }) => {
      if (url.hostname !== "graph.facebook.com") {
        throw new Error(`Not expected: ${url}`);
      }
      const { action, session } = body as {
        action?: string;
        session?: { sdp: string };
      };
      if (action === "pre_accept") await peer.accept(session?.sdp as string);
      return { success: true };
    });
    const takes = crm.channelTakes(channel.id);
    expect((await owner("PUT", takes, { calls: "TEAM" })).status).toBe(200);
    expect(asked[0]?.body).toMatchObject({ calling: { status: "ENABLED" } });

    await event({
      calls: [
        {
          id: "wacid.1",
          event: "connect",
          from: "6285550001111",
          to: "62",
          direction: "USER_INITIATED",
          session: { sdp_type: "offer", sdp: offer },
        },
      ],
    });
    const [call] = await now();
    expect(call).toMatchObject({ contact: { name: "Sari" }, state: "ringing" });
    const id = call?.id as string;
    expect((await owner("POST", crm.callAnswer(id))).status).toBe(200);
    await until(async () => (await now())[0]?.state === "active");
    const us = await listen(id);
    const talk = setInterval(() => {
      peer.say(buzz);
      us.socket.send(buzz);
    }, 60);
    await until(() => us.heard.some(isLoud) && heard.some(isLoud));
    clearInterval(talk);

    await event({ calls: [{ id: "wacid.1", event: "terminate" }] });
    expect(await now()).toEqual([]);
    expect((await lastMessage()).message?.native).toMatchObject({
      outcome: "answered",
      by: "agent",
    });
    expect(
      asked.map(({ body }) => (body as { action?: string }).action)
    ).toEqual([undefined, "pre_accept", "accept", "terminate"]);
    peer.close();
  }, 20_000);

  test("they are asked before they are called, and then they can be", async () => {
    await prisma.crmChannel.updateMany({
      where: { externalChannelId: NUMBER },
      data: { calls: "TEAM" },
    });
    await event({
      calls: [
        {
          id: "wacid.2",
          event: "connect",
          from: "6285550001111",
          direction: "USER_INITIATED",
          session: { sdp_type: "offer", sdp: "v=0" },
        },
      ],
    });
    await event({ calls: [{ id: "wacid.2", event: "terminate" }] });
    const id = (await lastMessage()).chat?.id as string;

    let isAllowed = false;
    const { peer, heard } = await phone();
    let answer = "";
    stubFetch(async ({ url, body }) => {
      if (url.pathname.endsWith("/call_permissions")) {
        return {
          permission: { status: isAllowed ? "temporary" : "no_permission" },
          actions: [
            {
              action_name: "send_call_permission_request",
              can_perform_action: true,
            },
            { action_name: "start_call", can_perform_action: isAllowed },
          ],
        };
      }
      if (url.pathname.endsWith("/messages")) {
        return { messages: [{ id: "wamid.asked" }] };
      }
      const { action, session } = body as {
        action?: string;
        session?: { sdp: string };
      };
      if (action === "connect") {
        answer = await peer.answer(session?.sdp as string);
        return { calls: [{ id: "wacid.3" }] };
      }
      return { success: true };
    });
    const may = () =>
      owner<TCallReadiness>("GET", crm.conversationCall(id)).then(
        ({ content }) => content
      );
    expect(await may()).toMatchObject({ canCall: false, asks: true });
    expect((await owner("POST", crm.conversationMayCall(id))).status).toBe(200);
    isAllowed = true;
    expect(await may()).toMatchObject({ canCall: true });

    const { content } = await owner<TCall>("POST", crm.conversationCall(id), {
      by: "me",
    });
    expect(content.state).toBe("ringing");
    await event({
      calls: [
        {
          id: "wacid.3",
          event: "connect",
          direction: "BUSINESS_INITIATED",
          session: { sdp_type: "answer", sdp: answer },
        },
      ],
    });
    await event({
      statuses: [{ id: "wacid.3", type: "call", status: "ACCEPTED" }],
    });
    await until(async () => (await now())[0]?.state === "active");
    const us = await listen(content.id);
    const talk = setInterval(() => us.socket.send(buzz), 60);
    await until(() => heard.some(isLoud));
    clearInterval(talk);
    await owner("POST", crm.callEnd(content.id));
    peer.close();
  }, 20_000);
});

test("WebRTC: two ends of ours hear each other", async () => {
  const heard: number[] = [];
  const connected = { a: false, b: false };
  const loudness = (frame: Int16Array) =>
    Math.max(...frame.map((one) => Math.abs(one)));
  const a = await openPeer({
    heard: () => undefined,
    connected: () => {
      connected.a = true;
    },
    lost: () => undefined,
  });
  const b = await openPeer({
    heard: (frame) => heard.push(loudness(frame)),
    connected: () => {
      connected.b = true;
    },
    lost: () => undefined,
  });
  await a.accept(await b.answer(await a.offer()));
  await until(() => connected.a && connected.b);
  let at = 0;
  const talk = setInterval(() => {
    a.say(
      Int16Array.from({ length: CALL_FRAME }, () =>
        Math.round(9_000 * Math.sin((2 * Math.PI * 440 * at++) / 16_000))
      )
    );
  }, 60);
  await until(() => heard.filter((one) => one > 5_000).length > 5);
  clearInterval(talk);
  a.close();
  b.close();
}, 15_000);

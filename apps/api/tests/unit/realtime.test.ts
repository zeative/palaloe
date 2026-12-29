import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { DEFAULT_CALL_SETTINGS, type TCallSettings } from "@palaloe/contracts";
import type { ServerWebSocket } from "bun";
import * as Voice from "$pkg/voice";

/**
 * OpenAI's model that hears and speaks by itself, with a stand-in for its end: what we
 * send, and what we make of what it sends.
 */

// biome-ignore lint/suspicious/noExplicitAny: what arrives is as it was sent
type TJson = Record<string, any>;
let server: ReturnType<typeof Bun.serve>;
let socket: ServerWebSocket<unknown> | null = null;
let sent: TJson[] = [];
let opened = 0;

beforeAll(() => {
  server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    fetch(request, self) {
      return self.upgrade(request, { data: undefined })
        ? undefined
        : new Response("no", { status: 404 });
    },
    websocket: {
      open(ws) {
        socket = ws;
        opened++;
      },
      message(ws, data) {
        const event = JSON.parse(String(data)) as TJson;
        if (event.type === "input_audio_buffer.append") return;
        sent.push(event);
        if (event.type === "session.update")
          ws.send('{"type":"session.updated"}');
      },
    },
  });
});
afterAll(() => server.stop(true));
beforeEach(() => {
  sent = [];
  opened = 0;
});

const says = (event: TJson) => socket?.send(JSON.stringify(event));
const types = () => sent.map(({ type }) => type);
const until = async (is: () => boolean) => {
  for (let i = 0; i < 300 && !is(); i++) await Bun.sleep(10);
  expect(is()).toBe(true);
};
const SECOND = Buffer.from(new Int16Array(24_000).fill(900).buffer).toString(
  "base64"
);

async function call(
  how: Partial<TCallSettings> = {},
  opening: string | null = "Greet them"
) {
  const did = {
    stops: 0,
    stays: 0,
    isHeld: false,
    pending: 0,
    said: [] as string[],
    ran: [] as string[],
    lost: null as string | null,
  };
  const line = await Voice.open(
    {
      to: {
        provider: "openai",
        baseUrl: `http://127.0.0.1:${server.port}`,
        apiKey: "k",
      },
      voice: "marin",
      brain: null,
      ear: null,
      how: {
        ...DEFAULT_CALL_SETTINGS,
        speech: { openai: "gpt-realtime-2.1" },
        ...how,
      },
    },
    {
      instructions: "You are Toko Senja. Speak Indonesian.",
      opening,
      language: "id",
      hears: ["id", "en"],
      tools: [],
    },
    {
      speak: (pcm) => {
        did.pending += pcm.length / 16;
      },
      interrupted: () => {
        const { pending } = did;
        if (pending > 0) did.stops++;
        did.pending = 0;
        return pending;
      },
      left: () => did.pending,
      hold: (isHeld) => {
        did.isHeld = isHeld;
      },
      stay: () => {
        did.stays++;
      },
      said: ({ who, text }) => did.said.push(`${who}: ${text}`),
      run: async (name) => {
        did.ran.push(name);
        return '{"done":true}';
      },
      lost: (reason) => {
        did.lost = reason;
      },
    }
  );
  return { did, line };
}

/** It speaks: four seconds of sound, all of it there at once. */
const speaks = (id = "r1", item = "i1") => {
  says({ type: "response.created", response: { id } });
  for (let i = 0; i < 4; i++) {
    says({
      type: "response.output_audio.delta",
      response_id: id,
      item_id: item,
      delta: SECOND,
    });
  }
  says({
    type: "response.done",
    response: { id, status: "completed", output: [{ type: "message" }] },
  });
};
/** They say something over it or after it, for so long. */
const theySay = async (
  text: string | null,
  {
    id = "u1",
    ms = 40,
    line,
  }: { id?: string; ms?: number; line?: Voice.TVoice } = {}
) => {
  says({ type: "input_audio_buffer.speech_started", item_id: id });
  for (let at = 0; at < ms; at += 60) {
    line?.hear(new Int16Array(960).map((_, i) => 4_000 * Math.sin(i / 5)));
    await Bun.sleep(60);
  }
  says({ type: "input_audio_buffer.speech_stopped", item_id: id });
  says({ type: "input_audio_buffer.committed", item_id: id });
  if (text !== null) {
    says({
      type: "conversation.item.input_audio_transcription.completed",
      item_id: id,
      transcript: text,
    });
  }
};

test("it greets as this shop: what happened is told, its instructions stay", async () => {
  const { line } = await call();
  await until(() => types().includes("response.create"));
  expect(sent[0]?.session.instructions).toContain("Toko Senja");
  expect(sent.find(({ type }) => type === "response.create")).toEqual({
    type: "response.create",
  });
  expect(JSON.stringify(sent)).toContain("(Greet them)");
  line.close();
});

test("an iya or a cough does not stop it, nor is it answered", async () => {
  const { did, line } = await call({}, null);
  speaks();
  await until(() => did.pending > 3_990);
  await theySay("Iya, iya.");
  await theySay("", { id: "u2" });
  await until(() => did.said.length === 1);
  await Bun.sleep(100);
  expect(did).toMatchObject({ stops: 0, isHeld: false });
  expect(types()).not.toContain("response.create");
  line.close();
});

test("spoken over, it stops, and is told how much of it they heard", async () => {
  const { did, line } = await call({}, null);
  speaks();
  await until(() => did.pending > 3_990);
  did.pending = 2_500;
  await theySay("eh tunggu kak");
  await until(() => types().includes("response.create"));
  expect(did.stops).toBe(1);
  const cut = sent.find(({ type }) => type === "conversation.item.truncate");
  expect(cut?.item_id).toBe("i1");
  expect(Math.abs(cut?.audio_end_ms - 1_500)).toBeLessThan(5);
  line.close();
});

test("whoever goes on speaking is let speak, before there are words for it", async () => {
  const { did, line } = await call({}, null);
  speaks();
  await until(() => did.pending > 3_990);
  const saying = theySay(null, { ms: 1_600, line });
  await Bun.sleep(1_300);
  expect(did.isHeld).toBe(true);
  await saying;
  await until(() => types().includes("response.create"));
  expect(did.stops).toBe(1);
  line.close();
});

test("as the owner wants it: never, or easily", async () => {
  const never = await call({ interrupt: "never" }, null);
  speaks();
  await until(() => never.did.pending > 3_990);
  await theySay("tunggu dulu kak");
  await Bun.sleep(100);
  expect(never.did.stops).toBe(0);
  // It is answered once it said all of it.
  never.did.pending = 0;
  await until(() => types().includes("response.create"));
  never.line.close();

  const easily = await call({ interrupt: "easily" }, null);
  speaks();
  await until(() => easily.did.pending > 3_990);
  says({ type: "input_audio_buffer.speech_started", item_id: "u9" });
  await until(() => easily.did.stops === 1);
  easily.line.close();
});

test("once it said goodbye it says no more, unless they do", async () => {
  const { did, line } = await call({}, null);
  const bye = {
    type: "function_call",
    name: "hang_up",
    call_id: "c",
    arguments: "{}",
  };
  says({
    type: "response.done",
    response: { status: "completed", output: [{ type: "message" }, bye] },
  });
  await until(() => did.ran.length === 1);
  await Bun.sleep(50);
  expect(types()).not.toContain("response.create");
  // Told goodbye as well, it hangs up after all.
  await theySay("Dadah kak.");
  await until(() => did.ran.length === 2);
  expect(types()).not.toContain("response.create");
  await theySay("eh satu lagi kak", { id: "u2" });
  await until(() => types().includes("response.create"));
  expect(did.stays).toBeGreaterThan(1);
  expect(did.ran.length).toBe(2);
  line.close();
});

test("an answer that failed is asked for again", async () => {
  const { did, line } = await call({}, null);
  says({ type: "response.done", response: { status: "failed", output: [] } });
  await until(() => types().includes("response.create"));
  expect(did.lost).toBeNull();
  line.close();
});

test("the line breaks: another one is opened, and told what was said", async () => {
  const { did, line } = await call({}, null);
  says({
    type: "conversation.item.input_audio_transcription.completed",
    item_id: "u1",
    transcript: "yang item masih ada?",
  });
  await until(() => did.said.length === 1);
  sent = [];
  socket?.close(1011, "internal error");
  await until(() => opened === 2 && types().includes("response.create"));
  expect(sent[0]?.session.instructions).toContain("They: yang item masih ada?");
  expect(did.lost).toBeNull();
  line.close();
});

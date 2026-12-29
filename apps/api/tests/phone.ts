import type { TCallLine, TCallSettings } from "@palaloe/contracts";
import { CALL_RATE, DEFAULT_CALL_SETTINGS } from "@palaloe/contracts";
import type { ServerWebSocket } from "bun";
import type { TTool } from "$pkg/ai";
import { Mouth } from "$pkg/voice/pcm";
import { talk as realTalk } from "$pkg/voice/pipeline";
import { elevenlabs } from "$pkg/voice/services/elevenlabs";
import { HANG_UP, type TVoice } from "$pkg/voice/types";

/**
 * A call played in real time: the real `talk`, the real `Mouth`, the real ElevenLabs
 * and Claude adapters, and behind them one server that takes as long as they take.
 * Every sentence that is asked for is sound of its own number, so what comes out of
 * `Mouth` says to the millisecond which words were heard.
 *
 * The times are assumptions (below) and can be changed per scene. What is proven here
 * is the order of things and what gets lost, not how fast a provider is.
 */

export const TIMES = {
  /** From the question to the first letter of the answer. */
  firstWord: 900,
  /** Letters a second the model writes: about 85 tokens. */
  letters: 280,
  /** From a sentence to its first sound. */
  firstSound: 350,
  /** How much faster than it is spoken sound is made. */
  faster: 5,
  /** Of speech, one letter. */
  letter: 70,
  /** Words reach the ear's writing this late. */
  ear: 150,
  /** ElevenLabs, pause "normal": end_of_turn_silence_ms and vad_silence_threshold_secs. */
  turnSilence: 300,
  vadSilence: 1500,
};
export type TTimes = typeof TIMES;

export type TAnswer =
  | string
  | {
      text?: string;
      tool?: string;
      args?: object;
      /** How long the model takes to write what the tool is to do. */
      argsMs?: number;
      firstWord?: number;
      fail?: number;
      /** It begins, and nothing comes any more. */
      stallAfter?: number;
    };
/** The last thing the customer said, all of the conversation, which request it is. */
export type TModel = (asked: string, turns: string[], n: number) => TAnswer;

// biome-ignore lint/suspicious/noExplicitAny: what arrives is as it was sent
type TJson = Record<string, any>;
type TEvent = { at: number; who: string; what: string };

export type TScene = {
  model: TModel;
  greeting?: string;
  opening?: string | null;
  how?: Partial<TCallSettings>;
  times?: Partial<TTimes>;
  tools?: Record<string, { ms: number; answer?: string; fails?: boolean }>;
  voiceFails?: (text: string, n: number) => "refused" | "middle" | undefined;
  talk?: typeof realTalk;
  hears?: string[];
};

const linesOf = (messages: TJson[]) =>
  messages.map(({ role, content }) =>
    typeof content === "string"
      ? `${role}: ${content}`
      : `${role}: ${(content as TJson[])
          .map((one) =>
            one.type === "text"
              ? one.text
              : one.type === "tool_use"
                ? `<${one.name}>`
                : `<result ${typeof one.content === "string" ? one.content : JSON.stringify(one.content)}>`
          )
          .join(" ")}`
  );

export async function pickUp(scene: TScene) {
  const times = { ...TIMES, ...scene.times };
  const from = performance.now();
  const now = () => Math.round(performance.now() - from);
  const log: TEvent[] = [];
  const note = (who: string, what: string) =>
    log.push({ at: now(), who, what });

  const lines: TCallLine[] = [];
  /** What the voice was asked for, and how much of it came out. */
  const said: {
    text: string;
    body: TJson;
    ms: number;
    playedMs: number;
    firstAt: number | null;
    lastAt: number;
  }[] = [];
  const asked: { at: number; turns: string[]; body: TJson; thrown: boolean }[] =
    [];
  const ran: { at: number; name: string; args: string }[] = [];
  const ears = new Set<ServerWebSocket<unknown>>();
  let earsOpened = 0;
  let framesHeard = 0;
  let lost: string | null = null;
  let overAt: number | null = null;

  const claude = async (request: Request) => {
    const body = (await request.json()) as TJson;
    const turns = linesOf(body.messages);
    const one = { at: now(), turns, body, thrown: false };
    asked.push(one);
    const n = asked.length;
    const last = turns.findLast((line) => line.startsWith("user:")) ?? "";
    const answer = scene.model(last.slice(6), turns, n);
    const how = typeof answer === "string" ? { text: answer } : answer;
    note("model", `is asked: "${last.slice(6, 90)}"`);
    if (how.fail) {
      note("model", `answers HTTP ${how.fail}`);
      return Response.json(
        {
          type: "error",
          error: { type: "overloaded_error", message: "Overloaded" },
        },
        { status: how.fail }
      );
    }
    const event = (json: TJson) =>
      new TextEncoder().encode(
        `event: ${json.type}\ndata: ${JSON.stringify(json)}\n\n`
      );
    let isGone = false;
    const gone = () => {
      if (isGone || isDone) return;
      isGone = true;
      one.thrown = true;
      note("model", "is told to forget it");
    };
    let isDone = false;
    request.signal.addEventListener("abort", gone);
    const stream = new ReadableStream({
      async start(out) {
        const put = (json: TJson) => {
          if (isGone) return;
          try {
            out.enqueue(event(json));
          } catch {
            gone();
          }
        };
        put({
          type: "message_start",
          message: {
            id: "m",
            type: "message",
            role: "assistant",
            model: "x",
            content: [],
            stop_reason: null,
            usage: { input_tokens: 1, output_tokens: 0 },
          },
        });
        await Bun.sleep(how.firstWord ?? times.firstWord);
        let index = 0;
        if (how.text) {
          put({
            type: "content_block_start",
            index,
            content_block: { type: "text", text: "" },
          });
          let written = 0;
          for (const text of how.text.match(/.{1,4}/gs) ?? []) {
            if (isGone) return;
            put({
              type: "content_block_delta",
              index,
              delta: { type: "text_delta", text },
            });
            written += text.length;
            if (how.stallAfter !== undefined && written >= how.stallAfter)
              return;
            await Bun.sleep((text.length / times.letters) * 1000);
          }
          put({ type: "content_block_stop", index });
          index++;
        }
        if (how.tool) {
          put({
            type: "content_block_start",
            index,
            content_block: {
              type: "tool_use",
              id: `t${n}`,
              name: how.tool,
              input: {},
            },
          });
          await Bun.sleep(how.argsMs ?? 300);
          put({
            type: "content_block_delta",
            index,
            delta: {
              type: "input_json_delta",
              partial_json: JSON.stringify(how.args ?? {}),
            },
          });
          put({ type: "content_block_stop", index });
        }
        put({
          type: "message_delta",
          delta: { stop_reason: how.tool ? "tool_use" : "end_turn" },
          usage: { output_tokens: 1 },
        });
        put({ type: "message_stop" });
        isDone = true;
        try {
          out.close();
        } catch {
          // It was told to forget it.
        }
      },
      cancel: gone,
    });
    return new Response(stream, {
      headers: { "Content-Type": "text/event-stream" },
    });
  };

  const speak = async (request: Request) => {
    const body = (await request.json()) as TJson;
    const text = String(body.text);
    const fails = scene.voiceFails?.(text, said.length + 1);
    if (fails === "refused") {
      note("voice", `refuses "${text}"`);
      return Response.json(
        { detail: { message: "Too many at once" } },
        { status: 429 }
      );
    }
    const one = {
      text,
      body,
      ms: text.length * times.letter,
      playedMs: 0,
      firstAt: null,
      lastAt: 0,
    };
    said.push(one);
    const value = said.length;
    const samples = (one.ms / 1000) * CALL_RATE;
    let isGone = false;
    request.signal.addEventListener("abort", () => {
      isGone = true;
    });
    return new Response(
      new ReadableStream({
        async start(out) {
          await Bun.sleep(times.firstSound);
          const step = CALL_RATE / 10;
          for (let at = 0; at < samples && !isGone; at += step) {
            const piece = new Int16Array(Math.min(step, samples - at)).fill(
              value
            );
            try {
              out.enqueue(new Uint8Array(piece.buffer));
            } catch {
              return;
            }
            if (fails === "middle" && at > samples / 3) {
              note("voice", `breaks off in "${text}"`);
              out.error(new Error("The connection was reset"));
              return;
            }
            await Bun.sleep(100 / times.faster);
          }
          try {
            out.close();
          } catch {
            // Nobody waits for it.
          }
        },
        cancel: () => {
          isGone = true;
        },
      })
    );
  };

  const talkers: unknown[] = [];
  /** The voice that stays on the line: a line at a time, and when each letter is said. */
  const speakOn = async (
    socket: ServerWebSocket<TJson>,
    { inputs, flush }: TJson
  ) => {
    if (!inputs || !flush) return;
    const text = String(inputs[0].text).trim();
    const fails = scene.voiceFails?.(text, said.length + 1);
    if (fails === "refused") {
      note("voice", `refuses "${text}"`);
      socket.send(
        JSON.stringify({
          error: "busy",
          message: "Too many at once",
          code: 1008,
        })
      );
      socket.close(1008);
      return;
    }
    const one = {
      text,
      body: {
        text,
        language_code: socket.data.query.get("language_code"),
        new_turn: inputs[0].new_turn,
      },
      ms: text.length * times.letter,
      playedMs: 0,
      firstAt: null,
      lastAt: 0,
    };
    said.push(one);
    const value = said.length;
    await Bun.sleep(times.firstSound);
    const samples = (one.ms / 1000) * CALL_RATE;
    const step = CALL_RATE / 10;
    for (let at = 0; at < samples && socket.readyState === 1; at += step) {
      const count = Math.min(step, samples - at);
      const from = Math.round((at / CALL_RATE) * (1000 / times.letter));
      const to = Math.round(((at + count) / CALL_RATE) * (1000 / times.letter));
      const chars = [...text.slice(from, to)];
      socket.send(
        JSON.stringify({
          audio: Buffer.from(new Int16Array(count).fill(value).buffer).toString(
            "base64"
          ),
          alignment: chars.length
            ? {
                chars,
                char_start_times_ms: chars.map(
                  (_, i) => (from + i) * times.letter - (at / CALL_RATE) * 1000
                ),
                char_durations_ms: chars.map(() => times.letter),
              }
            : null,
        })
      );
      if (fails === "middle" && at > samples / 3) {
        note("voice", `breaks off in "${text}"`);
        socket.close(1011, "internal error");
        return;
      }
      await Bun.sleep(100 / times.faster);
    }
    if (socket.readyState === 1) {
      socket.send('{"is_final_audio_for_turn":true}');
    }
  };

  const server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    idleTimeout: 120,
    async fetch(request, self) {
      const { pathname: path } = new URL(request.url);
      if (path === "/v1/messages") return claude(request);
      if (path.startsWith("/v1/text-to-speech/")) return speak(request);
      if (
        path === "/v1/speech-to-text/realtime" &&
        self.upgrade(request, { data: {} } as never)
      )
        return;
      if (
        path === "/v1/text-to-dialogue/stream-input" &&
        self.upgrade(request, {
          data: { isVoice: true, query: new URL(request.url).searchParams },
        } as never)
      )
        return;
      return new Response("not here", { status: 404 });
    },
    websocket: {
      open(socket) {
        if ((socket.data as unknown as TJson).isVoice) return;
        ears.add(socket);
        earsOpened++;
        socket.send(JSON.stringify({ message_type: "session_started" }));
      },
      message(socket, message) {
        if ((socket.data as unknown as TJson).isVoice) {
          talkers.push(socket);
          return void speakOn(socket as never, JSON.parse(String(message)));
        }
        if (JSON.parse(String(message)).message_type === "input_audio_chunk")
          framesHeard++;
      },
      close: (socket) => void ears.delete(socket),
    },
  });
  const url = `http://127.0.0.1:${server.port}`;
  const port = () => server.port;
  const ear = (event: TJson) => {
    for (const socket of ears) socket.send(JSON.stringify(event));
  };

  // --- What comes out of the phone --------------------------------------------

  let playing = 0;
  const mouth = new Mouth((frame) => {
    const counts = new Map<number, number>();
    for (const value of frame)
      if (value) counts.set(value, (counts.get(value) ?? 0) + 1);
    // Sound that fades is of another number for a moment.
    for (const [value, count] of counts) if (count < 150) counts.delete(value);
    const last = [...counts.keys()].at(-1) ?? 0;
    for (const [value, count] of counts) {
      const one = said[value - 1];
      if (!one) continue;
      one.firstAt ??= now();
      one.lastAt = now() + 60;
      one.playedMs += (count / CALL_RATE) * 1000;
    }
    if (last !== playing) {
      if (last) note("AI", `says "${said[last - 1]?.text}"`);
      else note("AI", "is quiet");
      playing = last;
    }
  });
  mouth.start();
  /** When anyone was heard, in ms: [from, to, who]. */
  const spans: [number, number, string][] = [];

  // --- As in calls.service.ts ---------------------------------------------------

  let voice: TVoice | null = null;
  const timers: ReturnType<typeof setTimeout>[] = [];
  let leaving: ReturnType<typeof setTimeout> | undefined;
  const end = (why: string) => {
    if (overAt !== null) return;
    overAt = now();
    note("call", `is over: ${why}`);
    mouth.stop();
    for (const timer of timers) clearTimeout(timer);
    voice?.close();
  };
  const tools: TTool[] = [...Object.keys(scene.tools ?? {}), HANG_UP].map(
    (name) => ({
      type: "function",
      function: {
        name,
        description: name,
        parameters: { type: "object", properties: {} },
      },
    })
  );
  const how = { ...DEFAULT_CALL_SETTINGS, ...scene.how };
  const to = { provider: "elevenlabs", baseUrl: url, apiKey: "key" } as const;
  voice = await (scene.talk ?? realTalk)(
    { to, service: elevenlabs, model: "scribe_v3_live" },
    { to, service: elevenlabs, voice: `v${port()}`, model: null },
    {
      to: { provider: "anthropic", baseUrl: url, apiKey: "key" },
      model: `claude-sonnet-5-6`,
    },
    {
      instructions: "You are on the phone",
      opening:
        scene.opening === undefined
          ? "The call has just been picked up. Greet the caller and ask how you can help."
          : scene.opening,
      greeting: scene.greeting,
      language: "id",
      hears: scene.hears ?? ["id", "en"],
      tools,
      phrases: {
        wait: ["Hmm...", "Sebentar ya...", "Masih dicek ya, dikit lagi..."],
        again: "Maaf, gimana tadi?",
        bye: "Oke, makasih ya. Dadah!",
        sorry: "Maaf ya, sambungannya lagi ada gangguan.",
      },
    },
    how,
    {
      speak: (pcm) => mouth.add(pcm),
      interrupted: () => {
        const { pending } = mouth;
        mouth.clear();
        if (pending > 0)
          note("AI", `is cut off, ${Math.round(pending)} ms unsaid`);
        return pending;
      },
      left: () => mouth.pending,
      hold: (isHeld) => {
        mouth.isHeld = isHeld;
        note("AI", isHeld ? "holds" : "lets go");
      },
      said: (line) => lines.push(line),
      run: async (name, args) => {
        ran.push({ at: now(), name, args });
        note("tool", `${name} ${args} begins`);
        if (name === HANG_UP) {
          leaving = setTimeout(
            () => end("the AI hung up"),
            mouth.pending + 1_500
          );
          timers.push(leaving);
          return JSON.stringify({ done: true });
        }
        const tool = scene.tools?.[name];
        await Bun.sleep(tool?.ms ?? 0);
        note("tool", `${name} ends`);
        return (
          tool?.answer ??
          (tool?.fails
            ? '{"error":"The lookup failed; try again later"}'
            : '{"found":true}')
        );
      },
      stay: () => {
        clearTimeout(leaving);
        note("AI", "stays on the line");
      },
      lost: (reason) => {
        lost = reason;
        end(`"${reason}"`);
      },
    }
  );
  note("ear", "listens");

  // --- The customer ---------------------------------------------------------------

  let segment = "";
  let commit: ReturnType<typeof setTimeout> | null = null;
  let eager: ReturnType<typeof setTimeout> | null = null;
  let isSupposed = false;
  /**
   * Says something at the pace people talk. The ear writes it down as it goes, says
   * that they seem done, and is sure after its silence; a sentence that is not
   * finished (`isDone: false`) takes the longer silence of its VAD.
   */
  async function customer(
    text: string,
    {
      isDone = true,
      who = "customer",
      heard = text,
    }: { isDone?: boolean; who?: string; heard?: string } = {}
  ) {
    if (commit) clearTimeout(commit);
    if (eager) clearTimeout(eager);
    commit = eager = null;
    if (isSupposed) ear({ message_type: "turn_resumed", text: "" });
    isSupposed = false;
    note(who, `says "${text}"`);
    const start = now();
    const written = heard.split(" ");
    for (const [i, word] of text.split(" ").entries()) {
      await Bun.sleep((word.length + 1) * times.letter);
      const part = written[i];
      if (part) segment = `${segment} ${part}`.trim();
      const so = segment;
      if (so && part)
        setTimeout(
          () => ear({ message_type: "partial_transcript", text: so }),
          times.ear
        );
    }
    spans.push([start, now(), who]);
    note(who, "stops");
    if (isDone && segment) {
      eager = setTimeout(() => {
        isSupposed = true;
        ear({
          message_type: "eager_end_of_turn",
          text: segment,
          turn_probability: 0.6,
        });
      }, times.ear + 60);
    }
    commit = setTimeout(
      () => {
        ear({ message_type: "committed_transcript", text: segment });
        segment = "";
        isSupposed = false;
      },
      times.ear + (isDone ? times.turnSilence : times.vadSilence)
    );
  }
  /** A sound the ear writes words for, and then takes back. */
  async function noise(words: string) {
    note("noise", `"${words}"`);
    ear({ message_type: "partial_transcript", text: words });
    await Bun.sleep(times.turnSilence + times.ear);
    ear({ message_type: "committed_transcript", text: "" });
  }

  const all = () => {
    const ours = said.flatMap((one): [number, number, string][] =>
      one.firstAt === null ? [] : [[one.firstAt, one.lastAt, "AI"]]
    );
    return [...spans, ...ours].toSorted((a, b) => a[0] - b[0]);
  };

  return {
    now,
    note,
    log,
    lines,
    said,
    asked,
    ran,
    mouth,
    customer,
    noise,
    hear: (frame: Int16Array) => voice?.hear(frame),
    get lost() {
      return lost;
    },
    get overAt() {
      return overAt;
    },
    get framesHeard() {
      return framesHeard;
    },
    get earsOpened() {
      return earsOpened;
    },
    dropEar: () => {
      note("ear", "its socket drops");
      for (const socket of ears) socket.close(1011, "internal error");
    },
    earSays: ear,
    /** Waits until nobody has said anything for `ms`. */
    async quietFor(ms: number, most = 30_000) {
      const until = performance.now() + most;
      let since = performance.now();
      while (performance.now() < until && overAt === null) {
        if (mouth.pending > 0) since = performance.now();
        if (performance.now() - since >= ms) return;
        await Bun.sleep(30);
      }
    },
    /** Until the AI has said something new, and nothing follows it for `pause`. */
    async answered(pause = 500, most = 15_000) {
      const started = now();
      const until = performance.now() + most;
      const isNew = () => said.some(({ lastAt }) => lastAt > started);
      while (performance.now() < until && overAt === null && !isNew())
        await Bun.sleep(20);
      let since = performance.now();
      while (performance.now() < until && overAt === null) {
        if (mouth.pending > 0) since = performance.now();
        if (performance.now() - since >= pause) return;
        await Bun.sleep(20);
      }
    },
    /** Until the AI is `ms` into saying something with `words` in it. */
    async saying(words: string, ms = 0, most = 12_000) {
      const until = performance.now() + most;
      while (performance.now() < until) {
        const one = said.find(
          ({ text, playedMs }) => text.includes(words) && playedMs > ms
        );
        if (one) return;
        await Bun.sleep(15);
      }
      throw new Error(`It never said "${words}"`);
    },
    /** What came out of the phone, cut where it was cut. */
    heard: () =>
      said
        .filter(({ playedMs }) => playedMs > 0)
        .map(({ text, playedMs, ms }) =>
          playedMs >= ms - 60
            ? text
            : `${text.slice(0, Math.floor((playedMs / ms) * text.length))}--`
        ),
    /** Spans in which nobody was heard, longer than `least`. */
    silences(least = 1_000, until = now()): { from: number; ms: number }[] {
      const found: { from: number; ms: number }[] = [];
      let at = 0;
      for (const [start, stop] of all()) {
        if (start - at >= least) found.push({ from: at, ms: start - at });
        at = Math.max(at, stop);
      }
      const last = Math.min(until, overAt ?? until);
      if (last - at >= least) found.push({ from: at, ms: last - at });
      return found;
    },
    /** It was silent for them, and then spoke again before it was cut off. */
    get stuttered() {
      let isHeld = false;
      let spoke = false;
      for (const { who, what } of log) {
        if (who !== "AI") continue;
        if (what === "holds") {
          isHeld = true;
          spoke = false;
        } else if (isHeld && what.startsWith("says")) spoke = true;
        else if (what.startsWith("is cut off")) {
          if (isHeld && spoke) return true;
          isHeld = false;
        }
      }
      return false;
    },
    /** From the end of what they said last to our next sound. */
    waited(after: number) {
      const next = said
        .filter(({ firstAt }) => firstAt !== null && firstAt >= after)
        .map(({ firstAt }) => firstAt as number);
      return next.length ? Math.min(...next) - after : null;
    },
    timeline: () =>
      log
        .map(
          ({ at, who, what }) =>
            `${(at / 1000).toFixed(2).padStart(6)}  ${who.padEnd(9)} ${what}`
        )
        .join("\n"),
    end,
    async over() {
      end("the scene is over");
      await server.stop(true);
    },
  };
}
export type TPhone = Awaited<ReturnType<typeof pickUp>>;

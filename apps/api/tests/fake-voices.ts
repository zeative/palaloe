import type { ServerWebSocket } from "bun";

/**
 * The four who hear and speak, and a chat model that writes piece by piece, as
 * their documentation says they talk. The ear is told what it hears with `hear`.
 */

type TWho = "elevenlabs" | "cartesia" | "deepgram" | "inworld";
type TSocket = ServerWebSocket<{ who: TWho; voice?: URLSearchParams }>;
type TJson = Record<string, unknown>;

/** 100 ms of sound for each character that is said. */
export const MS_A_CHARACTER = 100;
const soundOf = (text: string) =>
  new Uint8Array(text.length * MS_A_CHARACTER * 32).fill(1);

/** In odd pieces, so samples are cut in half on the way. */
const inPieces = (bytes: Uint8Array, wrap = (b: Uint8Array) => b) =>
  new ReadableStream({
    async start(out) {
      for (let at = 0; at < bytes.length; at += 3331) {
        out.enqueue(wrap(bytes.slice(at, at + 3331)));
      }
      out.close();
    },
  });

export function fakeVoices() {
  const said: { who: TWho; text: string; body: TJson; query: string }[] = [];
  const asked: TJson[] = [];
  const headers: Record<string, string | null> = {};
  /** What each ear was asked for: its address, or its first message. */
  const ears: Partial<Record<TWho, string>> = {};
  let sockets: TSocket[] = [];
  let frames = 0;
  let answers: (string | { tool: string; args: string; text?: string })[] = [];

  const chat = (body: TJson) => {
    asked.push(structuredClone(body));
    const answer = answers.shift() ?? "I have nothing to say about that.";
    const chunk = (delta: TJson, finish: string | null = null) =>
      `data: ${JSON.stringify({ choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`;
    const text = typeof answer === "string" ? answer : (answer.text ?? "");
    const lines = (text.match(/.{1,7}/gs) ?? []).map((content) =>
      chunk({ content })
    );
    if (typeof answer === "object") {
      lines.push(
        chunk({
          tool_calls: [
            {
              index: 0,
              id: "call_1",
              type: "function",
              function: { name: answer.tool, arguments: "" },
            },
          ],
        }),
        ...(answer.args.match(/.{1,5}/gs) ?? []).map((part) =>
          chunk({ tool_calls: [{ index: 0, function: { arguments: part } }] })
        )
      );
    }
    lines.push(
      chunk({}, typeof answer === "string" ? "stop" : "tool_calls"),
      "data: [DONE]\n\n"
    );
    const all = new TextEncoder().encode(lines.join(""));
    return new Response(
      new ReadableStream({
        start(out) {
          for (let at = 0; at < all.length; at += 50) {
            out.enqueue(all.slice(at, at + 50));
          }
          out.close();
        },
      }),
      { headers: { "Content-Type": "text/event-stream" } }
    );
  };

  /** ElevenLabs' voice that stays on the line: what is said comes with its timing. */
  const talkers: { voices: string[]; settings: unknown; query: string }[] = [];
  const speakOn = (socket: TSocket, event: TJson) => {
    if (Array.isArray(event.voices)) {
      talkers.push({
        voices: event.voices,
        settings: event.voice_settings,
        query: String(socket.data.voice),
      });
    }
    const [input] = (event.inputs ?? []) as {
      text: string;
      new_turn: boolean;
    }[];
    if (!input) return;
    const text = input.text.trim();
    said.push({
      who: "elevenlabs",
      text,
      body: {
        voice: talkers.at(-1)?.voices[0],
        model_id: socket.data.voice?.get("model_id"),
        language_code: socket.data.voice?.get("language_code"),
        new_turn: input.new_turn,
      },
      query: String(socket.data.voice),
    });
    for (let at = 0; at < text.length; at += 7) {
      const chars = [...text.slice(at, at + 7)];
      socket.send(
        JSON.stringify({
          audio: Buffer.from(soundOf(chars.join(""))).toString("base64"),
          alignment: {
            chars,
            char_start_times_ms: chars.map((_, i) => i * MS_A_CHARACTER),
            char_durations_ms: chars.map(() => MS_A_CHARACTER),
          },
        })
      );
    }
    socket.send('{"is_final_audio_for_turn":true}');
  };

  const server = Bun.serve<{ who: TWho; voice?: URLSearchParams }, never>({
    port: 0,
    hostname: "127.0.0.1",
    async fetch(request, self) {
      const { pathname: path, search } = new URL(request.url);
      for (const name of ["xi-api-key", "x-api-key", "authorization"]) {
        const value = request.headers.get(name);
        if (value) headers[name] = value;
      }
      if (Object.values(headers).some((value) => value?.includes("wrong"))) {
        return Response.json(
          { detail: { status: "invalid_api_key", message: "Invalid API key" } },
          { status: 401 }
        );
      }
      const ear = (who: TWho) => {
        ears[who] = search;
        return self.upgrade(request, { data: { who } })
          ? undefined
          : new Response("no", { status: 400 });
      };
      const json = async () => (await request.json()) as TJson;
      const speak = (who: TWho, body: TJson, text: unknown) => {
        said.push({ who, text: String(text), body, query: search });
        return new Response(inPieces(soundOf(String(text))));
      };
      if (path === "/chat/completions") return chat(await json());
      // ElevenLabs
      if (path === "/v1/speech-to-text/realtime") return ear("elevenlabs");
      if (path === "/v1/text-to-dialogue/stream-input") {
        const voice = new URLSearchParams(search);
        return self.upgrade(request, { data: { who: "elevenlabs", voice } })
          ? undefined
          : new Response("no", { status: 400 });
      }
      if (path === "/v1/speech-to-text") {
        const form = await request.formData();
        const file = form.get("file") as File;
        return Response.json({
          text: ` ${form.get("model_id")} ${file.name} ${file.size} `,
        });
      }
      if (path === "/v2/voices") {
        const isFirst = !search.includes("next_page_token");
        return Response.json({
          voices: isFirst
            ? [
                {
                  voice_id: "rachel",
                  name: "Rachel",
                  category: "premade",
                  labels: {
                    gender: "female",
                    accent: "american",
                    language: "en",
                  },
                },
              ]
            : [
                {
                  voice_id: "putri",
                  name: "Putri",
                  category: "cloned",
                  labels: { gender: "female", language: "id" },
                },
              ],
          has_more: isFirst,
          next_page_token: isFirst ? "two" : null,
        });
      }
      const voice = /^\/v1\/text-to-speech\/([^/]+)\/stream$/.exec(path)?.[1];
      if (voice) {
        const body = await json();
        return speak("elevenlabs", { ...body, voice }, body.text);
      }
      // Cartesia
      if (path === "/stt/turns/websocket") return ear("cartesia");
      if (path === "/voices") {
        return Response.json({
          data: [
            {
              id: "siti",
              name: "Siti",
              gender: "feminine",
              accents: [
                { accent: "jakarta", locale: "id-ID", is_native: true },
              ],
            },
          ],
          has_more: false,
        });
      }
      if (path === "/tts/bytes") {
        const body = await json();
        return speak("cartesia", body, body.transcript);
      }
      // Deepgram
      if (path === "/v2/listen") return ear("deepgram");
      if (path === "/v1/listen") {
        return Response.json({
          results: {
            channels: [{ alternatives: [{ transcript: "ada yang biru kak" }] }],
          },
        });
      }
      if (path === "/v1/models" && request.headers.has("xi-api-key")) {
        const model = (model_id: string, name: string, speaks = true) => ({
          model_id,
          name,
          can_do_text_to_speech: speaks,
        });
        return Response.json([
          model("eleven_v4", "Eleven v4"),
          model("eleven_sts", "Voice changer", false),
          model("eleven_flash_v2_5", "Eleven Flash v2.5"),
          model("eleven_v4_turbo", "Eleven v4 Turbo"),
        ]);
      }
      if (path === "/v1/models") {
        return Response.json({
          tts: [
            {
              name: "alexis",
              canonical_name: "flux-alexis-en",
              languages: ["en"],
              metadata: { accent: "American", tags: ["feminine"] },
            },
          ],
        });
      }
      if (path === "/v2/speak" || path === "/v1/speak") {
        const body = await json();
        return speak("deepgram", { ...body, path }, body.text);
      }
      // Inworld
      if (path === "/stt/v1/transcribe:streamBidirectional") {
        return ear("inworld");
      }
      if (path === "/stt/v1/transcribe") {
        return Response.json({ transcription: { transcript: "halo" } });
      }
      if (path === "/voices/v1/voices") {
        return Response.json({
          voices: [
            {
              voiceId: "Ashley",
              displayName: "Ashley",
              gender: "female",
              source: "SYSTEM",
              languageCode: "en-US",
            },
          ],
        });
      }
      if (path === "/tts/v1/voice:stream") {
        const body = await json();
        said.push({
          who: "inworld",
          text: String(body.text),
          body,
          query: search,
        });
        const lines = [];
        const sound = soundOf(String(body.text));
        for (let at = 0; at < sound.length; at += 3200) {
          lines.push(
            `${JSON.stringify({ result: { audioContent: Buffer.from(sound.slice(at, at + 3200)).toString("base64") } })}\n`
          );
        }
        return new Response(inPieces(new TextEncoder().encode(lines.join(""))));
      }
      return new Response("not here", { status: 404 });
    },
    websocket: {
      open(socket) {
        if (socket.data.voice) return;
        sockets.push(socket);
        const hello = {
          elevenlabs: { message_type: "session_started", session_id: "s" },
          cartesia: { type: "connected", request_id: "r" },
          deepgram: { type: "Connected", request_id: "r", sequence_id: 0 },
          inworld: null,
        }[socket.data.who];
        if (hello) socket.send(JSON.stringify(hello));
      },
      message(socket, message) {
        if (socket.data.voice) speakOn(socket, JSON.parse(String(message)));
        else if (socket.data.who === "elevenlabs") {
          const event = JSON.parse(String(message));
          if (event.message_type === "input_audio_chunk") frames++;
        } else if (typeof message !== "string") frames++;
        else if (socket.data.who === "inworld") {
          const { transcribeConfig, audioProtocol } = JSON.parse(message);
          ears.inworld = JSON.stringify(transcribeConfig);
          if (transcribeConfig?.sampleRateHertz !== 16_000) socket.close(4000);
          if (audioProtocol !== "BINARY") socket.close(4001);
        }
      },
      close(socket) {
        sockets = sockets.filter((one) => one !== socket);
      },
    },
  });

  const events = (who: TWho, text: string, done: boolean): TJson =>
    ({
      elevenlabs: {
        message_type: done ? "committed_transcript" : "partial_transcript",
        text,
      },
      cartesia: done
        ? {
            type: "turn.end",
            transcript: text,
            languages: [{ language: "id", confidence: 0.9 }],
          }
        : { type: "turn.update", transcript: text },
      deepgram: {
        type: "TurnInfo",
        event: done ? "EndOfTurn" : "Update",
        transcript: text,
      },
      inworld: {
        result: { transcription: { transcript: text, isFinal: done } },
      },
    })[who];

  /** They seem done; they go on after all. Not everyone tells. */
  const early = (who: TWho, text: string | null): TJson | null =>
    ({
      elevenlabs:
        text === null
          ? { message_type: "turn_resumed", text: "" }
          : {
              message_type: "eager_end_of_turn",
              text,
              turn_probability: 0.6,
            },
      cartesia:
        text === null
          ? { type: "turn.resume" }
          : { type: "turn.eager_end", transcript: text },
      deepgram:
        text === null
          ? { type: "TurnInfo", event: "TurnResumed", transcript: "" }
          : { type: "TurnInfo", event: "EagerEndOfTurn", transcript: text },
      inworld: null,
    })[who];

  return {
    talkers,
    /** The ears lose their connection. */
    hangUp: () => {
      for (const socket of sockets) socket.close(1011, "internal error");
    },
    ears,
    url: `http://127.0.0.1:${server.port}`,
    said,
    asked,
    headers,
    get frames() {
      return frames;
    },
    get listening() {
      return sockets.length;
    },
    answer: (...next: typeof answers) => {
      answers = next;
    },
    /** They are done, and this is what they said. */
    hear: (text: string) => {
      for (const socket of sockets) {
        socket.send(JSON.stringify(events(socket.data.who, text, true)));
      }
    },
    /** They speak, and these are the words so far. */
    overhear: (text: string) => {
      for (const socket of sockets) {
        socket.send(JSON.stringify(events(socket.data.who, text, false)));
      }
    },
    /** They seem done: what they said so far. They go on: null. */
    suppose: (text: string | null) => {
      for (const socket of sockets) {
        const event = early(socket.data.who, text);
        if (event) socket.send(JSON.stringify(event));
      }
    },
    stop: () => server.stop(true),
  };
}

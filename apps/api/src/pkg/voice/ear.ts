import { CALL_FRAME, CALL_RATE } from "@palaloe/contracts";
import { describeError, type TAiConnection } from "$pkg/ai";
import { log } from "$pkg/logger";
import { voiceIn } from "./pcm";
import { connect } from "./socket";
import type { THeard, TListening, TService } from "./types";

/** Who hears, and with which of its models. */
export type TEar = { to: TAiConnection; service: TService; model: string };

/**
 * An ear that does not go deaf. A service that writes down what is said may lose its
 * connection, or keep it and write nothing any more. Either way another one is opened,
 * and hears again what was said since the last words that arrived.
 */

const FRAME_MS = (CALL_FRAME / CALL_RATE) * 1000;
/** Kept of the time before they spoke, and of all they said in one go. */
const BEFORE = Math.ceil(500 / FRAME_MS);
const MOST = Math.ceil(20_000 / FRAME_MS);
/** This much of a voice, and nothing written down for so long: it is deaf. */
const VOICE_MS = 600;
const DEAF_MS = 3_000;
const MOST_DEAF_MS = 30_000;
/** Between one try to open it and the next, and how long each may take. */
const TRIES_MS = [0, 300, 1_000, 2_000, 3_000];
const OPEN_MS = 4_000;
/** Lost more often than this in a minute, and it is of no use. */
const MOST_LOST = 8;
/** After words, this much silence is kept, and no more: it would push them out. */
const PAUSE = Math.ceil(1_500 / FRAME_MS);

type THearing = Exclude<THeard, null | { failed: string }>;

export async function listenWith(
  { to, service, model }: TEar,
  how: Omit<TListening, "model">,
  on: {
    heard: (heard: THearing) => void;
    /** Somebody speaks, whether or not there are words yet. */
    voice: () => void;
    lost: (reason: string) => void;
  }
) {
  const line = service.ear(to, { model, ...how });
  let socket: Awaited<ReturnType<typeof connect>> | null = null;
  let isOver = false;
  /** Which connection it is: what an old one still says is not heard. */
  let turn = 0;
  let kept: Int16Array[] = [];
  const isVoice = voiceIn();
  /** Of a voice since the last sign of life, and when that began. */
  let voiceMs = 0;
  let voiceFrom = 0;
  let isSpeaking = false;
  let deafAfter = DEAF_MS;
  let deafAt = 0;
  let quiet = 0;
  let lost: number[] = [];
  let isOpening = false;

  function written() {
    voiceMs = 0;
    // A television has a voice and no words for us: opening another ear for it was in
    // vain, and is only done less and less often. One that hears at once was not.
    const since = performance.now() - deafAt;
    if (since < DEAF_MS || since > 60_000) deafAfter = DEAF_MS;
  }

  async function open(opening?: number): Promise<void> {
    const mine = ++turn;
    const isNow = () => mine === turn && !isOver;
    const old = socket;
    socket = null;
    old?.close();
    voiceMs = 0;
    const next = await connect(to, line, {
      openMs: opening,
      greet: (send) => {
        if (line.greeting) send(line.greeting);
      },
      isReady: line.isReady,
      lost: (reason) => {
        if (isNow()) void again(reason);
      },
      handle: (event) => {
        const heard = isNow() ? line.read(event) : null;
        if (!heard) return;
        if ("failed" in heard) return void again(heard.failed);
        written();
        if ("said" in heard) {
          // Theirs is written down: what comes next is something new.
          kept = kept.slice(-BEFORE);
          isSpeaking = false;
        }
        on.heard(heard);
      },
    });
    if (!isNow()) return next.close();
    for (const frame of kept) next.send(line.frame(frame));
    socket = next;
    // What they said is still to be written down, by this one.
    if (isSpeaking) {
      voiceMs = VOICE_MS;
      voiceFrom = performance.now();
    }
  }

  async function again(reason: string, isDeaf = false) {
    if (isOver || isOpening) return;
    const now = Date.now();
    lost = lost.filter((at) => now - at < 60_000);
    if (!isDeaf && lost.push(now) > MOST_LOST) return on.lost(reason);
    log.warn("The ear on a call is opened again", { reason });
    let why = reason;
    isOpening = true;
    for (const wait of TRIES_MS) {
      if (wait) await Bun.sleep(wait);
      if (isOver) return;
      try {
        await open(OPEN_MS);
        isOpening = false;
        return;
      } catch (error) {
        why = describeError(error);
      }
    }
    if (!isOver) on.lost(why);
  }

  function hear(frame: Int16Array) {
    if (isOver) return;
    const now = performance.now();
    if (isVoice(frame)) {
      if (voiceMs === 0) voiceFrom = now;
      voiceMs += FRAME_MS;
      quiet = 0;
      isSpeaking = true;
      on.voice();
    } else quiet++;
    if (!isSpeaking || quiet <= PAUSE) {
      kept.push(frame);
      const most = isSpeaking ? MOST : BEFORE;
      if (kept.length > most) kept = kept.slice(-most);
    }
    socket?.send(line.frame(frame));
    if (isOpening || voiceMs < VOICE_MS || now - voiceFrom < deafAfter) return;
    deafAt = now;
    deafAfter = Math.min(deafAfter * 2, MOST_DEAF_MS);
    void again("It heard a voice and wrote nothing down", true);
  }

  await open();
  return {
    hear,
    close() {
      isOver = true;
      socket?.close();
      socket = null;
    },
  };
}

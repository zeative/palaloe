import { readNotificationPrefs } from "./notification-prefs";

/**
 * The app's own sounds: all of them one instrument, and parts of one phrase
 * (design/sound/build.ts, "Sound" in DESIGN.md). What each is for is said there.
 */
export type TSound =
  | "handover"
  | "message"
  | "sent"
  | "delivered"
  | "ring"
  | "ringback"
  | "connected"
  | "ended"
  | "trouble";

let context: AudioContext | null = null;
const loaded = new Map<TSound, Promise<AudioBuffer>>();

/** Fetched once, and kept ready to play the moment it is needed. */
function load(audio: AudioContext, sound: TSound) {
  let buffer = loaded.get(sound);
  if (!buffer) {
    buffer = fetch(`/sounds/${sound}.mp3`)
      .then((response) => response.arrayBuffer())
      .then((bytes) => audio.decodeAudioData(bytes));
    // Not there now, such as without a connection: asked for again next time.
    buffer.catch(() => loaded.delete(sound));
    loaded.set(sound, buffer);
  }
  return buffer;
}

/** Browsers keep a page silent until someone has pressed something on it. */
async function running(): Promise<AudioContext | null> {
  if (!("AudioContext" in window)) return null;
  context ??= new AudioContext();
  if (context.state !== "running") {
    // Without a press it never answers: what waits for it is late, not lost.
    await Promise.race([
      context.resume().catch(() => undefined),
      new Promise((resolve) => setTimeout(resolve, 300)),
    ]);
  }
  return (context.state as AudioContextState) === "running" ? context : null;
}

async function start(sound: TSound): Promise<AudioBufferSourceNode | null> {
  const audio = await running();
  if (!audio) return null;
  const node = audio.createBufferSource();
  node.buffer = await load(audio, sound);
  node.connect(audio.destination);
  node.start();
  return node;
}

/** Plays it, for whoever has sounds on. */
export function playSound(sound: TSound) {
  if (!readNotificationPrefs().sounds) return;
  start(sound).catch(() => undefined);
}

/** Those that have to be there at once. Asked for with the first press. */
const AT_ONCE: TSound[] = ["handover", "message", "sent", "delivered", "ring"];

/** Gets the sounds ready the first time something is pressed. Returns how to stop. */
export function prepareSounds(): () => void {
  const ready = () => {
    stop();
    void running().then((audio) => {
      if (audio) for (const sound of AT_ONCE) void load(audio, sound);
    });
  };
  const stop = () => {
    window.removeEventListener("pointerdown", ready);
    window.removeEventListener("keydown", ready);
  };
  window.addEventListener("pointerdown", ready);
  window.addEventListener("keydown", ready);
  return stop;
}

/** Four bars at 118 beats a minute: where the tune begins again (design/sound/build.ts). */
const TUNE_S = (60 / 118) * 16;
const TONE_S = 4;

/**
 * For as long as it rings, here or on the customer's side. Returns how to stop it.
 * Each round is set on the clock of the sound itself while the one before still plays,
 * so there is no gap, and it comes up over the first few seconds instead of startling.
 */
export function ring(direction: "in" | "out"): () => void {
  // The tone of waiting is part of the call, like the voice after it.
  if (direction === "in" && !readNotificationPrefs().sounds) return () => {};
  const [sound, every] =
    direction === "in"
      ? (["ring", TUNE_S] as const)
      : (["ringback", TONE_S] as const);
  let isOver = false;
  let timer: ReturnType<typeof setInterval> | undefined;
  let volume: GainNode | null = null;
  const begin = async () => {
    const audio = await running();
    if (!audio || isOver) return;
    const buffer = await load(audio, sound);
    if (isOver) return;
    const gain = audio.createGain();
    volume = gain;
    gain.connect(audio.destination);
    let next = audio.currentTime + 0.05;
    if (direction === "in") {
      gain.gain.setValueAtTime(0.45, next);
      gain.gain.linearRampToValueAtTime(1, next + 5);
    }
    const add = () => {
      // Timers of a tab in the back come a second apart: be ahead of them.
      while (next < audio.currentTime + 2.5) {
        const node = audio.createBufferSource();
        node.buffer = buffer;
        node.connect(gain);
        node.start(next);
        next += every;
      }
    };
    add();
    timer = setInterval(add, 500);
  };
  begin().catch(() => undefined);
  return () => {
    isOver = true;
    clearInterval(timer);
    const gain = volume;
    if (!gain) return;
    // Let go of, not cut off.
    const now = gain.context.currentTime;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setTargetAtTime(0, now, 0.04);
    setTimeout(() => gain.disconnect(), 400);
  };
}

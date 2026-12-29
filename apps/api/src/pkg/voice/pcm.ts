import { CALL_FRAME, CALL_RATE } from "@palaloe/contracts";

/** Sound as numbers: one channel, 16 bits. */

const TAPS = 16;

/**
 * Changes the rate of a stream piece by piece, without a click between them.
 * A short windowed sinc: speech needs no more, and a call costs next to nothing.
 */
export function resampler(from: number, to: number) {
  if (from === to) return (piece: Int16Array) => piece;
  const divisor = gcd(from, to);
  const up = to / divisor;
  const down = from / divisor;
  // What the slower side cannot carry is taken out, or it comes back as noise.
  const cut = Math.min(1, up / down) * 0.92;
  const phases = Array.from({ length: up }, (_, phase) => {
    const taps = Array.from({ length: TAPS }, (_, i) => {
      const at = i - TAPS / 2 + 1 - phase / up;
      const sinc =
        at === 0 ? cut : Math.sin(Math.PI * at * cut) / (Math.PI * at);
      return sinc * (0.5 + 0.5 * Math.cos((2 * Math.PI * at) / TAPS));
    });
    const sum = taps.reduce((all, one) => all + one, 0);
    return taps.map((one) => one / sum);
  });
  let kept = new Int16Array(TAPS);
  /** Where the next sample is, counted in steps of `up` into `kept`. */
  let position = 0;
  return (piece: Int16Array): Int16Array => {
    const input = new Int16Array(kept.length + piece.length);
    input.set(kept);
    input.set(piece, kept.length);
    const out: number[] = [];
    let start = Math.floor(position / up);
    while (start + TAPS <= input.length) {
      const taps = phases[position % up] as number[];
      let sum = 0;
      for (let i = 0; i < TAPS; i++) {
        sum += (input[start + i] as number) * (taps[i] as number);
      }
      out.push(clip(sum));
      position += down;
      start = Math.floor(position / up);
    }
    const used = Math.min(start, input.length);
    kept = input.slice(used);
    position -= used * up;
    return Int16Array.from(out);
  };
}

const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
const clip = (value: number) =>
  Math.max(-32768, Math.min(32767, Math.round(value)));

export const bytesOf = (pcm: Int16Array) =>
  new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength);
/** A copy: bytes off a socket need not start on an even address. */
export const samplesOf = (bytes: Uint8Array) =>
  new Int16Array(bytes.slice(0, bytes.length & ~1).buffer);

/** A stream of bytes as samples: a piece may end in the middle of one. */
export async function* inSamples(
  stream: AsyncIterable<Uint8Array>
): AsyncGenerator<Int16Array> {
  let half = new Uint8Array(0);
  for await (const piece of stream) {
    const bytes = new Uint8Array(half.length + piece.length);
    bytes.set(half);
    bytes.set(piece, half.length);
    const whole = bytes.length & ~1;
    half = bytes.slice(whole);
    if (whole > 0) yield samplesOf(bytes.subarray(0, whole));
  }
}

/** As a file any browser plays. */
export function toWav(pcm: Int16Array): Uint8Array<ArrayBuffer> {
  const file = new Uint8Array(44 + pcm.byteLength);
  const head = new DataView(file.buffer);
  const write = (at: number, text: string) =>
    file.set(new TextEncoder().encode(text), at);
  write(0, "RIFF");
  head.setUint32(4, 36 + pcm.byteLength, true);
  write(8, "WAVEfmt ");
  head.setUint32(16, 16, true);
  head.setUint16(20, 1, true);
  head.setUint16(22, 1, true);
  head.setUint32(24, CALL_RATE, true);
  head.setUint32(28, CALL_RATE * 2, true);
  head.setUint16(32, 2, true);
  head.setUint16(34, 16, true);
  write(36, "data");
  head.setUint32(40, pcm.byteLength, true);
  file.set(bytesOf(pcm), 44);
  return file;
}

const FRAME_MS = (CALL_FRAME / CALL_RATE) * 1000;
const MS = CALL_RATE / 1000;

/** How loud a piece is, by its power. */
export function loudness(pcm: Int16Array): number {
  let sum = 0;
  for (const sample of pcm) sum += sample * sample;
  return Math.sqrt(sum / Math.max(1, pcm.length));
}

/** Of a voice: louder than this, and than what is always there. */
const QUIET = 250;
const OVER_NOISE = 3;

/** Tells, frame by frame, whether somebody speaks, in a quiet room or a street. */
export function voiceIn() {
  let noise = QUIET;
  return (frame: Int16Array): boolean => {
    const level = loudness(frame);
    // What is always there goes up slowly, and down at once.
    noise = Math.max(60, Math.min(level, noise * 1.02));
    return level > Math.max(QUIET, noise * OVER_NOISE);
  };
}

// --- As loud as the next ---------------------------------------------------------

/** What a voice on the phone is as loud as, -20 dB of the most there is. */
const WANTED = 3_300;
/** Quieter than this is a breath, and says nothing of the voice. */
const BREATH = 260;
const MOST_GAIN = 4;
const STEP = 20 * MS;
/** A voice is judged by this much of it, and by nothing after. */
const JUDGED = 100;

/** Of each voice, by its power over the pieces it spoke in so far. */
const known = new Map<string, { sum: number; count: number }>();

/**
 * Voices are recorded at whatever level their owner had: one is a third as loud as the
 * next. This brings them to the same, once for all that a voice says, so what is said
 * softly in a sentence stays soft.
 */
export function leveler(voice: string) {
  const heard = known.get(voice) ?? { sum: 0, count: 0 };
  known.set(voice, heard);
  let gain: number | null = null;
  return (pcm: Int16Array): Int16Array => {
    for (let at = 0; at + STEP <= pcm.length; at += STEP) {
      const level = loudness(pcm.subarray(at, at + STEP));
      if (level < BREATH || heard.count >= JUDGED) continue;
      heard.sum += level * level;
      heard.count++;
    }
    if (heard.count === 0) return pcm;
    const wanted = Math.max(
      1 / MOST_GAIN,
      Math.min(MOST_GAIN, WANTED / Math.sqrt(heard.sum / heard.count))
    );
    const from = gain ?? wanted;
    gain = wanted;
    return Int16Array.from(pcm, (sample, i) =>
      soft(sample * (from + ((wanted - from) * i) / pcm.length))
    );
  };
}

const KNEE = 24_000;
/** Louder than there is room for is pressed together, not cut off. */
function soft(value: number): number {
  const size = Math.abs(value);
  if (size <= KNEE) return Math.round(value);
  const over = (size - KNEE) / (32_767 - KNEE);
  return Math.round(
    Math.sign(value) * (KNEE + (32_767 - KNEE) * Math.tanh(over))
  );
}

// --- At the pace of listening -------------------------------------------------------

/** Sound that ends or begins in the middle clicks: it goes and comes in this long. */
const FADE = 6 * MS;
/** Going on after it was held, it takes up what it was saying from the last pause. */
const BACK = 700 * MS;
const PAUSE = 30 * MS;

const isSilent = (frame: Int16Array) => frame.every((sample) => sample === 0);

/**
 * Says what it is given at the pace people hear it, and silence in between: a
 * line that hears nothing thinks we are gone. One frame of 60 ms at a time.
 */
export class Mouth {
  private queue: Int16Array[] = [];
  private samples = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private due = 0;
  private isHolding = false;
  /** What was cut off, to fade out. */
  private tail: Int16Array | null = null;
  private isFresh = true;
  /** The last of what was said, for going back to a pause. */
  private said = new Int16Array(0);

  /** `most`: how far it may fall behind before it skips ahead, in ms. */
  constructor(
    private readonly say: (frame: Int16Array) => void,
    public most = Number.POSITIVE_INFINITY,
    /** The line fills silence in by itself, and would fall behind on ours. */
    private readonly isSteady: () => boolean = () => false
  ) {}

  start() {
    if (this.timer) return;
    this.due = performance.now();
    this.tick();
  }

  stop() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.clear();
  }

  add(pcm: Int16Array) {
    if (pcm.length === 0) return;
    this.queue.push(pcm);
    this.samples += pcm.length;
    // Late is worse than gone, when someone is waiting for an answer.
    while (this.pending > this.most && this.queue.length > 1) {
      this.samples -= this.queue.shift()?.length ?? 0;
    }
  }

  /** Whoever spoke was interrupted. */
  clear() {
    if (!this.isHolding) this.fade();
    this.queue = [];
    this.samples = 0;
    this.isHolding = false;
    this.said = new Int16Array(0);
  }

  /** Says nothing for now, and keeps what it has. */
  set isHeld(isHeld: boolean) {
    if (isHeld === this.isHolding) return;
    this.isHolding = isHeld;
    if (isHeld) this.fade();
    else this.goBack();
  }
  get isHeld() {
    return this.isHolding;
  }

  /** How much is left to say, in ms. */
  get pending() {
    return this.samples / MS;
  }

  private fade() {
    const [first] = this.queue;
    if (!first || this.isFresh) return;
    const last = first.subarray(0, FADE);
    this.tail = last.map((sample, i) =>
      Math.round(sample * (1 - (i + 1) / last.length))
    );
    this.isFresh = true;
  }

  /** To the last moment it was quiet: nobody goes on in the middle of a word. */
  private goBack() {
    const { said } = this;
    this.said = new Int16Array(0);
    for (let at = said.length - PAUSE; at >= 0; at -= PAUSE / 2) {
      if (loudness(said.subarray(at, at + PAUSE)) > BREATH) continue;
      const again = said.slice(at);
      if (again.length === 0) return;
      this.queue.unshift(again);
      this.samples += again.length;
      return;
    }
  }

  private tick() {
    const frame = this.take();
    if (!this.isSteady() || !isSilent(frame)) this.say(frame);
    this.due += FRAME_MS;
    const wait = this.due - performance.now();
    // After a long pause of the whole process: from now on, not all at once.
    if (wait < -1000) this.due = performance.now();
    this.timer = setTimeout(() => this.tick(), Math.max(0, wait));
  }

  private take(): Int16Array {
    const frame = new Int16Array(CALL_FRAME);
    let filled = 0;
    if (this.tail) {
      frame.set(this.tail);
      filled = this.tail.length;
      this.tail = null;
    }
    if (this.isHolding) return frame;
    const begin = filled;
    while (filled < CALL_FRAME) {
      const [first] = this.queue;
      if (!first) break;
      const part = first.subarray(0, CALL_FRAME - filled);
      frame.set(part, filled);
      filled += part.length;
      if (part.length === first.length) this.queue.shift();
      else this.queue[0] = first.subarray(part.length);
    }
    const taken = filled - begin;
    this.samples -= taken;
    if (taken === 0) {
      this.isFresh = true;
      return frame;
    }
    const now = frame.subarray(begin, filled);
    const said = new Int16Array(Math.min(BACK, this.said.length + now.length));
    const kept = said.length - now.length;
    if (kept > 0) said.set(this.said.subarray(this.said.length - kept));
    said.set(now, Math.max(0, kept));
    this.said = said;
    if (this.isFresh) {
      for (let i = 0; i < Math.min(FADE, taken); i++) {
        now[i] = Math.round(((now[i] as number) * (i + 1)) / FADE);
      }
      this.isFresh = false;
    }
    return frame;
  }
}

/**
 * Silence for a listener where nothing comes: whoever hears nothing at all for a while
 * takes the call for over. A phone that changes networks sends nothing for seconds.
 */
export function steady(hear: (frame: Int16Array) => void) {
  let last = performance.now();
  const timer = setInterval(() => {
    // Three frames late is more than a hiccup.
    if (performance.now() - last > 3 * FRAME_MS) {
      hear(new Int16Array(CALL_FRAME));
    }
  }, FRAME_MS);
  timer.unref();
  return {
    hear(frame: Int16Array) {
      last = performance.now();
      hear(frame);
    },
    stop: () => clearInterval(timer),
  };
}

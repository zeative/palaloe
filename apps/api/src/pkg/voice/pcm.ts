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

/**
 * Says what it is given at the pace people hear it, and silence in between: a
 * line that hears nothing thinks we are gone. One frame of 60 ms at a time.
 */
export class Mouth {
  private queue: Int16Array[] = [];
  private samples = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private due = 0;
  /** Says nothing for now, and keeps what it has. */
  isHeld = false;

  /** `most`: how far it may fall behind before it skips ahead, in ms. */
  constructor(
    private readonly say: (frame: Int16Array) => void,
    public most = Number.POSITIVE_INFINITY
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
    this.queue = [];
    this.samples = 0;
    this.isHeld = false;
  }

  /** How much is left to say, in ms. */
  get pending() {
    return (this.samples / CALL_RATE) * 1000;
  }

  private tick() {
    this.say(this.take());
    this.due += FRAME_MS;
    const wait = this.due - performance.now();
    // After a long pause of the whole process: from now on, not all at once.
    if (wait < -1000) this.due = performance.now();
    this.timer = setTimeout(() => this.tick(), Math.max(0, wait));
  }

  private take(): Int16Array {
    const frame = new Int16Array(CALL_FRAME);
    if (this.isHeld) return frame;
    let filled = 0;
    while (filled < CALL_FRAME) {
      const [first] = this.queue;
      if (!first) break;
      const part = first.subarray(0, CALL_FRAME - filled);
      frame.set(part, filled);
      filled += part.length;
      if (part.length === first.length) this.queue.shift();
      else this.queue[0] = first.subarray(part.length);
    }
    this.samples -= filled;
    return frame;
  }
}

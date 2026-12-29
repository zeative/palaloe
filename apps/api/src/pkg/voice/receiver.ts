import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { CALL_RATE } from "@palaloe/contracts";

/**
 * What arrives of a voice over a bad connection, made whole. Packets come late, in the
 * wrong order, or not at all; played as they come, a word loses its middle.
 *
 * libopus knows what to do about it, and its wrapper leaves both things out: the copy
 * of a packet that travels in the next one, and going on for a moment with what was
 * heard. So it is called here directly.
 */

type TOpus = {
  memory: WebAssembly.Memory;
  malloc: (size: number) => number;
  free: (at: number) => void;
  opus_decoder_get_size: (channels: number) => number;
  opus_decoder_init: (at: number, rate: number, channels: number) => number;
  opus_decode: (
    at: number,
    data: number,
    bytes: number,
    pcm: number,
    samples: number,
    fec: number
  ) => number;
};

let loaded: TOpus | null = null;
/** Once, before the first call. */
function load(): TOpus {
  if (loaded) return loaded;
  const wrapper = fileURLToPath(
    import.meta.resolve("@evan/opus/wasm/index.mjs")
  );
  const file = readFileSync(wrapper.replace(/index\.mjs$/, "opus.wasm"));
  const nothing = () => undefined;
  const { exports } = new WebAssembly.Instance(new WebAssembly.Module(file), {
    wasi_snapshot_preview1: {
      fd_seek: nothing,
      fd_write: nothing,
      fd_close: nothing,
      proc_exit: nothing,
    },
    env: { emscripten_notify_memory_growth: nothing },
  });
  loaded = exports as unknown as TOpus;
  return loaded;
}

const MOST_BYTES = 2048;
/** Of one packet: 120 ms is the longest there is. */
const MOST_SAMPLES = (CALL_RATE / 1000) * 120;
/** 20 ms, as every phone sends them. */
const PIECE = CALL_RATE / 50;

class Decoder {
  private readonly opus = load();
  private readonly state = this.opus.malloc(this.opus.opus_decoder_get_size(1));
  private readonly data = this.opus.malloc(MOST_BYTES);
  private readonly pcm = this.opus.malloc(MOST_SAMPLES * 2);

  constructor() {
    this.opus.opus_decoder_init(this.state, CALL_RATE, 1);
  }

  /** Null for a packet that is damaged. */
  private run(bytes: Uint8Array | null, samples: number, isCopy: boolean) {
    if (bytes && bytes.length > MOST_BYTES) return null;
    const { memory } = this.opus;
    if (bytes) new Uint8Array(memory.buffer).set(bytes, this.data);
    const count = this.opus.opus_decode(
      this.state,
      bytes ? this.data : 0,
      bytes?.length ?? 0,
      this.pcm,
      samples,
      isCopy ? 1 : 0
    );
    return count > 0
      ? new Int16Array(memory.buffer.slice(this.pcm, this.pcm + count * 2))
      : null;
  }
  decode = (bytes: Uint8Array) => this.run(bytes, MOST_SAMPLES, false);
  /** The one before this one, from the copy it carries. */
  before = (bytes: Uint8Array) => this.run(bytes, PIECE, true);
  /** 20 ms that never came: it goes on with what it heard, and fades. */
  guess = () => this.run(null, PIECE, false);

  free() {
    for (const at of [this.state, this.data, this.pcm]) this.opus.free(at);
  }
}

/** Timestamps count at this rate, whatever is inside. */
const CLOCK = 48_000;
const STEP = (PIECE * CLOCK) / CALL_RATE;
/** How far others may overtake one before it counts as lost: 40 ms. */
const WAIT = 2 * STEP;
/** More than this is not filled up: they were away. */
const MOST = CLOCK;

/**
 * Puts packets back in turn, and fills what is missing. It waits only when something
 * is, so a good connection costs nothing.
 */
export class Receiver {
  private readonly decoder = new Decoder();
  private readonly early = new Map<
    number,
    { sequence: number; payload: Uint8Array }
  >();
  private next: number | null = null;
  private lastSequence = 0;
  private last = 0;
  private turns = 0;
  private isFree = false;

  constructor(private readonly heard: (pcm: Int16Array) => void) {}

  packet(sequence: number, timestamp: number, payload: Uint8Array) {
    if (this.isFree) return;
    const at = this.unwrapped(timestamp);
    this.next ??= at;
    // More than a second behind: their clock began again, and with it their voice.
    if (at < this.next - MOST) {
      this.early.clear();
      this.next = at;
    }
    if (at < this.next) return;
    this.early.set(at, { sequence, payload });
    while (this.early.size > 0) {
      const first = Math.min(...this.early.keys());
      const one = this.early.get(first);
      if (!one) return;
      const isNext = ((this.lastSequence + 1) & 0xffff) === one.sequence;
      // In the silence between words nothing is sent, and nothing is missing.
      if (first === this.next || isNext || first - this.next > MOST) {
        this.early.delete(first);
        const pcm = this.decoder.decode(one.payload);
        this.lastSequence = one.sequence;
        this.next = first + (pcm ? (pcm.length * CLOCK) / CALL_RATE : STEP);
        if (pcm) this.heard(pcm);
        continue;
      }
      if (Math.max(...this.early.keys()) - this.next < WAIT) return;
      const after = this.early.get(this.next + STEP);
      const pcm = after
        ? this.decoder.before(after.payload)
        : this.decoder.guess();
      if (pcm) this.heard(pcm);
      this.lastSequence = (this.lastSequence + 1) & 0xffff;
      this.next += STEP;
    }
  }

  close() {
    if (!this.isFree) this.decoder.free();
    this.isFree = true;
  }

  /** It starts over after a day of counting, or in the middle of a call. */
  private unwrapped(timestamp: number): number {
    if (timestamp < this.last - 2 ** 31) this.turns++;
    else if (timestamp > this.last + 2 ** 31 && this.turns > 0) {
      return timestamp + (this.turns - 1) * 2 ** 32;
    }
    this.last = timestamp;
    return timestamp + this.turns * 2 ** 32;
  }
}

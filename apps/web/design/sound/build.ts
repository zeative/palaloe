// Palaloe's own sounds, played on an instrument that only exists here:
//   bun design/sound/build.ts            writes the WAVs beside this file (git ignores them)
//   bun design/sound/build.ts --encode   and the MP3s the app plays, with ffmpeg
//
// It needs four recordings in raw/, which are not in the repository: they were made with
// ElevenLabs, whose terms let them be used in something but not be passed on by
// themselves. RAW says what each is; any clean one like it does, with its note.
//
// Three notes say the name: pa, la, loe. High, low, and up past where it began, on E,
// B and F sharp. Everything the app has to say is a part of that phrase, so it is
// known after two notes. The instrument is a soft mallet on a small wooden bar over a
// bronze kettle:
//   wood    the hit, gone in a tenth of a second
//   bronze  what rings on after it
//   ombak   every note is two, a few hertz apart, one a little left and one a little
//           right. They drift in and out of each other, as the pairs of a gamelan do
//   bubble  the last note comes up from below, like a drop. It is the speech bubble
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const RATE = 48_000;
type TStereo = [Float32Array, Float32Array];

const hz = (note: number) => 440 * 2 ** ((note - 69) / 12);
const A2 = 45,
  B2 = 47,
  E3 = 52,
  Fs3 = 54,
  B3 = 59,
  E4 = 64,
  Fs4 = 66,
  A4 = 69;
const B4 = 71,
  Cs5 = 73,
  E5 = 76,
  Fs5 = 78,
  A5 = 81,
  B5 = 83,
  E6 = 88,
  B6 = 95;

/** The same every time, so a build changes nothing that was not changed. */
function noise(seed: number) {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) | 0;
    return state / 2 ** 31;
  };
}

/** The recordings, and the note each has: how fast to play it for another. */
const RAW = {
  /** A small bonang, struck once with a padded mallet. */
  bronze: { file: "bronze.wav", hz: 617.4, starts: 0 },
  /** One note on a marimba, with a yarn mallet. */
  wood: { file: "wood.wav", hz: 393.1, starts: 0 },
  /** A bubble popped with the mouth. */
  bubble: { file: "bubble.wav", hz: 860, starts: 0 },
  /** A woodblock. */
  tap: { file: "tap.wav", hz: 984, starts: 0 },
};
type TRaw = keyof typeof RAW;

/** 32-bit stereo, as ffmpeg writes it with -c:a pcm_f32le. From just before the hit. */
const recordings = new Map<TRaw, Float32Array>();
function recording(name: TRaw): Float32Array {
  const known = recordings.get(name);
  if (known) return known;
  const bytes = readFileSync(path.join(import.meta.dir, "raw", RAW[name].file));
  const at = bytes.indexOf("data") + 8;
  const count = Math.floor((bytes.length - at) / 8);
  const mono = new Float32Array(count);
  let peak = 0;
  for (let i = 0; i < count; i++) {
    mono[i] =
      (bytes.readFloatLE(at + i * 8) + bytes.readFloatLE(at + i * 8 + 4)) / 2;
    peak = Math.max(peak, Math.abs(mono[i]!));
  }
  let first = mono.findIndex((v) => Math.abs(v) > peak * 0.06);
  first = Math.max(0, first - Math.round(0.002 * RATE));
  const cut = mono.slice(first).map((v) => v / peak);
  recordings.set(name, cut);
  return cut;
}

const HALF = 16;
/** Between two samples, without what would fold back when it is played faster. */
function between(from: Float32Array, at: number, speed: number): number {
  const cut = Math.min(1, 1 / speed) * 0.94;
  const mid = Math.floor(at);
  let sum = 0;
  for (let k = mid - HALF + 1; k <= mid + HALF; k++) {
    const x = at - k;
    const v = from[k];
    if (v === undefined) continue;
    const s = x === 0 ? cut : Math.sin(Math.PI * cut * x) / (Math.PI * x);
    sum += v * s * (0.5 + 0.5 * Math.cos((Math.PI * x) / HALF));
  }
  return sum;
}

type TLayer = {
  at: number;
  /** In hertz. */
  to: number;
  loud: number;
  lasts: number;
  pan: number;
  /** Seconds to come up in, for what should ring but not hit. */
  rise?: number;
  /** Dulls it, in hertz. */
  under?: number;
  bubble?: boolean;
};

/** Adds a recording at another pitch. */
function sample(out: TStereo, name: TRaw, layer: TLayer) {
  const {
    at,
    to,
    loud,
    lasts,
    pan,
    rise = 0.0008,
    under = 16_000,
    bubble,
  } = layer;
  const from = recording(name);
  const speed = to / RAW[name].hz;
  const start = Math.round(at * RATE);
  const left = Math.cos(((pan + 1) * Math.PI) / 4) * loud * 1.4;
  const right = Math.sin(((pan + 1) * Math.PI) / 4) * loud * 1.4;
  const dull = 1 - Math.exp((-2 * Math.PI * under) / RATE);
  let place = 0;
  let one = 0;
  let two = 0;
  for (let i = 0; start + i < out[0].length && place < from.length; i++) {
    const t = i / RATE;
    const now = speed * (bubble ? 1 - 0.09 * Math.exp(-t / 0.021) : 1);
    one += dull * (between(from, place, now) - one);
    two += dull * (one - two);
    const shape =
      Math.min(1, t / rise) * Math.exp((-6.91 * t) / (lasts * 1.15));
    out[0][start + i]! += two * shape * left;
    out[1][start + i]! += two * shape * right;
    place += now;
  }
}

/**
 * Under the recordings, so every note is exactly in tune and has a middle:
 * [times the note, how loud, how long it lasts beside the note, how much force it takes]
 */
const OVERTONES: readonly (readonly [number, number, number, number])[] = [
  [0.5, 0.07, 0.35, 0],
  [1, 0.62, 1, 0],
  [2, 0.05, 0.42, 0.4],
  [3.984, 0.07, 0.2, 0.9],
];

type TStrike = {
  at: number;
  note: number;
  /** 0 to 1. Harder is brighter, not only louder. */
  force: number;
  /** Seconds until it is gone (60 dB down). */
  lasts: number;
  /** The last note: comes up from below. */
  bubble?: boolean;
  /** Left -1 to right 1. */
  pan?: number;
};

function strike(out: TStereo, hit: TStrike) {
  const { at, note, force, lasts, bubble, pan = 0 } = hit;
  const f = hz(note);
  const start = Math.round(at * RATE);
  const length = Math.min(out[0].length - start, Math.ceil(lasts * 1.2 * RATE));
  // Slower for low notes, as the pairs are tuned.
  const beat = 2.6 * (f / 440) ** 0.25;
  const rise = 0.0022 * RATE;

  for (const [times, loud, life, needs] of OVERTONES) {
    // Above this it is hiss, and on a phone's speaker it is all there is.
    if (f * times > 11_000) continue;
    const gain = loud * force ** (0.9 + needs);
    const decay = 6.91 / (lasts * life * RATE);
    const isPair = times === 1 || times === 3.984;
    for (const side of isPair ? [-1, 1] : [0]) {
      const base = f * times + (side * beat) / 2;
      const where = Math.max(-1, Math.min(1, pan + side * 0.4));
      const left = Math.cos(((where + 1) * Math.PI) / 4);
      const right = Math.sin(((where + 1) * Math.PI) / 4);
      let phase = side > 0 ? 0.35 : 0;
      for (let i = 0; i < length; i++) {
        const t = i / RATE;
        const bend = bubble ? 1 - 0.09 * Math.exp(-t / 0.021) : 1;
        phase += (2 * Math.PI * base * bend) / RATE;
        const attack =
          i < rise ? 0.5 - 0.5 * Math.cos((Math.PI * i) / rise) : 1;
        const value =
          Math.sin(phase) *
          gain *
          attack *
          Math.exp(-decay * i) *
          (isPair ? 0.62 : 1);
        out[0][start + i]! += value * left;
        out[1][start + i]! += value * right;
      }
    }
  }

  // The recordings on top: the hit from the wood, the ring from two kettles.
  const bright = 1_400 + 9_500 * force ** 1.4;
  sample(out, "wood", {
    at,
    to: f,
    loud: 0.62 * force ** 1.1,
    lasts: Math.min(lasts, 0.42),
    pan,
    under: bright,
    bubble,
  });
  for (const side of [-1, 1]) {
    sample(out, "bronze", {
      at: at + (side > 0 ? 0.004 : 0),
      to: f + (side * beat) / 2,
      loud: 0.3 * force ** 1.15,
      lasts: lasts * 1.1,
      pan: Math.max(-1, Math.min(1, pan + side * 0.55)),
      rise: 0.006,
      under: bright * 0.8,
      bubble,
    });
  }
  if (bubble) {
    sample(out, "bubble", {
      at: Math.max(0, at - 0.012),
      to: 940,
      loud: 0.2 * force,
      lasts: 0.12,
      pan,
      under: 5_000,
    });
  }

  // The felt, and the box under the bar.
  const next = noise(note * 7919 + start);
  let low = 0;
  let band = 0;
  for (let i = 0; i < Math.min(length, 0.06 * RATE); i++) {
    const t = i / RATE;
    // A band around 1.4 kHz.
    low += 0.17 * band;
    band += 0.17 * (next() - low - 0.9 * band);
    const felt = band * 0.1 * force ** 1.5 * Math.exp(-t / 0.0045);
    const box =
      Math.sin(2 * Math.PI * 185 * t) * 0.13 * force * Math.exp(-t / 0.014);
    const soft = Math.min(1, i / (0.001 * RATE));
    out[0][start + i]! += (felt + box) * soft;
    out[1][start + i]! += (felt + box) * soft;
  }
}

/** Only the drop: what is sent goes up. */
function drop(
  out: TStereo,
  at: number,
  from: number,
  to: number,
  loud: number,
  lasts: number,
) {
  const start = Math.round(at * RATE);
  let phase = 0;
  for (let i = 0; i < lasts * RATE; i++) {
    const t = i / RATE;
    const f = hz(to) - (hz(to) - hz(from)) * Math.exp(-t / (lasts * 0.28));
    phase += (2 * Math.PI * f) / RATE;
    const shape = Math.sin(Math.PI * Math.min(1, t / lasts) ** 0.45) ** 1.5;
    const value = (Math.sin(phase) + 0.12 * Math.sin(2 * phase)) * loud * shape;
    out[0][start + i]! += value;
    out[1][start + i]! += value;
  }
}

/** A small room with soft walls: eight echoes that feed each other. */
function room(dry: TStereo, seconds: number, wet: number): TStereo {
  const LINES = [1423, 1637, 1811, 1987, 2251, 2467, 2741, 2999];
  const lines = LINES.map((length) => new Float32Array(length));
  const dull = new Float32Array(8);
  const feed = LINES.map((length) => 10 ** ((-3 * length) / (seconds * RATE)));
  const before = Math.round(0.009 * RATE);
  const out: TStereo = [
    new Float32Array(dry[0].length),
    new Float32Array(dry[0].length),
  ];
  let bassL = 0;
  let bassR = 0;
  for (let i = 0; i < dry[0].length; i++) {
    const inL = dry[0][i - before] ?? 0;
    const inR = dry[1][i - before] ?? 0;
    // Without the low end, which would only make it muddy.
    bassL += 0.035 * (inL - bassL);
    bassR += 0.035 * (inR - bassR);
    const taps = lines.map((line, k) => line[i % line.length]!);
    const sum = taps.reduce((a, b) => a + b, 0) / 4;
    let left = 0;
    let right = 0;
    for (let k = 0; k < 8; k++) {
      dull[k]! += 0.42 * ((taps[k]! - sum) * feed[k]! - dull[k]!);
      const line = lines[k]!;
      line[i % line.length] =
        dull[k]! + (k % 2 ? inR - bassR : inL - bassL) * 0.4;
      if (k % 2) right += taps[k]! * (k % 4 === 1 ? 1 : -1);
      else left += taps[k]! * (k % 4 === 0 ? 1 : -1);
    }
    out[0][i] = dry[0][i]! + left * wet;
    out[1][i] = dry[1][i]! + right * wet;
  }
  return out;
}

/** To its loudness, without what nobody hears at either end. */
function finish(sound: TStereo, peakDb: number): TStereo {
  let peak = 0;
  for (const side of sound)
    for (const v of side) peak = Math.max(peak, Math.abs(v));
  const gain = 10 ** (peakDb / 20) / peak;
  let end = 0;
  for (let i = 0; i < sound[0].length; i++) {
    if (
      Math.abs(sound[0][i]! * gain) > 0.0006 ||
      Math.abs(sound[1][i]! * gain) > 0.0006
    )
      end = i;
  }
  const length = Math.min(sound[0].length, end + Math.round(0.03 * RATE));
  const fade = Math.round(0.03 * RATE);
  return sound.map((side) => {
    const cut = side.slice(0, length);
    for (let i = 0; i < length; i++) {
      cut[i]! *= gain * Math.min(1, (length - i) / fade);
    }
    return cut;
  }) as TStereo;
}

/**
 * The ringtone. It goes round: the next one starts on the beat while the last note of
 * this one still rings (`ring` in components/notifications/audio.ts, which has its
 * length too). On the five notes E, F sharp, A, B and C sharp nothing clashes.
 */
const RING = { bars: 4, step: 60 / 118 / 4 };

/** [step in the bar, note, force, seconds] */
type TBar = readonly (readonly [number, number, number, number])[];

const MELODY: readonly TBar[] = [
  // The name, and the name asked again a little higher.
  [
    [0, E5, 0.86, 0.4],
    [1, B4, 0.72, 0.4],
    [2, Fs5, 0.96, 1],
    [8, E5, 0.84, 0.4],
    [9, B4, 0.7, 0.4],
    [10, A5, 0.98, 1],
  ],
  [
    [0, Fs5, 0.8, 0.5],
    [3, E5, 0.74, 0.45],
    [6, Cs5, 0.78, 0.6],
    [10, E5, 0.7, 0.4],
    [12, B4, 0.8, 0.8],
  ],
  [
    [0, E5, 0.86, 0.4],
    [1, B4, 0.72, 0.4],
    [2, Fs5, 0.96, 0.9],
    [8, A5, 0.84, 0.4],
    [9, Fs5, 0.72, 0.4],
    [10, B5, 1, 1.1],
  ],
  // And down again to where it can begin once more.
  [
    [0, A5, 0.82, 0.5],
    [3, Fs5, 0.76, 0.45],
    [6, E5, 0.78, 0.5],
    [8, Cs5, 0.7, 0.4],
    [10, B4, 0.82, 1.1],
  ],
];
/** Two players who fill each other's gaps, as in a gamelan: one left, one right. */
const LEFT: TBar = [
  [0, E4, 0.4, 0.3],
  [3, B4, 0.34, 0.24],
  [6, E4, 0.38, 0.3],
  [9, Cs5, 0.3, 0.22],
  [12, E4, 0.38, 0.3],
  [14, B4, 0.32, 0.24],
];
const RIGHT: TBar = [
  [1, Fs4, 0.3, 0.24],
  [4, A4, 0.36, 0.26],
  [7, Fs4, 0.32, 0.24],
  [10, A4, 0.34, 0.26],
  [13, Fs4, 0.32, 0.24],
  [15, A4, 0.3, 0.22],
];
const BASS = [E3, A2, Fs3, B2];

function tune(out: TStereo) {
  for (const [bar, notes] of MELODY.entries()) {
    const from = bar * 16 * RING.step;
    const hit =
      (pan: number, bubble = false) =>
      ([step, note, force, lasts]: TBar[number]) =>
        strike(out, {
          at: from + step * RING.step,
          note,
          force,
          lasts,
          pan,
          bubble: bubble && force > 0.95,
        });
    notes.forEach(hit(0, true));
    // They come in after the name has been heard once.
    LEFT.filter(([step]) => bar > 0 || step > 3).forEach(hit(-0.6));
    RIGHT.filter(([step]) => bar > 0 || step > 3).forEach(hit(0.6));
    const root = BASS[bar]!;
    for (const [step, force, lasts] of [
      [0, 0.62, 0.9],
      [6, 0.4, 0.4],
      [10, 0.5, 0.6],
    ] as const) {
      hit(0)([step, root, force, lasts]);
    }
    for (const step of [4, 12]) {
      sample(out, "tap", {
        at: from + step * RING.step,
        to: hz(E6),
        loud: 0.12,
        lasts: 0.05,
        pan: step === 4 ? 0.3 : -0.3,
        under: 7_000,
      });
    }
  }
}

type TSound = {
  /** When it plays. */
  about: string;
  seconds: number;
  /** How loud beside the others: what comes often is quiet. */
  peak: number;
  room?: [seconds: number, wet: number];
  /** Presses it together, warmly: what has to be heard across a room. */
  drive?: number;
  /** Kilobits a second; 128 when left out. */
  kbps?: number;
  play: (out: TStereo) => void;
};

const PA = { note: E5, pan: -0.25 };
const LA = { note: B4, pan: 0.2 };
const LOE = { note: Fs5, pan: 0, bubble: true };

export const SOUNDS: Record<string, TSound> = {
  handover: {
    about: "The AI gives a chat to a person: the whole name",
    seconds: 2.6,
    peak: -5,
    play(out) {
      strike(out, { ...PA, at: 0, force: 0.78, lasts: 0.55 });
      strike(out, { ...LA, at: 0.115, force: 0.66, lasts: 0.6 });
      strike(out, { ...LOE, at: 0.25, force: 0.95, lasts: 1.5 });
      strike(out, { note: B5, at: 0.262, force: 0.3, lasts: 1.1, pan: 0.35 });
      strike(out, { note: Fs5, at: 0.72, force: 0.26, lasts: 0.9, pan: -0.3 });
    },
  },
  message: {
    about: "Someone wrote: the end of the name",
    seconds: 1.6,
    peak: -11,
    play(out) {
      strike(out, { ...LA, at: 0, force: 0.46, lasts: 0.32 });
      strike(out, { ...LOE, at: 0.095, force: 0.62, lasts: 0.75 });
    },
  },
  sent: {
    about: "Yours is on its way: the bubble alone",
    seconds: 0.4,
    peak: -17,
    room: [0.3, 0.05],
    play(out) {
      sample(out, "bubble", {
        at: 0,
        to: 1_180,
        loud: 0.5,
        lasts: 0.16,
        pan: 0,
        under: 6_500,
      });
      drop(out, 0.004, B4, B5, 0.3, 0.085);
      strike(out, { note: B5, at: 0.05, force: 0.2, lasts: 0.14 });
    },
  },
  delivered: {
    about: "It is there: two taps on the wood",
    seconds: 0.3,
    peak: -23,
    room: [0.25, 0.04],
    play(out) {
      sample(out, "tap", {
        at: 0,
        to: hz(E6),
        loud: 0.5,
        lasts: 0.06,
        pan: -0.15,
        under: 7_000,
      });
      sample(out, "tap", {
        at: 0.075,
        to: hz(B6),
        loud: 0.6,
        lasts: 0.07,
        pan: 0.15,
        under: 9_000,
      });
    },
  },
  ring: {
    about:
      "A customer calls: a tune of four bars that goes round, opened by the name",
    seconds: RING.bars * 16 * RING.step + 2,
    peak: -5,
    kbps: 96,
    drive: 2.4,
    play: tune,
  },
  ringback: {
    about: "Their phone rings: low, and patient",
    seconds: 2,
    peak: -15,
    play(out) {
      strike(out, { note: B3, at: 0, force: 0.5, lasts: 1.3, pan: -0.2 });
      strike(out, { note: Fs4, at: 0.03, force: 0.36, lasts: 1.2, pan: 0.2 });
    },
  },
  connected: {
    about: "They pick up, or an account is linked: up, and open",
    seconds: 1.7,
    peak: -10,
    play(out) {
      strike(out, { note: B4, at: 0, force: 0.5, lasts: 0.35, pan: -0.25 });
      strike(out, { note: Fs5, at: 0.075, force: 0.56, lasts: 0.4, pan: 0.05 });
      strike(out, {
        note: B5,
        at: 0.15,
        force: 0.7,
        lasts: 0.95,
        pan: 0.2,
        bubble: true,
      });
    },
  },
  ended: {
    about: "The call is over: back down",
    seconds: 1.2,
    peak: -13,
    play(out) {
      strike(out, { note: Fs5, at: 0, force: 0.46, lasts: 0.26, pan: 0.15 });
      strike(out, { note: B4, at: 0.12, force: 0.5, lasts: 0.5, pan: -0.1 });
    },
  },
  trouble: {
    about: "A message did not go out: two dull knocks that do not get up",
    seconds: 0.9,
    peak: -9,
    room: [0.35, 0.05],
    play(out) {
      strike(out, { note: E4, at: 0, force: 0.72, lasts: 0.16 });
      strike(out, { note: E4 - 1, at: 0.15, force: 0.66, lasts: 0.24 });
    },
  },
};

function render(sound: TSound) {
  const {
    seconds,
    play,
    peak,
    drive,
    room: [size, wet] = [0.95, 0.11],
  } = sound;
  const dry: TStereo = [
    new Float32Array(seconds * RATE),
    new Float32Array(seconds * RATE),
  ];
  play(dry);
  const out = room(dry, size, wet);
  if (drive) {
    let most = 0;
    for (const side of out)
      for (const v of side) most = Math.max(most, Math.abs(v));
    for (const side of out) {
      for (let i = 0; i < side.length; i++)
        side[i] = Math.tanh((side[i]! / most) * drive);
    }
  }
  return finish(out, peak);
}

function wav([left, right]: TStereo): Uint8Array {
  const bytes = Buffer.alloc(44 + left.length * 4);
  bytes.write("RIFF", 0);
  bytes.writeUInt32LE(36 + left.length * 4, 4);
  bytes.write("WAVEfmt ", 8);
  bytes.writeUInt32LE(16, 16);
  bytes.writeUInt16LE(1, 20);
  bytes.writeUInt16LE(2, 22);
  bytes.writeUInt32LE(RATE, 24);
  bytes.writeUInt32LE(RATE * 4, 28);
  bytes.writeUInt16LE(4, 32);
  bytes.writeUInt16LE(16, 34);
  bytes.write("data", 36);
  bytes.writeUInt32LE(left.length * 4, 40);
  const next = noise(1);
  const to16 = (v: number) =>
    // A last breath of noise, so a tail fades instead of stepping down.
    Math.max(-32_768, Math.min(32_767, Math.round(v * 32_767 + next() * 0.5)));
  for (let i = 0; i < left.length; i++) {
    bytes.writeInt16LE(to16(left[i]!), 44 + i * 4);
    bytes.writeInt16LE(to16(right[i]!), 46 + i * 4);
  }
  return bytes;
}

if (import.meta.main) {
  const here = import.meta.dir;
  const wavs = path.join(here, "wav");
  const mp3s = path.join(here, "../../public/sounds");
  for (const dir of [wavs, mp3s]) mkdirSync(dir, { recursive: true });
  for (const [name, sound] of Object.entries(SOUNDS)) {
    const samples = render(sound);
    writeFileSync(path.join(wavs, `${name}.wav`), wav(samples));
    console.log(name.padEnd(10), `${(samples[0].length / RATE).toFixed(2)}s`);
    if (!process.argv.includes("--encode")) continue;
    const done = Bun.spawnSync([
      ...(process.env.FFMPEG ?? "ffmpeg").split(" "),
      ...["-y", "-loglevel", "error", "-i", path.join(wavs, `${name}.wav`)],
      ...[
        "-c:a",
        "libmp3lame",
        "-b:a",
        `${sound.kbps ?? 128}k`,
        "-map_metadata",
        "-1",
      ],
      ...["-write_xing", "1", path.join(mp3s, `${name}.mp3`)],
    ]);
    if (!done.success) throw new Error(done.stderr.toString());
  }
}

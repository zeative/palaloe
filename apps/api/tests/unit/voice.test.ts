import { describe, expect, test } from "bun:test";
import { CALL_FRAME } from "@palaloe/contracts";
import { leveler, loudness, Mouth, resampler, steady } from "$pkg/voice/pcm";

const tone = (hertz: number, rate: number, seconds: number) =>
  Int16Array.from({ length: rate * seconds }, (_, i) =>
    Math.round(10_000 * Math.sin((2 * Math.PI * hertz * i) / rate))
  );
/** How loud, away from both ends. */
const level = (pcm: Int16Array) => {
  const middle = pcm.slice(200, -200);
  return Math.sqrt(
    middle.reduce((sum, one) => sum + one * one, 0) / middle.length
  );
};
const inPieces = (pcm: Int16Array, change: (p: Int16Array) => Int16Array) => {
  const out: number[] = [];
  for (let at = 0; at < pcm.length; at += 311) {
    out.push(...change(pcm.slice(at, at + 311)));
  }
  return Int16Array.from(out);
};

describe("changing the rate", () => {
  test.each([
    [16_000, 48_000],
    [48_000, 16_000],
    [24_000, 16_000],
    [16_000, 24_000],
  ])("from %i to %i keeps a voice, piece by piece", (from, to) => {
    const out = inPieces(tone(1_000, from, 1), resampler(from, to));
    expect(Math.abs(out.length - to)).toBeLessThan(20);
    expect(level(out) / level(tone(1_000, to, 1))).toBeCloseTo(1, 1);
    // Zero crossings: it is still the same note.
    let crossings = 0;
    for (let i = 1; i < out.length; i++) {
      if ((out[i - 1] as number) < 0 && (out[i] as number) >= 0) crossings++;
    }
    expect(Math.abs(crossings - 1_000)).toBeLessThan(5);
  });

  test("takes out what the slower one cannot carry", () => {
    const out = inPieces(tone(11_000, 48_000, 1), resampler(48_000, 16_000));
    expect(level(out)).toBeLessThan(700);
  });
});

test("it is said at the pace of listening, with silence in between", async () => {
  const said: Int16Array[] = [];
  const mouth = new Mouth((frame) => said.push(frame));
  mouth.add(new Int16Array(CALL_FRAME * 2.5).fill(7));
  mouth.start();
  await Bun.sleep(320);
  mouth.stop();
  expect(said.length).toBeGreaterThanOrEqual(5);
  expect(said.length).toBeLessThanOrEqual(7);
  expect(said.every((frame) => frame.length === CALL_FRAME)).toBe(true);
  expect(said[1]?.at(-1)).toBe(7);
  expect([said[2]?.[0], said[2]?.at(-1)]).toEqual([7, 0]);
  expect(said[4]?.every((one) => one === 0)).toBe(true);
});

/** What comes out in so many frames, said at once. */
async function said(
  frames: number,
  run: (mouth: Mouth, at: number) => void,
  isSteady = false
): Promise<Int16Array[]> {
  const out: Int16Array[] = [];
  let at = 0;
  const { promise, resolve } = Promise.withResolvers<void>();
  const mouth = new Mouth(
    (frame) => out.push(frame),
    undefined,
    () => isSteady
  );
  const timer = setInterval(() => {
    if (at < frames) run(mouth, at++);
    else resolve();
  }, 60);
  mouth.start();
  await promise;
  clearInterval(timer);
  mouth.stop();
  return out;
}
/** The largest step from one sample to the next: a click. */
const step = (pcm: number[]) =>
  pcm.reduce(
    (most, one, i) => Math.max(most, Math.abs(one - (pcm[i - 1] ?? one))),
    0
  );

test("cut off, it fades: there is no click", async () => {
  const out = await said(5, (mouth, at) => {
    if (at === 0) mouth.add(new Int16Array(CALL_FRAME * 6).fill(8_000));
    if (at === 3) mouth.clear();
  });
  const all = out.flatMap((frame) => [...frame]);
  expect(Math.max(...all)).toBe(8_000);
  expect(step(all)).toBeLessThan(200);
});

test("held for nothing, it goes on from the last pause and not within a word", async () => {
  const word = (level: number) =>
    Int16Array.from({ length: 4_800 }, (_, i) =>
      i < 800 ? 0 : level + (i % 2)
    );
  const out = await said(16, (mouth, at) => {
    if (at === 0) {
      mouth.add(word(4_000));
      mouth.add(word(7_000));
    }
    if (at === 7) mouth.isHeld = true;
    if (at === 9) {
      const before = mouth.pending;
      mouth.isHeld = false;
      expect(mouth.pending).toBeGreaterThan(before);
    }
  });
  const all = out.flatMap((frame) => [...frame]);
  // The second word is begun again, the first is not.
  expect(all.filter((one) => one >= 7_000).length).toBeGreaterThan(4_400);
  expect(all.filter((one) => one >= 4_000 && one < 4_100).length).toBeLessThan(
    4_100
  );
});

test("a line that is quiet by itself is not sent silence", async () => {
  const out = await said(
    6,
    (mouth, at) => {
      if (at === 2) mouth.add(new Int16Array(CALL_FRAME).fill(500));
    },
    true
  );
  expect(out.length).toBeLessThanOrEqual(2);
});

test("every voice is as loud as the next, and keeps its ups and downs", () => {
  const quiet = tone(200, 16_000, 2).map((one) => one / 7);
  const loud = tone(200, 16_000, 2).map((one) => one * 2);
  const [a, b] = [leveler("quiet one")(quiet), leveler("loud one")(loud)];
  expect(loudness(a) / loudness(b)).toBeGreaterThan(0.9);
  expect(loudness(b) / loudness(a)).toBeGreaterThan(0.9);
  // The same voice later in the call: what is said softly stays soft.
  const again = leveler("loud one");
  const [normal, soft] = [again(loud), again(loud.map((one) => one / 4))];
  expect(loudness(normal) / loudness(soft)).toBeCloseTo(4, 0);
  expect(Math.max(...b)).toBeLessThan(32_767);
});

test("whoever listens hears silence when nothing comes", async () => {
  const heard: Int16Array[] = [];
  const line = steady((frame) => heard.push(frame));
  line.hear(new Int16Array(CALL_FRAME).fill(5));
  await Bun.sleep(500);
  line.stop();
  expect(heard[0]?.[0]).toBe(5);
  expect(heard.length).toBeGreaterThan(3);
  expect(heard.at(-1)?.every((one) => one === 0)).toBe(true);
});

test("someone live skips ahead rather than falling behind", () => {
  const mouth = new Mouth(() => undefined, 200);
  for (let i = 0; i < 10; i++) mouth.add(new Int16Array(CALL_FRAME));
  expect(mouth.pending).toBeLessThanOrEqual(200);
});

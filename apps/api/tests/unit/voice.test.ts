import { describe, expect, test } from "bun:test";
import { CALL_FRAME } from "@palaloe/contracts";
import { Mouth, resampler } from "$pkg/voice/pcm";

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

test("someone live skips ahead rather than falling behind", () => {
  const mouth = new Mouth(() => undefined, 200);
  for (let i = 0; i < 10; i++) mouth.add(new Int16Array(CALL_FRAME));
  expect(mouth.pending).toBeLessThanOrEqual(200);
});

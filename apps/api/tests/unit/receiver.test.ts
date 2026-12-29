import { afterAll, describe, expect, test } from "bun:test";
import { Encoder } from "@evan/opus/wasm/index.mjs";
import { Receiver } from "$pkg/voice/receiver";

/** A voice as a phone sends it: 20 ms at a time, each with a copy of the one before. */
const SECONDS = 4;
const packets = (() => {
  const encoder = new Encoder({
    channels: 1,
    sample_rate: 16_000,
    application: "voip",
  });
  // By number, as this build has none of the properties: bit rate, copies, for a loss
  // of a tenth.
  encoder.ctl(4002, 24_000);
  encoder.ctl(4012, 1);
  encoder.ctl(4014, 10);
  return Array.from({ length: SECONDS * 50 }, (_, n) =>
    encoder.encode(
      Int16Array.from({ length: 320 }, (_, i) => {
        const t = (n * 320 + i) / 16_000;
        const swell = 0.6 + 0.4 * Math.sin(2 * Math.PI * 3 * t);
        return Math.round(9_000 * swell * Math.sin(2 * Math.PI * 220 * t));
      })
    )
  );
})();

type TPacket = { sequence: number; timestamp: number; payload: Uint8Array };
const FROM = { sequence: 65_500, timestamp: 2 ** 32 - 20 * 960 };
/** Both counters start over on the way. */
const all: TPacket[] = packets.map((payload, n) => ({
  sequence: (FROM.sequence + n) & 0xffff,
  timestamp: (FROM.timestamp + n * 960) % 2 ** 32,
  payload,
}));
const receivers: Receiver[] = [];
afterAll(() => {
  for (const one of receivers) one.close();
});
function hear(arriving: TPacket[]): Int16Array {
  const out: number[] = [];
  const receiver = new Receiver((pcm) => out.push(...pcm));
  receivers.push(receiver);
  for (const { sequence, timestamp, payload } of arriving) {
    receiver.packet(sequence, timestamp, payload);
  }
  return Int16Array.from(out);
}
const distance = (a: Int16Array, b: Int16Array) =>
  Math.sqrt(
    a.reduce((sum, one, i) => sum + (one - (b[i] ?? 0)) ** 2, 0) / a.length
  );
const whole = hear(all);

describe("a voice over a bad connection", () => {
  test("is all there when nothing is wrong", () => {
    expect(whole.length).toBe(SECONDS * 16_000);
  });

  test("keeps its length, and nearly its sound, when packets are lost", () => {
    const heard = hear(all.filter((_, n) => n % 25 !== 7));
    expect(heard.length).toBe(whole.length);
    // Left out, everything after the first gap is out of step.
    expect(distance(whole, heard)).toBeLessThan(1_500);
  });

  test("is put back in order, and what comes twice is heard once", () => {
    const mixed = all.flatMap((one, n) =>
      n % 10 === 3 ? [] : n % 10 === 4 ? [one, all[n - 1] as TPacket] : [one]
    );
    expect(distance(whole, hear([...mixed, ...all.slice(-3)]))).toBe(0);
  });

  test("does not make up what was only silence", () => {
    // Nothing is sent for a second, and the count of packets goes on.
    const quiet = all.map((one, n) =>
      n < 50 ? one : { ...one, timestamp: (one.timestamp + 48_000) % 2 ** 32 }
    );
    expect(hear(quiet).length).toBe(whole.length);
  });

  test("goes on after a damaged packet, and after they were away", () => {
    const damaged = all.map((one, n) =>
      n === 20 ? { ...one, payload: new Uint8Array([255, 255, 255]) } : one
    );
    expect(hear(damaged).length).toBeGreaterThan(whole.length - 700);
    const away = hear([...all.slice(0, 50), ...all.slice(150)]);
    expect(away.length).toBe(100 * 320);
  });
});

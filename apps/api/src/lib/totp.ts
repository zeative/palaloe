import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * The six digits an authenticator app shows (RFC 6238): SHA-1 over the half minute
 * it is, as every app has it.
 */

const STEP_MS = 30_000;
const DIGITS = 6;
const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

/** How the apps take a secret that is typed. */
export function toBase32(bytes: Uint8Array): string {
  let text = "";
  let bits = 0;
  let value = 0;
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      text += BASE32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
    value &= (1 << bits) - 1;
  }
  return bits > 0 ? text + BASE32[(value << (5 - bits)) & 31] : text;
}

export const stepAt = (now: number) => Math.floor(now / STEP_MS);

export function codeAt(secret: Uint8Array, step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const hash = createHmac("sha1", secret).update(counter).digest();
  const at = (hash.at(-1) as number) & 15;
  const number = hash.readUInt32BE(at) & 0x7fff_ffff;
  return String(number % 10 ** DIGITS).padStart(DIGITS, "0");
}

/**
 * The half minute a code is for, or null when it is wrong. One before and one after
 * count too: clocks differ, and people type slowly.
 */
export function stepOf(
  secret: Uint8Array,
  code: string,
  now = Date.now()
): number | null {
  const given = Buffer.from(code);
  let found: number | null = null;
  for (const step of [stepAt(now) - 1, stepAt(now), stepAt(now) + 1]) {
    const right = Buffer.from(codeAt(secret, step));
    if (given.length === right.length && timingSafeEqual(given, right)) {
      found = step;
    }
  }
  return found;
}

/** What the QR code says to the app. */
export function linkOf(secret: string, issuer: string, account: string) {
  // The app shows "Senja: rina@senja.id"; a colon of its own would cut it.
  const name = issuer.replaceAll(":", " ").trim();
  const query = new URLSearchParams({ secret, issuer: name });
  return `otpauth://totp/${encodeURIComponent(name)}:${encodeURIComponent(account)}?${query}`;
}

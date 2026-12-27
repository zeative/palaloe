import type { Context, MiddlewareHandler } from "hono";
import { getConnInfo } from "hono/bun";
import { env } from "$pkg/config";
import { refuse } from "./http";

/** Callers remembered per limiter; past it the longest idle are forgotten. */
const MAX_CALLERS = 10_000;

/**
 * The address a request came from. X-Forwarded-For is only believed for the
 * hops named in TRUST_PROXY_HOPS, counted from the right: everything further
 * left was written by the caller.
 */
export function addressOf(c: Context, hops = env.TRUST_PROXY_HOPS): string {
  if (hops > 0) {
    const chain = (c.req.header("x-forwarded-for") ?? "")
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);
    const seen = chain.at(-hops);
    if (seen) return seen;
  }
  try {
    return getConnInfo(c).remote.address ?? "unknown";
  } catch {
    // app.request() in tests has no socket.
    return "unknown";
  }
}

/** One customer has a whole /64 of IPv6 addresses to go through: count it as one. */
export function callerKey(address: string): string {
  if (!address.includes(":") || address.startsWith("::ffff:")) return address;
  const [head = "", tail = ""] = address.split("::");
  const front = head.split(":").filter(Boolean);
  const back = tail.split(":").filter(Boolean);
  const gap = Array<string>(Math.max(0, 8 - front.length - back.length)).fill(
    "0"
  );
  return [...front, ...gap, ...back]
    .slice(0, 4)
    .map((part) => Number.parseInt(part, 16).toString(16))
    .join(":");
}

/**
 * A token bucket: `burst` requests at once, refilled evenly over `perMs`.
 * Kept in this process, which holds while the API runs as one container.
 * Returns how many seconds to wait, or 0 when the request may go on.
 */
export function createBucket(burst: number, perMs: number) {
  const callers = new Map<string, { left: number; at: number }>();

  return (key: string, now = Date.now()): number => {
    const seen = callers.get(key);
    const refilled = seen
      ? Math.min(burst, seen.left + ((now - seen.at) / perMs) * burst)
      : burst;
    const allowed = refilled >= 1;
    // Re-inserted at the end, so the map stays ordered by last use.
    callers.delete(key);
    callers.set(key, { left: allowed ? refilled - 1 : refilled, at: now });
    if (callers.size > MAX_CALLERS) {
      const idle = callers.keys().next().value;
      if (idle !== undefined) callers.delete(idle);
    }
    return allowed ? 0 : Math.ceil(((1 - refilled) / burst) * (perMs / 1000));
  };
}

/** Slows down guessing: ten tries a minute, then one every six seconds, per address. */
export function throttleGuesses(aMinute = 10): MiddlewareHandler {
  const take = createBucket(aMinute, 60_000);
  return async (c, next) => {
    const wait = take(callerKey(addressOf(c)));
    if (wait > 0) {
      c.header("Retry-After", String(wait));
      return refuse(c, 429, "Too many attempts. Wait a moment and try again.");
    }
    await next();
  };
}

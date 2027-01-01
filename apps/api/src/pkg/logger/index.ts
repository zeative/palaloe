import { AsyncLocalStorage } from "node:async_hooks";
import { env } from "$pkg/config";

export type TRequestContext = {
  requestId: string;
  /** Where it came from, and with which browser. */
  address?: string | null;
  userAgent?: string | null;
  /** Who asks, once that is known (lib/access.ts). */
  who?: { id: string; name: string } | null;
  /** The accounts they work in; null, or not there: all of them (crm/sight.ts). */
  channels?: string[] | null;
  /** What of those is closed to them; not there: nothing. */
  closed?: string[];
  /** Or which of the company's own systems, by its key (modules/open). */
  via?: { id: string; name: string } | null;
  /** What the caller reads: chosen on their browser, and what that asks for. */
  language?: { chosen: string | null; accepts: string | null };
};

/**
 * One JSON object per line on stdout or stderr, for whatever collects the
 * container's output. A line written while a request is being served carries
 * that request's id, the same one the response has in `x-request-id`. The rest of
 * the context is for the list of who did what (modules/activity), not for the log.
 */
export const requestContext = new AsyncLocalStorage<TRequestContext>();

const LEVELS = ["info", "warn", "error", "silent"] as const;
type Level = Exclude<(typeof LEVELS)[number], "silent">;
const threshold = LEVELS.indexOf(env.LOG_LEVEL);
type Fields = Record<string, unknown>;

/** Errors have no enumerable fields, so JSON would print them as `{}`. */
function readable(value: unknown): unknown {
  if (!(value instanceof Error)) return value;
  const { name, message, stack } = value;
  const code = (value as { code?: unknown }).code;
  return { name, message, ...(code ? { code } : {}), stack };
}

function write(level: Level, message: string, fields: Fields = {}) {
  if (LEVELS.indexOf(level) < threshold) return;
  const requestId = requestContext.getStore()?.requestId;
  const line = JSON.stringify({
    time: new Date().toISOString(),
    level,
    message,
    ...(requestId ? { requestId } : {}),
    ...Object.fromEntries(
      Object.entries(fields).map(([key, value]) => [key, readable(value)])
    ),
  });
  (level === "info" ? process.stdout : process.stderr).write(`${line}\n`);
}

export const log = {
  info: (message: string, fields?: Fields) => write("info", message, fields),
  warn: (message: string, fields?: Fields) => write("warn", message, fields),
  error: (message: string, fields?: Fields) => write("error", message, fields),
};

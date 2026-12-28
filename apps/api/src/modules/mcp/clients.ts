import { timingSafeEqual } from "node:crypto";
import { resolve4, resolve6 } from "node:dns/promises";
import { isIP } from "node:net";
import { z } from "zod";
import { isPublic } from "$lib/dns";
import { readUpTo } from "$lib/read-up-to";
import { log } from "$pkg/logger";
import { sign } from "$pkg/secrets";

/**
 * Which app asks to be let in. It either has an address where it says who it is (a
 * Client ID Metadata Document), or it registers here first (RFC 7591). Of one that
 * registers nothing is kept: what it said of itself is its ID, signed by us, so
 * nobody can fill the database from outside.
 */

export type TClient = { id: string; name: string; redirects: string[] };

const HOME = /^(localhost|127\.0\.0\.1|\[::1\])$/;
/** They would do something in the browser rather than open an app. */
const NEVER = new Set([
  "http:",
  "ws:",
  "wss:",
  "ftp:",
  "file:",
  "blob:",
  "data:",
  "about:",
  "javascript:",
  "vbscript:",
]);

/** A program on somebody's own computer listens there, on whatever port is free. */
const isLoopback = ({ protocol, hostname }: URL) =>
  protocol === "http:" && HOME.test(hostname);

/** https, a program on this computer, or one with a kind of address of its own. */
export function mayGoBackTo(address: string): boolean {
  if (!URL.canParse(address)) return false;
  const url = new URL(address);
  if (url.hash || url.username || url.password) return false;
  return isLoopback(url) || !NEVER.has(url.protocol);
}

/** To the letter, except for the port of a program on this computer (RFC 8252). */
export function isRegistered({ redirects }: TClient, address: string) {
  if (!mayGoBackTo(address)) return false;
  if (redirects.includes(address)) return true;
  const url = new URL(address);
  if (!isLoopback(url)) return false;
  return redirects.some((one) => {
    const known = new URL(one);
    return (
      isLoopback(known) &&
      known.hostname === url.hostname &&
      known.pathname === url.pathname &&
      known.search === url.search
    );
  });
}

/** Where it leads, for whoever has to decide. */
export function placeOf(address: string): { host: string; isLocal: boolean } {
  const url = new URL(address);
  if (isLoopback(url)) return { host: "localhost", isLocal: true };
  return url.protocol === "https:"
    ? { host: url.host, isLocal: false }
    : { host: url.protocol.slice(0, -1), isLocal: true };
}

const nameSchema = z
  .string()
  .transform((name) =>
    name
      // Nothing that turns a line around or hides a part of it.
      .replace(/[\p{C}\p{Zl}\p{Zp}]+/gu, " ")
      .trim()
      .slice(0, 60)
  )
  .catch("");
const redirectsSchema = z
  .array(z.string().max(1000).refine(mayGoBackTo))
  .min(1)
  .max(10);

// --- One that registers -------------------------------------------------------------

const PREFIX = "app_";
export const registerSchema = z.object({
  client_name: nameSchema.optional(),
  redirect_uris: redirectsSchema,
});

export function register({
  client_name: said,
  redirect_uris: redirects,
}: z.output<typeof registerSchema>): TClient {
  const name = said || placeOf(redirects[0] as string).host;
  const body = Buffer.from(JSON.stringify([name, redirects])).toString(
    "base64url"
  );
  return { id: `${PREFIX}${body}.${sign(`mcp:${body}`)}`, name, redirects };
}

function registered(id: string): TClient | null {
  const [body = "", signature = ""] = id.slice(PREFIX.length).split(".");
  const given = Buffer.from(signature);
  const ours = Buffer.from(sign(`mcp:${body}`));
  if (given.length !== ours.length || !timingSafeEqual(given, ours))
    return null;
  const [name, redirects] = JSON.parse(
    Buffer.from(body, "base64url").toString()
  ) as [string, string[]];
  return { id, name, redirects };
}

// --- One that says it at an address ----------------------------------------------------

const documentSchema = z.object({
  client_id: z.string(),
  client_name: nameSchema.optional(),
  // One we would not go to is no reason to refuse the others.
  redirect_uris: z
    .array(z.string())
    .transform((all) => all.filter(mayGoBackTo))
    .refine((all) => all.length > 0),
});
const MAX_DOCUMENT = 20_000;
const LOOK_MS = 5_000;
const KNOWN_MS = 10 * 60_000;
const known = new Map<string, { client: TClient; at: number }>();
/** As after a start. */
export const forget = () => known.clear();

/** Not one of this network: anyone signed in can have an address looked up. */
async function isOutside(host: string): Promise<boolean> {
  if (isIP(host) || !host.includes(".")) return false;
  const none = () => [] as string[];
  const [four, six] = await Promise.all([
    resolve4(host).catch(none),
    resolve6(host).catch(none),
  ]);
  return (
    four.length + six.length > 0 &&
    four.every(isPublic) &&
    six.every((ip) => /^[23]/.test(ip))
  );
}
/** Replaced in tests, where no name leads anywhere. */
export const outside = { isOutside };

async function published(id: string): Promise<TClient | null> {
  const kept = known.get(id);
  if (kept && Date.now() - kept.at < KNOWN_MS) return kept.client;
  const url = new URL(id);
  if (
    url.pathname === "/" ||
    url.port ||
    url.hash ||
    url.username ||
    !(await outside.isOutside(url.hostname))
  ) {
    return null;
  }
  try {
    const response = await fetch(id, {
      headers: { Accept: "application/json", "User-Agent": "Palaloe" },
      redirect: "manual",
      signal: AbortSignal.timeout(LOOK_MS),
    });
    if (!response.ok) return null;
    const { bytes, isWhole } = await readUpTo(response, MAX_DOCUMENT);
    if (!isWhole) return null;
    const read = documentSchema.safeParse(
      JSON.parse(new TextDecoder().decode(bytes))
    );
    // Or one could pass itself off as another.
    if (!read.success || read.data.client_id !== id) return null;
    const client = {
      id,
      name: read.data.client_name || url.host,
      redirects: read.data.redirect_uris,
    };
    if (known.size > 200) known.clear();
    known.set(id, { client, at: Date.now() });
    return client;
  } catch (error) {
    log.warn("An app did not say who it is", { host: url.host, error });
    return null;
  }
}

export async function find(id: string): Promise<TClient | null> {
  if (id.startsWith(PREFIX)) return registered(id);
  return id.startsWith("https://") && URL.canParse(id) ? published(id) : null;
}

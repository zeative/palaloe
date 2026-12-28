import { request } from "node:https";
import { isIP } from "node:net";
import {
  apiUrl,
  type domainSchema,
  type foundAddressSchema,
  type TConnection,
  type TDomain,
} from "@palaloe/contracts";
import type { z } from "zod";
import {
  addressesOf,
  isCloudflare,
  isPublic,
  keeperOf,
  zoneOf,
} from "$lib/dns";
import { isReachable } from "$lib/reachable";
import { fail, ok, type Result } from "$lib/result";
import * as Activity from "$modules/activity/service";
import * as Connections from "$modules/connections/service";
import {
  addressFrom,
  apiAddress,
  setFound,
  setOwnHost,
  webAddress,
} from "$pkg/address";
import { env } from "$pkg/config";
import { accountsOf, isOn, stateOf } from "$pkg/connections";
import { log } from "$pkg/logger";
import { prisma } from "$pkg/prisma";
import { sign } from "$pkg/secrets";

/**
 * The address of this install. Mostly nobody has to set it: whoever runs the
 * server (Dokploy, Coolify, a proxy of one's own) gave it a name already, and
 * the owner's browser tells us which one it opened.
 *
 * On a server of its own (compose.server.yaml) the owner can set a name in the
 * app instead. They add one DNS record, and this watches until it leads here
 * and HTTPS works. The certificate comes from our own proxy (Caddy), which
 * fetches one for the name it is asked for, after asking us whether that is
 * ours.
 */

const ID = "own";
const FOUND_ID = "found";
/** Often while someone sits waiting for it, and later once in a while. */
const SOON_MS = 5_000;
const LATER_MS = 60_000;
const EAGER_MS = 15 * 60_000;
/** Asking for a certificate too often gets a name refused for an hour. */
const CERTIFICATE_MS = 20_000;
/** By then it is not only slow: something is in the way. */
const SLOW_MS = 2 * 60_000;

type TWatched = {
  host: string;
  serverIp: string | null;
  isReady: boolean;
  zone: string | null;
  isUnknown: boolean;
  provider: TDomain["provider"];
  state: TDomain["state"];
  leadsTo: string | null;
  /** When it was set: how patient to be. */
  since: number;
  /** Since when only the certificate is missing. */
  hereSince: number | null;
  triedAt: number;
};
let watched: TWatched | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;

const fresh = (host: string, serverIp: string | null): TWatched => ({
  host,
  serverIp,
  isReady: false,
  zone: null,
  isUnknown: false,
  provider: null,
  state: "record",
  leadsTo: null,
  since: Date.now(),
  hereSince: null,
  triedAt: 0,
});

/** At start: the name that works, or the one that was being waited for. */
export async function load(): Promise<void> {
  const rows = await prisma.domain.findMany();
  const row = rows.find(({ id }) => id === ID);
  const seen = rows.find(({ id }) => id === FOUND_ID);
  setFound(
    seen
      ? { origin: `https://${seen.host}`, isWhole: seen.readyAt !== null }
      : null
  );
  stopWatching();
  if (!row) {
    watched = null;
    setOwnHost(null);
    return;
  }
  watched = fresh(row.host, row.serverIp);
  if (row.readyAt) {
    watched.isReady = true;
    watched.state = "ready";
    setOwnHost(row.host);
  } else {
    setOwnHost(null);
    schedule(0);
  }
}

export function stopWatching() {
  if (timer) clearTimeout(timer);
  timer = null;
}

function schedule(ms: number) {
  stopWatching();
  timer = setTimeout(() => {
    void look().catch((error) =>
      log.error("The domain could not be checked", { error })
    );
  }, ms);
  timer.unref();
}

async function look() {
  const one = watched;
  if (!one || one.isReady || !env.PROXY_HOST) return;
  const zone = await zoneOf(one.host);
  one.zone = zone?.zone ?? null;
  one.isUnknown = zone === null;
  const kept = zone && keeperOf(zone.servers);
  one.provider = kept ?? null;
  const { four, six } = zone
    ? await addressesOf(one.host, zone.servers)
    : { four: [], six: [] };
  const [first] = four;
  const isHere =
    first !== undefined &&
    // Never sent to look at something inside this network.
    four.every(isPublic) &&
    // Unless its address is known, anywhere may be here: the next step tells.
    (four.every(isCloudflare) ||
      one.serverIp === null ||
      four.includes(one.serverIp));
  // A certificate is asked for over IPv6 too, wherever that leads.
  const strayed = six.length > 0 && !four.every(isCloudflare) ? six[0] : null;
  one.leadsTo = isHere ? (strayed ?? null) : (first ?? six[0] ?? null);
  one.state = isHere && !strayed ? "certificate" : "record";
  one.hereSince =
    one.state === "certificate" ? (one.hereSince ?? Date.now()) : null;

  if (
    one.state === "certificate" &&
    Date.now() - one.triedAt > CERTIFICATE_MS
  ) {
    one.triedAt = Date.now();
    if (await answersAt(one.host, { at: env.PROXY_HOST })) {
      // Another name may have been set while this one was asked.
      if (watched === one) await becomeReady(one);
      return;
    }
  }
  if (watched === one) {
    schedule(Date.now() - one.since < EAGER_MS ? SOON_MS : LATER_MS);
  }
}

/**
 * Whether HTTPS for the name ends up at this very install. Long enough for a
 * certificate to be made meanwhile, unless told otherwise.
 */
function answersAt(
  host: string,
  { at, timeout = 45_000 }: { at?: string; timeout?: number } = {}
): Promise<boolean> {
  const nonce = crypto.randomUUID();
  const { hostname, port } = new URL(`https://${host}`);
  return new Promise((resolve) => {
    const asking = request(
      {
        host: at ?? hostname,
        port: port || 443,
        ...(isIP(hostname) ? {} : { servername: hostname }),
        path: `${apiUrl.crm.hello}?nonce=${nonce}`,
        headers: { Host: host },
        timeout,
      },
      (response) => {
        let body = "";
        response.setEncoding("utf8");
        response.on("data", (part: string) => {
          body = (body + part).slice(0, 500);
        });
        response.on("end", () => resolve(body === hello(nonce)));
        response.on("error", () => resolve(false));
      }
    );
    asking.on("timeout", () => asking.destroy());
    asking.on("error", () => resolve(false));
    asking.end();
  });
}

/** What only this install answers to that. */
export const hello = (nonce: string) => sign(`hello ${nonce.slice(0, 64)}`);

async function becomeReady(one: TWatched) {
  const before = apiAddress();
  await prisma.domain.updateMany({
    where: { id: ID, host: one.host },
    data: { readyAt: new Date() },
  });
  one.isReady = true;
  one.state = "ready";
  one.leadsTo = null;
  setOwnHost(one.host);
  log.info("The domain works", { host: one.host });
  await Connections.moved(before);
}

// --- For the owner -----------------------------------------------------------------

/** This server's public address, from the one the browser is at. */
async function ownAddress(at: string | undefined): Promise<string | null> {
  if (!at) return null;
  if (isIP(at)) return isPublic(at) ? at : null;
  const zone = await zoneOf(at);
  if (!zone) return null;
  const { four } = await addressesOf(at, zone.servers);
  // Behind Cloudflare that is Cloudflare's, and ours is nobody's to see.
  return four.find((ip) => isPublic(ip) && !isCloudflare(ip)) ?? null;
}

/** They fetched or were given our address before it changed. */
async function toPaste(): Promise<TConnection[]> {
  const from = addressFrom();
  if (from !== "app" && from !== "found") return [];
  const row = await prisma.domain.findUnique({
    where: { id: from === "app" ? ID : FOUND_ID },
  });
  if (!row?.readyAt) return [];
  const older = await prisma.connection.findMany({
    where: { tokenAt: { lt: row.readyAt } },
    select: { id: true },
  });
  const had = (service: TConnection) =>
    older.some(({ id }) => id === service || id.startsWith(`${service}:`));
  // Meta was told, but for an app with Instagram Login.
  const waits = accountsOf("instagram").some(
    ({ id, keys }) => !(keys.login && stateOf(id)?.heard)
  );
  return [
    ...(waits && had("instagram") ? ["instagram" as const] : []),
    ...(["shopee", "tiktok-shop"] as const).filter(
      (service) => isOn(service) && had(service)
    ),
  ];
}

export async function current(): Promise<Result<TDomain>> {
  const one = watched;
  return ok({
    address: webAddress(),
    from: addressFrom(),
    isReached: isReachable(apiAddress()),
    host: one?.host ?? null,
    state: one?.state ?? "none",
    record: one
      ? {
          name: !one.zone
            ? (one.host.split(".")[0] ?? "@")
            : one.host === one.zone
              ? "@"
              : one.host.slice(0, -one.zone.length - 1),
          value: one.serverIp,
        }
      : null,
    leadsTo: one?.leadsTo ?? null,
    isUnknown: one?.isUnknown ?? false,
    provider: one?.provider ?? null,
    canSet: env.PROXY_HOST !== undefined,
    isSlow:
      !!one?.hereSince && !one.isReady && Date.now() - one.hereSince > SLOW_MS,
    paste: await toPaste(),
  });
}

export async function set({
  host,
  at,
}: z.output<typeof domainSchema>): Promise<Result<TDomain>> {
  if (!env.PROXY_HOST) {
    return fail("The domain is set where this server runs", 409);
  }
  if (watched?.host === host) return current();
  const before = apiAddress();
  const serverIp = (await ownAddress(at)) ?? watched?.serverIp ?? null;
  const row = { host, serverIp, readyAt: null };
  await prisma.domain.upsert({
    where: { id: ID },
    create: { id: ID, ...row },
    update: row,
  });
  watched = fresh(host, serverIp);
  setOwnHost(null);
  await Activity.note("domain_set", { about: host });
  await Connections.moved(before);
  // Looked at once now, so the answer says more than "wait".
  await look();
  return current();
}

/**
 * The owner has it open at this address. It becomes ours when nothing better is
 * known: none yet, or one that stopped working.
 */
export async function found({
  origin,
  nonce,
  answer,
  isChosen,
}: z.output<typeof foundAddressSchema>): Promise<Result<TDomain>> {
  const { host, origin: at } = new URL(origin);
  if (!isReachable(at)) return fail("Only this network can open that", 422);
  const isWhole = answer === hello(nonce);
  const known = await prisma.domain.findUnique({ where: { id: FOUND_ID } });
  if (known?.host === host) {
    if ((known.readyAt !== null) === isWhole) return current();
  } else if (
    known?.readyAt &&
    !isChosen &&
    (!isWhole || (await answersAt(known.host, { timeout: 8_000 })))
  ) {
    return current();
  }
  const before = apiAddress();
  const row = { host, readyAt: isWhole ? new Date() : null };
  await prisma.domain.upsert({
    where: { id: FOUND_ID },
    create: { id: FOUND_ID, ...row },
    update: row,
  });
  setFound({ origin: at, isWhole });
  await Activity.note("domain_set", { about: host });
  log.info("Found the address this is opened at", { host });
  await Connections.moved(before);
  return current();
}

export async function remove(): Promise<Result<TDomain>> {
  const before = apiAddress();
  const host = watched?.host;
  await prisma.domain.deleteMany({ where: { id: ID } });
  if (host) await Activity.note("domain_removed", { about: host });
  await load();
  await Connections.moved(before);
  return current();
}

// --- For the proxy -------------------------------------------------------------------

/** Only a name that was set here gets a certificate: anyone can point one at us. */
export const isOurs = (host: string | undefined) =>
  watched !== null && host?.toLowerCase() === watched.host;

/** Where someone who came without HTTPS belongs; null: they are fine here. */
export function insteadOf(
  host: string | undefined,
  uri: string | undefined
): string | null {
  const name = host?.toLowerCase().replace(/:\d+$/, "");
  return watched?.isReady && name === watched.host
    ? `https://${watched.host}${uri?.startsWith("/") ? uri : "/"}`
    : null;
}

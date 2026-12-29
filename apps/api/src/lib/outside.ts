import { lookup } from "node:dns";
import http from "node:http";
import https from "node:https";
import { BlockList, isIP } from "node:net";
import { brotliDecompressSync, gunzipSync, inflateSync } from "node:zlib";

/**
 * Fetches something from an address nobody here vouches for: a page someone wants the
 * AI to read, a file a tool came up with. It never reaches into the network this
 * server stands in, whatever a name says it leads to: the address is looked at when
 * the connection is made, not before.
 */

const INSIDE = new BlockList();
for (const [net, bits] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  // Many at once, and what is not given out.
  ["224.0.0.0", 3],
] as const) {
  INSIDE.addSubnet(net, bits, "ipv4");
}
/** Of the new kind, only what is given out to the world: 2000::/3. */
const WORLD = new BlockList();
WORLD.addSubnet("2000::", 3, "ipv6");
for (const [net, bits] of [
  // An address of the old kind within one of the new: Teredo, 6to4.
  ["2001::", 32],
  ["2002::", 16],
  ["2001:db8::", 32],
] as const) {
  INSIDE.addSubnet(net, bits, "ipv6");
}

export function isOutside(ip: string): boolean {
  const kind = isIP(ip);
  if (kind === 4) return !INSIDE.check(ip, "ipv4");
  return kind === 6 && WORLD.check(ip, "ipv6") && !INSIDE.check(ip, "ipv6");
}

/** For the tests, whose servers are all in here. */
export const gate = { lets: isOutside };

/** Nothing came back that can be used; the message says why. */
export class OutsideError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OutsideError";
  }
}
const NOT_THERE = "It could not be reached";
const NOT_ALLOWED = "This address is not on the internet";

type TFound = { address: string; family: number };
type TDone = (
  error: Error | null,
  address?: string | TFound[],
  family?: number
) => void;

/** Instead of the usual one: what leads inside is as good as not there. */
function carefully(
  host: string,
  options: { all?: boolean; family?: number | string },
  done: TDone
) {
  lookup(host, { all: true }, (error, all) => {
    if (error) return done(error);
    const open = all.filter(({ address }) => gate.lets(address));
    const [first] = open;
    if (!first) return done(new OutsideError(NOT_ALLOWED));
    if (options.all) return done(null, open);
    done(null, first.address, first.family);
  });
}

export type TOutside = {
  bytes: Uint8Array<ArrayBuffer>;
  /** All of it, rather than the beginning of one that is too large. */
  isWhole: boolean;
  /** In small letters, without what follows it; "" when it does not say. */
  type: string;
  charset: string | null;
  /** What the server wants it to be called, if anything. */
  filename: string | null;
  /** Where it was in the end. */
  url: string;
};

const MAX_HOPS = 5;

type TWay = {
  /** More than this is refused, as soon as that is known. */
  most: number;
  timeoutMs: number;
  accept?: string;
  /** Of one that is larger, its beginning rather than nothing. */
  takesPart?: boolean;
};
/** Of one that is too large: enough to tell what it is. */
const BEGINNING = 4096;

export async function fetchOutside(
  address: string,
  way: TWay
): Promise<TOutside> {
  const until = Date.now() + way.timeoutMs;
  let url = new URL(address);
  for (let hop = 0; hop <= MAX_HOPS; hop++) {
    if (!/^https?:$/.test(url.protocol)) throw new OutsideError(NOT_ALLOWED);
    // A number instead of a name is never looked up.
    const host = url.hostname.replace(/^\[|\]$/g, "");
    if (isIP(host) && !gate.lets(host)) throw new OutsideError(NOT_ALLOWED);
    const found = await once(url, { ...way, until });
    if (!("next" in found)) return { ...found, url: url.href };
    if (!URL.canParse(found.next, url.href)) throw new OutsideError(NOT_THERE);
    url = new URL(found.next, url);
  }
  throw new OutsideError("It redirects without end");
}

/** Some pack it whether it was asked for or not. */
const UNPACK: Record<string, typeof gunzipSync> = {
  gzip: gunzipSync,
  "x-gzip": gunzipSync,
  deflate: inflateSync,
  br: brotliDecompressSync,
};
function unpacked(bytes: Buffer, way: string | undefined, most: number) {
  const unpack = UNPACK[way?.trim().toLowerCase() ?? ""];
  return new Uint8Array(
    unpack ? unpack(bytes, { maxOutputLength: most }) : bytes
  );
}

const NAMED = /filename\*=(?:utf-8'[^']*')([^;]+)|filename="?([^";]+)"?/i;
function nameIn(header: string | undefined): string | null {
  const [, encoded, plain] = NAMED.exec(header ?? "") ?? [];
  try {
    return encoded ? decodeURIComponent(encoded.trim()) : (plain ?? null);
  } catch {
    return null;
  }
}

function once(
  url: URL,
  {
    most,
    until,
    accept,
    takesPart = false,
  }: Omit<TWay, "timeoutMs"> & { until: number }
): Promise<{ next: string } | Omit<TOutside, "url">> {
  return new Promise((resolve, reject) => {
    const refuse = (error: unknown) => {
      clearTimeout(late);
      reject(
        error instanceof OutsideError ? error : new OutsideError(NOT_THERE)
      );
      request.destroy();
    };
    const request = (url.protocol === "https:" ? https : http).get(
      url,
      {
        // One of its own: a kept connection was not looked at for this address.
        agent: false,
        lookup: carefully as never,
        headers: {
          "User-Agent": "Palaloe",
          Accept: accept ?? "*/*",
          "Accept-Encoding": "identity",
        },
      },
      (response) => {
        const { statusCode: status = 0, headers } = response;
        if (status >= 300 && status < 400 && headers.location) {
          clearTimeout(late);
          resolve({ next: headers.location });
          request.destroy();
          return;
        }
        if (status < 200 || status >= 300) {
          return refuse(
            new OutsideError(
              status === 404 || status === 410
                ? `There is nothing at this address (${status})`
                : status === 401 || status === 403
                  ? `It does not let us in (${status})`
                  : `It answered with an error (${status})`
            )
          );
        }
        const tooLarge = new OutsideError("It is too large");
        const isLarge = Number(headers["content-length"]) > most;
        if (isLarge && !takesPart) return refuse(tooLarge);
        const parts: Uint8Array[] = [];
        let size = 0;
        let isDone = false;
        response.on("data", (part: Uint8Array) => {
          if (isDone) return;
          size += part.byteLength;
          if (size > most && !takesPart) return refuse(tooLarge);
          parts.push(part);
          if (size > most || (isLarge && size >= BEGINNING)) {
            finish(false);
            request.destroy();
          }
        });
        response.on("error", refuse);
        response.on("end", () => {
          if (!isDone) finish(!isLarge);
        });
        const finish = (isWhole: boolean) => {
          isDone = true;
          clearTimeout(late);
          const [type = "", ...more] = (headers["content-type"] ?? "").split(
            ";"
          );
          let bytes: Uint8Array<ArrayBuffer>;
          try {
            const all = Buffer.concat(parts);
            bytes = isWhole
              ? unpacked(all, headers["content-encoding"], most)
              : new Uint8Array(all.subarray(0, BEGINNING));
          } catch {
            return refuse(tooLarge);
          }
          resolve({
            bytes,
            isWhole,
            type: type.trim().toLowerCase(),
            charset:
              /charset="?([\w-]+)/i.exec(more.join(";"))?.[1]?.toLowerCase() ??
              null,
            filename: nameIn(headers["content-disposition"]),
          });
        };
      }
    );
    const late = setTimeout(
      () => refuse(new OutsideError("It did not answer in time")),
      Math.max(1, until - Date.now())
    );
    request.on("error", refuse);
  });
}

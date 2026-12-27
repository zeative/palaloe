import { Resolver, resolve4, resolve6, resolveNs } from "node:dns/promises";
import { isIPv4 } from "node:net";

/** Finding out where a name leads, and who can change that. */

const none = () => [] as string[];
/** Registries sell names under these the way they do under ".com". */
const SUFFIX =
  /^(?:[a-z]+|(?:ac|biz|co|com|desa|edu|go|gob|gov|my|ne|net|or|org|ponpes|sch|web)\.[a-z]{2})$/;

/** The domain that was bought, "example.co.id", and the servers that answer for it. */
export async function zoneOf(
  host: string
): Promise<{ zone: string; servers: string[] } | null> {
  for (
    let zone = host;
    zone.includes(".") && !SUFFIX.test(zone);
    zone = zone.slice(zone.indexOf(".") + 1)
  ) {
    const servers = await resolveNs(zone).catch(none);
    if (servers.length > 0) return { zone, servers };
  }
  return null;
}

/**
 * Where a name leads. Asked of the servers that answer for it: anyone else may
 * remember for hours that it did not exist.
 */
export async function addressesOf(
  host: string,
  servers: string[]
): Promise<{ four: string[]; six: string[] }> {
  const resolver = new Resolver({ timeout: 3_000, tries: 2 });
  const own = await Promise.all(
    servers.slice(0, 2).map((server) => resolve4(server).catch(none))
  );
  if (own.flat().length > 0) resolver.setServers(own.flat());
  const ask = async (
    name: string,
    from: Pick<Resolver, "resolve4" | "resolve6">
  ) => {
    const [four, six] = await Promise.all([
      from.resolve4(name).catch(none),
      from.resolve6(name).catch(none),
    ]);
    return { four, six };
  };
  const found = await ask(host, resolver);
  if (found.four.length + found.six.length > 0) return found;
  // Another name for something elsewhere, which its own servers know.
  const [alias] = await resolver.resolveCname(host).catch(none);
  return alias ? ask(alias, { resolve4, resolve6 }) : found;
}

const CLOUDFLARE = [
  "103.21.244.0/22",
  "103.22.200.0/22",
  "103.31.4.0/22",
  "104.16.0.0/13",
  "104.24.0.0/14",
  "108.162.192.0/18",
  "131.0.72.0/22",
  "141.101.64.0/18",
  "162.158.0.0/15",
  "172.64.0.0/13",
  "173.245.48.0/20",
  "188.114.96.0/20",
  "190.93.240.0/20",
  "197.234.240.0/22",
  "198.41.128.0/17",
];
const PRIVATE = [
  "0.0.0.0/8",
  "10.0.0.0/8",
  "100.64.0.0/10",
  "127.0.0.0/8",
  "169.254.0.0/16",
  "172.16.0.0/12",
  "192.168.0.0/16",
];

const toNumber = (ip: string) =>
  ip.split(".").reduce((sum, part) => sum * 256 + Number(part), 0);
const isIn = (ranges: string[]) => (ip: string) =>
  isIPv4(ip) &&
  ranges.some((range) => {
    const [start = "", bits] = range.split("/");
    const size = 2 ** (32 - Number(bits));
    return (
      Math.floor(toNumber(ip) / size) === Math.floor(toNumber(start) / size)
    );
  });

/** Behind its proxy a name leads to Cloudflare, which leads here. */
export const isCloudflare = isIn(CLOUDFLARE);
export const isPublic = (ip: string) => isIPv4(ip) && !isIn(PRIVATE)(ip);

/** Whoever keeps the DNS, by the names of their servers. */
const KEEPERS: [match: RegExp, name: string, url: string][] = [
  [
    /\.ns\.cloudflare\.com$/,
    "Cloudflare",
    "https://dash.cloudflare.com/?to=/:account/:zone/dns/records",
  ],
  [
    /\.domaincontrol\.com$/,
    "GoDaddy",
    "https://dcc.godaddy.com/control/portfolio",
  ],
  [
    /\.registrar-servers\.com$/,
    "Namecheap",
    "https://ap.www.namecheap.com/domains/list/",
  ],
  [/\.dns-parking\.com$/, "Hostinger", "https://hpanel.hostinger.com/"],
  [
    /\.awsdns-/,
    "Route 53",
    "https://console.aws.amazon.com/route53/v2/hostedzones",
  ],
  [
    /\.digitalocean\.com$/,
    "DigitalOcean",
    "https://cloud.digitalocean.com/networking/domains",
  ],
  [/\.vercel-dns\.com$/, "Vercel", "https://vercel.com/dashboard/domains"],
];

export function keeperOf(
  servers: string[]
): { name: string; url: string } | null {
  for (const [match, name, url] of KEEPERS) {
    if (servers.some((server) => match.test(server.toLowerCase()))) {
      return { name, url };
    }
  }
  return null;
}

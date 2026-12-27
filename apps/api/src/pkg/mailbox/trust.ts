import { resolveMx, resolveTxt } from "node:dns/promises";
import type { TMailService, TMailTrust } from "@palaloe/contracts";
import { keeperOf, zoneOf } from "$lib/dns";
import type { TMailboxKeys } from "./index";
import { SERVICES } from "./services";

/**
 * Whether others believe that mail from an address is from it. The domain says
 * who may send in its name (SPF), signs what is sent (DKIM), and says what to do
 * with the rest (DMARC). Read from its DNS, which anyone can.
 */

/** What each sender wants the domain to say, by the server that sends. */
type TSender = {
  /** For SPF, as in "include:_spf.google.com". */
  include?: string;
  /** Part of that, which some domains name by itself. */
  orInclude?: string;
  /** Under which names its signature is kept. */
  selectors: string[];
  /** Where it is switched on. */
  url?: string;
};
const AT_HOME: [match: RegExp, sender: TSender][] = [
  [
    /\.gmail\.com$/,
    {
      include: "_spf.google.com",
      orInclude: "_netblocks.google.com",
      selectors: ["google"],
      url: "https://admin.google.com/ac/apps/gmail/authenticateemail",
    },
  ],
  [
    /\.zoho\.com$/,
    {
      include: "zohomail.com",
      selectors: ["zoho", "zmail", "default"],
      url: "https://mailadmin.zoho.com/cpanel/home.do#domains",
    },
  ],
  [
    /\.hostinger\.com$/,
    {
      include: "_spf.mail.hostinger.com",
      selectors: ["hostingermail-a", "hostingermail-b", "hostingermail-c"],
      url: "https://hpanel.hostinger.com/emails",
    },
  ],
  [
    /\.titan\.email$/,
    { include: "spf.titan.email", selectors: ["titan1", "titan2"] },
  ],
  [
    /\.privateemail\.com$/,
    { include: "spf.privateemail.com", selectors: ["default"] },
  ],
  [
    /\.fastmail\.com$/,
    { include: "spf.messagingengine.com", selectors: ["fm1", "fm2", "fm3"] },
  ],
  [/\.yandex\.com$/, { include: "_spf.yandex.net", selectors: ["mail"] }],
];
/** These answer for the sender themselves, so only the signature is ours. */
const CARRIED: Record<TMailService, TSender> = {
  resend: { selectors: ["resend"], url: "https://resend.com/domains" },
  mailtrap: {
    selectors: ["rwmt1", "rwmt2"],
    url: "https://mailtrap.io/sending/domains",
  },
};
const USUAL = ["default", "mail", "dkim", "selector1", "selector2", "s1", "k1"];

/** Mail of these is their own to answer for. */
const THEIRS =
  /^(gmail|googlemail|yahoo|ymail|rocketmail|icloud|me|mac|zoho|zohomail|fastmail|yandex|ya)\.[a-z.]+$/;

const textsAt = async (name: string) =>
  (await resolveTxt(name).catch(() => [])).map((parts) => parts.join(""));

export async function trustOf(keys: TMailboxKeys): Promise<TMailTrust> {
  const domain = keys.address.slice(keys.address.lastIndexOf("@") + 1);
  if (THEIRS.test(domain)) {
    return { domain, isTheirs: true, checks: [], dns: null, forwardTo: null };
  }
  const { via } = keys;
  const host = via ? "" : (keys.smtp.split(":")[0] ?? "");
  const sender: TSender = via
    ? CARRIED[via]
    : (AT_HOME.find(([match]) => match.test(host))?.[1] ?? {
        selectors: USUAL,
      });

  const zone = await zoneOf(domain);
  /** "mail" for mail.example.com kept at example.com; "@" for that itself. */
  const nameOf = (name: string) =>
    zone && name !== zone.zone ? name.slice(0, -zone.zone.length - 1) : "@";
  const [texts, policy, ...signatures] = await Promise.all([
    textsAt(domain),
    textsAt(`_dmarc.${domain}`),
    ...sender.selectors.map((one) => textsAt(`${one}._domainkey.${domain}`)),
  ]);
  const spf = texts.find((one) => /^v=spf1\b/i.test(one));
  const isNamed =
    !sender.include ||
    [sender.include, sender.orInclude].some((one) => one && spf?.includes(one));
  const checks: TMailTrust["checks"] = [];
  const forwardTo = (via && keys.forwardTo) ?? null;
  if (via && !forwardTo) {
    const [wanted, there] = await Promise.all([
      SERVICES[via].incoming(keys).catch(() => null),
      resolveMx(domain).catch(() => []),
    ]);
    const isThere =
      wanted !== null &&
      there.some(({ exchange }) => exchange.toLowerCase() === wanted.host);
    checks.push({
      id: "mx",
      isThere,
      record:
        isThere || !wanted
          ? null
          : {
              type: "MX",
              name: nameOf(domain),
              value: `${wanted.priority} ${wanted.host}`,
            },
      url: null,
    });
  }
  if (!via) {
    checks.push({
      id: "spf",
      isThere: spf !== undefined && isNamed,
      record:
        (spf && isNamed) || !sender.include
          ? null
          : {
              type: "TXT",
              name: nameOf(domain),
              // One domain has one of these: theirs is added to, not replaced.
              value: spf
                ? spf.replace(/^v=spf1/i, `v=spf1 include:${sender.include}`)
                : `v=spf1 include:${sender.include} ~all`,
            },
      url: null,
    });
  }
  const isSigned = signatures
    .flat()
    .some((one) => /\bp=[A-Za-z0-9+/]/.test(one));
  checks.push({
    id: "dkim",
    // Where nobody told us the name, not finding it proves nothing.
    isThere: isSigned || (sender.selectors === USUAL ? null : false),
    record: null,
    url: isSigned ? null : (sender.url ?? null),
  });
  const hasPolicy = policy.some((one) => /^v=DMARC1\b/i.test(one));
  checks.push({
    id: "dmarc",
    isThere: hasPolicy,
    record: hasPolicy
      ? null
      : {
          type: "TXT",
          name: nameOf(`_dmarc.${domain}`),
          value: "v=DMARC1; p=none;",
        },
    url: null,
  });
  return {
    domain,
    isTheirs: false,
    checks,
    dns: zone && keeperOf(zone.servers),
    forwardTo,
  };
}

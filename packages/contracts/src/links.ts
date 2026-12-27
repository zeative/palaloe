import type { TDetector } from "./detectors";

/**
 * Whether a link a customer sent is a trap, by nothing but its address: nobody is
 * asked and nothing is opened, so nothing leaves the shop. It knows the tricks, not
 * the sites, so it can be wrong both ways. It warns and never decides. Who knows the
 * sites can be asked too, once the owner says so (detectors.ts).
 */

/** In a few words, before the link is opened. `{}` is the one it pretends to be. */
export const LINK_REASONS = {
  posing: "Pretends to be {}",
  near: "Almost the name of {}",
  letters: "Letters that only look like others",
  dressed: "Written to look like another address",
  program: "Downloads a program",
  number: "An address without a name",
  bait: "Looks like bait",
  hidden: "Hides where it goes",
  other: "Goes somewhere else than it says",
  // From those who keep lists. A list is a suspicion too.
  phishing: "Suspected phishing",
  malware: "Suspected malware",
  unwanted: "Suspected unwanted software",
  listed: "On a list of harmful sites",
} as const;
export type TLinkReason = keyof typeof LINK_REASONS;

export type TLinkLook = {
  /** "dangerous": a trick that has no honest use. "suspect": some do it honestly. */
  verdict: "dangerous" | "suspect";
  reason: TLinkReason;
  /** Where it really goes. */
  host: string;
  brand?: string;
  /** Whose list it is on; left out when it is by the address alone. */
  by?: TDetector;
};
export const whyOfLink = ({ reason, brand }: TLinkLook) =>
  LINK_REASONS[reason].replace("{}", brand ?? "someone");

type TBrand = {
  name: string;
  /** Its name in an address is enough. */
  names?: readonly string[];
  /** Words of their own as well, so only together with bait. */
  short?: readonly string[];
  /** Where it really is, with everything under it. */
  at: readonly string[];
};

/** Those customers of a shop here are fooled with. */
const BRANDS: readonly TBrand[] = [
  {
    name: "WhatsApp",
    names: ["whatsapp", "watsapp", "whatsap"],
    at: ["whatsapp.com", "whatsapp.net", "wa.me", "whatsappbusiness.com"],
  },
  {
    name: "Instagram",
    names: ["instagram"],
    at: ["instagram.com", "cdninstagram.com", "ig.me"],
  },
  {
    name: "Facebook",
    names: ["facebook"],
    at: [
      "facebook.com",
      "facebook.net",
      "fb.com",
      "fb.me",
      "fb.watch",
      "facebookmail.com",
      "messenger.com",
    ],
  },
  {
    name: "TikTok",
    names: ["tiktok"],
    at: ["tiktok.com", "tiktokv.com", "tiktokcdn.com", "tiktokglobalshop.com"],
  },
  {
    name: "Shopee",
    names: ["shopee", "shopeepay"],
    at: [
      "shopee.co.id",
      "shopee.com",
      "shopee.com.my",
      "shopee.sg",
      "shopee.co.th",
      "shopee.vn",
      "shopee.ph",
      "shopee.tw",
      "shopee.com.br",
      "shopee.io",
      "shopeemobile.com",
      "shopeepay.co.id",
      "shope.ee",
      "shp.ee",
    ],
  },
  {
    name: "Tokopedia",
    names: ["tokopedia"],
    at: ["tokopedia.com", "tokopedia.net", "tokopedia.link", "tokopedia.app"],
  },
  {
    name: "Lazada",
    names: ["lazada"],
    at: [
      "lazada.co.id",
      "lazada.com",
      "lazada.com.my",
      "lazada.sg",
      "lazada.co.th",
      "lazada.vn",
      "lazada.com.ph",
    ],
  },
  { name: "Blibli", names: ["blibli"], at: ["blibli.com"] },
  {
    name: "BCA",
    names: ["klikbca", "mybca", "bcamobile"],
    short: ["bca"],
    at: ["bca.co.id", "klikbca.com"],
  },
  {
    name: "BRI",
    names: ["brimo", "bankbri"],
    short: ["bri"],
    at: ["bri.co.id"],
  },
  {
    name: "Bank Mandiri",
    names: ["bankmandiri"],
    short: ["mandiri", "livin"],
    at: ["bankmandiri.co.id", "livin.id"],
  },
  {
    name: "BNI",
    names: ["bankbni"],
    short: ["bni", "wondr"],
    at: ["bni.co.id"],
  },
  { name: "BSI", names: ["bankbsi"], short: ["bsi"], at: ["bankbsi.co.id"] },
  {
    name: "GoPay",
    names: ["gopay", "gojek"],
    at: ["gopay.co.id", "gojek.com", "gojek.link", "gopay.id"],
  },
  { name: "DANA", short: ["dana"], at: ["dana.id", "link.dana.id"] },
  { name: "OVO", short: ["ovo"], at: ["ovo.id"] },
  {
    name: "J&T",
    names: ["jntexpress"],
    short: ["jnt", "jt"],
    at: ["jet.co.id", "jntexpress.id", "jtexpress.id", "jtexpress.co.id"],
  },
  { name: "JNE", short: ["jne"], at: ["jne.co.id"] },
  { name: "SiCepat", names: ["sicepat"], at: ["sicepat.com"] },
  { name: "PLN", short: ["pln"], at: ["pln.co.id"] },
  {
    name: "BPJS",
    names: ["bpjs"],
    at: ["bpjs-kesehatan.go.id", "bpjsketenagakerjaan.go.id"],
  },
  { name: "Telkomsel", names: ["telkomsel"], at: ["telkomsel.com"] },
  { name: "PayPal", names: ["paypal"], at: ["paypal.com", "paypal.me"] },
  { name: "Netflix", names: ["netflix"], at: ["netflix.com"] },
];

/** What the bait is called: a prize, a parcel, a fine, a sign-in. */
const BAIT =
  /(log-?in|sign-?in|verif|konfirmasi|hadiah|undian|pemenang|klaim|claim|bonus|giveaway|gratis|bansos|bantuan|subsidi|tilang|undangan|blokir|aktivasi|activat|tarif|layanan|cek-?resi|\bpoin\b|reward|secure|suspend|recover|pinjaman|kuota|lelang|\bpromo)/;

/** Cheap by the thousand, and little else is there. */
const CHEAP = new Set(
  "top xyz click icu cfd sbs buzz rest cyou quest monster bond lat gq cf tk ml ga zip mov".split(
    " "
  )
);
/** A page there takes a minute and no name. */
const FREE = [
  "pages.dev",
  "workers.dev",
  "web.app",
  "firebaseapp.com",
  "vercel.app",
  "netlify.app",
  "blogspot.com",
  "weebly.com",
  "wixsite.com",
  "github.io",
  "glitch.me",
  "duckdns.org",
  "ngrok-free.app",
  "ngrok.io",
  "trycloudflare.com",
  "000webhostapp.com",
  "webflow.io",
];
const SHORTENERS = new Set([
  "bit.ly",
  "s.id",
  "tinyurl.com",
  "t.ly",
  "cutt.ly",
  "rb.gy",
  "is.gd",
  "v.gd",
  "ow.ly",
  "shorturl.at",
  "rebrand.ly",
  "tiny.cc",
  "did.li",
  "bitly.com",
  "t2m.io",
  "short.gy",
  "t.co",
  "lnkd.in",
  "clck.ru",
  "goo.su",
  "adf.ly",
  "ouo.io",
  "soo.gd",
  "tiny.one",
  "u.to",
  "surl.li",
  "shorturl.asia",
  "bl.ink",
]);
/** Says nothing about where it goes, and will tell whoever asks. */
export const isShortLink = (link: string) =>
  URL.canParse(link) &&
  SHORTENERS.has(new URL(link).hostname.toLowerCase().replace(/^www\./, ""));

const PROGRAM =
  /\.(apk|apks|apkm|xapk|exe|msi|msix|appx|appinstaller|scr|bat|cmd|pif|jar|vbs|vbe|jse|wsf|ps1|dmg|pkg|hta|lnk|iso|img|vhdx?)$/i;

/**
 * Links that others wrap in one of their own, to count or to check who goes there:
 * the wrapping says nothing, so it comes off. Host, and where the real one is.
 */
const WRAPPERS: [at: string, param: string[]][] = [
  ["l.facebook.com", ["u"]],
  ["lm.facebook.com", ["u"]],
  ["l.instagram.com", ["u"]],
  ["l.wl.co", ["u"]],
  ["google.com", ["q", "url"]],
  ["google.co.id", ["q", "url"]],
  ["googleadservices.com", ["adurl"]],
  ["youtube.com", ["q"]],
  ["safelinks.protection.outlook.com", ["url"]],
  ["vk.com", ["to"]],
  ["href.li", ["url"]],
];
const MOST_WRAPPED = 3;

/** What is inside, or the link itself. */
export function unwrapped(link: string, deep = 0): string {
  if (deep >= MOST_WRAPPED || !URL.canParse(link)) return link;
  const url = new URL(link);
  const inside = () => {
    // https://urldefense.com/v3/__https://evil.example/__;!!x
    const defended = /^\/v3\/__(https?:\/\/?.+?)__;/.exec(
      url.pathname + url.search
    )?.[1];
    if (url.hostname === "urldefense.com" && defended) {
      return defended.replace(/^(https?:)\/+/, "$1//");
    }
    const amp = /^\/amp\/s\/(.+)$/.exec(url.pathname)?.[1];
    if (amp && isAt(url.hostname, ["google.com"])) return `https://${amp}`;
    const [, params = []] =
      WRAPPERS.find(([at]) => isAt(url.hostname, [at])) ?? [];
    return params.map((name) => url.searchParams.get(name)).find(Boolean);
  };
  const next = inside();
  return next && /^https?:\/\//i.test(next) ? unwrapped(next, deep + 1) : link;
}

/** "sh0pee", "paypa1", "instagrarn": read quickly, it is the name. */
function asRead(word: string): string[] {
  const plain = word
    .replace(/rn/g, "m")
    .replace(/vv/g, "w")
    .replace(/0/g, "o")
    .replace(/3/g, "e")
    .replace(/4/g, "a")
    .replace(/5/g, "s")
    .replace(/7/g, "t");
  const all = [plain.replace(/1/g, "l"), plain.replace(/1/g, "i")];
  return all.filter((one) => one !== word);
}

/** One letter more, less, other, or two of them swapped. */
function isNear(word: string, name: string): boolean {
  if (word === name || Math.abs(word.length - name.length) > 1) return false;
  let at = 0;
  while (at < word.length && word[at] === name[at]) at++;
  const rest = (text: string, from: number) => text.slice(from);
  return (
    rest(word, at + 1) === rest(name, at + 1) ||
    rest(word, at + 1) === rest(name, at) ||
    rest(word, at) === rest(name, at + 1) ||
    (word[at] === name[at + 1] &&
      word[at + 1] === name[at] &&
      rest(word, at + 2) === rest(name, at + 2))
  );
}
/** Shorter names have honest neighbours. */
const LONG_ENOUGH = 7;

const isAt = (host: string, domains: readonly string[]) =>
  domains.some((domain) => host === domain || host.endsWith(`.${domain}`));

/** Really theirs: a bank, a marketplace or an app that others pretend to be. */
export const isTheirOwn = (host: string) =>
  BRANDS.some(({ at }) => isAt(host.toLowerCase(), at));

/** Cyrillic and Greek that pass for Latin in most typefaces. */
const TWINS =
  /[\u0370-\u03ff\u0400-\u052f\u0580-\u058f\u1c80-\u1c8f\uff21-\uff5a]/;

/** The host as it was typed, before the browser's own spelling of it. */
const typedHost = (link: string) =>
  /^[a-z]+:\/\/(?:[^/?#@]*@)?([^/?#:]+)/i.exec(link)?.[1] ?? "";

/**
 * Null: nothing about it is odd. `shown`: what a laid out email writes over it.
 */
export function lookAtLink(wrapped: string, shown = ""): TLinkLook | null {
  const link = unwrapped(wrapped);
  if (!URL.canParse(link)) return null;
  const url = new URL(link);
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  const found = (
    verdict: TLinkLook["verdict"],
    reason: TLinkReason,
    brand?: string
  ): TLinkLook => ({ verdict, reason, host, ...(brand ? { brand } : {}) });

  // https://bca.co.id@evil.example: all before the @ is only for show.
  if (url.username) return found("dangerous", "dressed");
  if (TWINS.test(typedHost(link)) || /(^|\.)xn--/.test(typedHost(link))) {
    return found("dangerous", "letters");
  }
  if (PROGRAM.test(url.pathname)) return found("dangerous", "program");
  if (/^[\d.]+$/.test(host) || host.startsWith("[")) {
    return found("suspect", "number");
  }

  const isOfficial = isTheirOwn(host);
  if (!isOfficial) {
    const words = host.split(/[.-]/);
    const whole = `${host}${url.pathname}`.toLowerCase();
    const hasBait = BAIT.test(whole);
    for (const { name, names = [], short = [] } of BRANDS) {
      if (
        names.some(
          (one) => words.includes(one) || (hasBait && host.includes(one))
        ) ||
        (hasBait && short.some((one) => words.includes(one)))
      ) {
        return found("dangerous", "posing", name);
      }
      if (
        words.some((word) => asRead(word).some((one) => names.includes(one)))
      ) {
        return found("dangerous", "letters");
      }
    }
    for (const { name, names = [] } of BRANDS) {
      const long = names.filter(({ length }) => length >= LONG_ENOUGH);
      if (words.some((word) => long.some((one) => isNear(word, one)))) {
        return found(hasBait ? "dangerous" : "suspect", "near", name);
      }
    }
    // A page seen through a translator: somebody else's, at Google's address.
    if (isAt(host, ["translate.goog"])) return found("suspect", "hidden");
    if (hasBait && (CHEAP.has(words.at(-1) ?? "") || isAt(host, FREE))) {
      return found("suspect", "bait");
    }
    if (SHORTENERS.has(host)) return found("suspect", "hidden");
  }

  // "www.bca.co.id" on a page, and another address under it.
  const said =
    /^\s*(?:https?:\/\/)?(?:www\.)?([a-z0-9-]+(?:\.[a-z0-9-]+)+)/i.exec(
      shown
    )?.[1];
  if (said && !/@/.test(shown)) {
    const ends = (name: string) =>
      name.toLowerCase().split(".").slice(-2).join(".");
    if (ends(said) !== ends(host)) {
      const brand = BRANDS.find(({ at }) => isAt(said.toLowerCase(), at));
      return brand
        ? found("dangerous", "posing", brand.name)
        : found("suspect", "other");
    }
  }
  return null;
}

import {
  isShortLink,
  type LINK_DETECTORS,
  type TLinkReason,
} from "@palaloe/contracts";

/**
 * Those who keep lists of harmful sites, and the shorteners, each asked in its own
 * way. Only these fixed addresses are ever called: the link itself is never opened,
 * whatever it says.
 */

type TSource = Exclude<(typeof LINK_DETECTORS)[number], "short">;

/** Null: not on its list. That is all it says, and never that it is safe. */
export type TAnswer = TLinkReason | null;

export class SourceError extends Error {
  constructor(
    message: string,
    /** Asking again before then is of no use. */
    readonly waitMs = 60_000
  ) {
    super(message);
    this.name = "SourceError";
  }
}

const MOST_MS = 4_000;
/** Who runs this is nobody's business. */
const AGENT = "link-check/1.0";

async function get(url: string, init: RequestInit = {}): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      headers: { "User-Agent": AGENT, ...init.headers },
      signal: AbortSignal.timeout(MOST_MS),
      redirect: init.redirect ?? "error",
    });
  } catch {
    throw new SourceError("It did not answer", 20_000);
  }
  return response;
}

async function json(
  url: string,
  init?: RequestInit
): Promise<Record<string, unknown>> {
  const response = await get(url, init);
  if (response.status === 429) {
    const after = Number(response.headers.get("retry-after"));
    throw new SourceError(
      "It has had enough questions for now",
      (Number.isFinite(after) && after > 0 ? Math.min(after, 3600) : 60) * 1000
    );
  }
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const error = (body as { error?: { message?: unknown } } | null)?.error;
    throw new SourceError(
      typeof error?.message === "string"
        ? error.message.slice(0, 200)
        : `It answered HTTP ${response.status}`
    );
  }
  if (typeof body !== "object" || body === null) {
    throw new SourceError("It answered with something else");
  }
  return body as Record<string, unknown>;
}

const isName = (host: string) =>
  host.includes(".") && !/^[\d.]+$/.test(host) && !host.startsWith("[");

/** What a name leads to. "0.0.0.0" is how Cloudflare keeps people out. */
async function addressesOf(at: string, host: string): Promise<string[]> {
  const { Answer: answers } = await json(
    `https://${at}/dns-query?${new URLSearchParams({ name: host, type: "A" })}`,
    { headers: { accept: "application/dns-json" } }
  );
  return (Array.isArray(answers) ? answers : []).flatMap((one) =>
    one?.type === 1 && typeof one.data === "string" ? [one.data] : []
  );
}
const NOWHERE = "0.0.0.0";

const THREATS: Record<string, TLinkReason> = {
  SOCIAL_ENGINEERING: "phishing",
  MALWARE: "malware",
  UNWANTED_SOFTWARE: "unwanted",
};

const SOURCES: Record<
  TSource,
  {
    ask: (link: URL, key: string) => Promise<TAnswer>;
    /** One it answers whenever it works. */
    known: string;
  }
> = {
  /** https://developers.cloudflare.com/1.1.1.1/setup/#1111-for-families */
  cloudflare: {
    known: "https://malware.testcategory.com/",
    async ask({ hostname }) {
      if (!isName(hostname)) return null;
      const kept = await addressesOf("security.cloudflare-dns.com", hostname);
      if (!kept.includes(NOWHERE)) return null;
      // Some names really lead nowhere.
      const open = await addressesOf("cloudflare-dns.com", hostname);
      return open.includes(NOWHERE) ? null : "listed";
    },
  },
  phishdestroy: {
    known: "https://example.com/",
    async ask({ hostname }) {
      if (!isName(hostname)) return null;
      const { threat } = await json(
        `https://api.destroy.tools/v1/check?${new URLSearchParams({ domain: hostname })}`
      );
      if (typeof threat !== "boolean") {
        throw new SourceError("It answered with something else");
      }
      return threat ? "phishing" : null;
    },
  },
  /** https://phishtank.org/api_info.php */
  phishtank: {
    known: "https://example.com/",
    async ask({ href }) {
      const { results } = await json(
        "https://checkurl.phishtank.com/checkurl/",
        {
          method: "POST",
          headers: { "User-Agent": "phishtank/palaloe" },
          body: new URLSearchParams({ url: href, format: "json" }),
        }
      );
      const found = (results ?? {}) as Record<string, unknown>;
      // Anyone can report one; it counts once others agreed and it is still there.
      return found.verified === true && found.valid === true
        ? "phishing"
        : null;
    },
  },
  /** https://docs.cloud.google.com/web-risk/docs/lookup-api */
  webrisk: {
    known: "http://testsafebrowsing.appspot.com/s/phishing.html",
    async ask({ href }, key) {
      const query = new URLSearchParams({ uri: href, key });
      for (const threat of Object.keys(THREATS)) {
        query.append("threatTypes", threat);
      }
      const { threat } = await json(
        `https://webrisk.googleapis.com/v1/uris:search?${query}`
      );
      const types = (threat as { threatTypes?: unknown } | undefined)
        ?.threatTypes;
      const [first] = Array.isArray(types) ? types : [];
      return first === undefined
        ? null
        : (THREATS[String(first)] ?? "phishing");
    },
  },
};

export const ask = (source: TSource, link: string, key = "") =>
  SOURCES[source].ask(new URL(link), key);

/** Whether it can be asked, with something that is known. Throws why not. */
export const trySource = (source: TSource, key = "") =>
  ask(source, SOURCES[source].known, key);

const MOST_HOPS = 3;

/**
 * Where a short link leads, asked of the shortener and of nobody after it. The link
 * itself when it will not say.
 */
export async function follow(link: string): Promise<string> {
  let now = link;
  for (let hop = 0; hop < MOST_HOPS && isShortLink(now); hop++) {
    const response = await get(now, { method: "HEAD", redirect: "manual" });
    const next = response.headers.get("location");
    if (!next || !URL.canParse(next, now)) break;
    const to = new URL(next, now);
    if (to.protocol !== "https:" && to.protocol !== "http:") break;
    now = to.href;
  }
  return now;
}

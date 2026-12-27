import {
  DETECTOR_INFO,
  DETECTORS,
  isDetector,
  isShortLink,
  isTheirOwn,
  LINK_DETECTORS,
  lookAtLink,
  type TChangeDetectorRequest,
  type TDetector,
  type TDetectorState,
  type TLinkFound,
  type TLinksFound,
  unwrapped,
} from "@palaloe/contracts";
import { fail, ok, type Result } from "$lib/result";
import * as Activity from "$modules/activity/service";
import { ask, follow, SourceError, trySource } from "$pkg/links";
import { log } from "$pkg/logger";
import { prisma } from "$pkg/prisma";
import { canKeepSecrets, decrypt, encrypt } from "$pkg/secrets";

/**
 * Who else is asked about what customers send, once the owner turned them on. A link
 * that is a trap by its address alone is told to nobody, and neither is one of a
 * shop or a bank that is really theirs.
 */

const CACHE_MS = 15_000;
type TKnown = { isOn: boolean; key: string | null };
let cache: { at: number; known: Map<TDetector, TKnown> } | null = null;

async function known(): Promise<Map<TDetector, TKnown>> {
  // Another instance may have changed them: look again before long.
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.known;
  const rows = await prisma.detector.findMany();
  const all = new Map<TDetector, TKnown>();
  for (const { id, isOn, encryptedKey } of rows) {
    if (!isDetector(id)) continue;
    let key: string | null = null;
    try {
      key = encryptedKey ? decrypt(encryptedKey) : null;
    } catch {
      problems.set(id, "The stored key can no longer be read. Paste it again.");
    }
    all.set(id, { isOn, key });
  }
  cache = { at: Date.now(), known: all };
  return all;
}

/** Why one could not be asked the last time, and until when it is left alone. */
const problems = new Map<TDetector, string>();
const resting = new Map<TDetector, number>();

export async function list(): Promise<Result<TDetectorState[]>> {
  const all = await known();
  return ok(
    DETECTORS.map((id) => ({
      id,
      isOn: all.get(id)?.isOn ?? false,
      hasKey: !!all.get(id)?.key,
      problem: all.get(id)?.isOn ? (problems.get(id) ?? null) : null,
    }))
  );
}

export async function change(
  id: string,
  { isOn, key }: TChangeDetectorRequest
): Promise<Result<TDetectorState[]>> {
  if (!isDetector(id)) return fail("No such detector", 404);
  const { name, keyUrl } = DETECTOR_INFO[id];
  const before = (await known()).get(id);
  const own = key ?? before?.key ?? null;
  if (isOn) {
    if (keyUrl && !own) {
      return fail(`Paste your ${name} key`, 400, [
        { field: "key", message: `Paste your ${name} key` },
      ]);
    }
    if (key && !canKeepSecrets()) {
      return fail(
        "This server cannot keep a key safely yet. Set SECRETS_KEY on it.",
        422
      );
    }
    try {
      if (id !== "short") await trySource(id, own ?? "");
    } catch (error) {
      const reason = error instanceof Error ? error.message : "It failed";
      return fail(`${name}: ${reason}`, 422);
    }
  }
  const data = { isOn, ...(key ? { encryptedKey: encrypt(key) } : {}) };
  await prisma.detector.upsert({
    where: { id },
    create: { id, ...data },
    update: data,
  });
  cache = null;
  found.clear();
  problems.delete(id);
  resting.delete(id);
  if (isOn !== (before?.isOn ?? false)) {
    await Activity.note(isOn ? "detector_on" : "detector_off", { about: name });
  }
  return list();
}

export const asksAboutLinks = async () => {
  const all = await known();
  return LINK_DETECTORS.some((id) => all.get(id)?.isOn);
};

// --- Links ------------------------------------------------------------------------

const KEEP_MS = 30 * 60_000;
/** Someone could not be asked: soon again. */
const KEEP_PARTLY_MS = 60_000;
const MOST_KEPT = 5_000;
const found = new Map<string, { until: number; what: Promise<TLinkFound> }>();

/** What others know of these, by the link as it was written. */
export async function lookAt(links: string[]): Promise<Result<TLinksFound>> {
  const each = await Promise.all(
    [...new Set(links)].map(async (link) => [link, await look(link)] as const)
  );
  return ok(Object.fromEntries(each));
}

function look(link: string): Promise<TLinkFound> {
  const now = Date.now();
  const kept = found.get(link);
  if (kept && kept.until > now) return kept.what;
  const entry = {
    until: now + KEEP_MS,
    what: askAll(link, () => {
      entry.until = Date.now() + KEEP_PARTLY_MS;
    }),
  };
  // The oldest go first: a Map keeps the order things came in.
  found.delete(link);
  found.set(link, entry);
  for (const [old] of found) {
    if (found.size <= MOST_KEPT) break;
    found.delete(old);
  }
  return entry.what;
}

async function askAll(link: string, onPart: () => void): Promise<TLinkFound> {
  const own = lookAtLink(link);
  if (own?.verdict === "dangerous" || !/^https?:\/\//i.test(link)) {
    return { look: own };
  }
  const all = await known();
  const isOn = (id: TDetector) => {
    if (!all.get(id)?.isOn) return false;
    if ((resting.get(id) ?? 0) < Date.now()) return true;
    onPart();
    return false;
  };

  /** Null when it could not say. */
  async function asking<T>(id: TDetector, run: () => Promise<T>) {
    try {
      const answer = await run();
      problems.delete(id);
      return { answer };
    } catch (error) {
      const reason = error instanceof Error ? error.message : "It failed";
      onPart();
      problems.set(id, reason);
      resting.set(
        id,
        Date.now() + (error instanceof SourceError ? error.waitMs : 60_000)
      );
      log.warn("A link could not be asked about", { detector: id, reason });
      return null;
    }
  }

  let target = unwrapped(link);
  let seen = own;
  let goesTo: string | undefined;
  if (isShortLink(target) && isOn("short")) {
    const short = target;
    const led = await asking("short", () => follow(short));
    if (led && led.answer !== target) {
      target = led.answer;
      seen = lookAtLink(target);
      goesTo = new URL(unwrapped(target)).hostname.replace(/^www\./, "");
      if (seen?.verdict === "dangerous") return { look: seen };
    }
  }

  const to = new URL(target);
  // What is after it stays in a browser.
  to.hash = "";
  const host = to.hostname.toLowerCase().replace(/^www\./, "");
  if (isTheirOwn(host) || !host.includes(".")) {
    return { look: seen, ...(goesTo ? { goesTo } : {}) };
  }
  const answers = await Promise.all(
    LINK_DETECTORS.map(async (id) => {
      if (id === "short" || !isOn(id)) return null;
      const key = all.get(id)?.key ?? "";
      const said = await asking(id, () => ask(id, to.href, key));
      return said?.answer ? { id, reason: said.answer } : null;
    })
  );
  const [bad] = answers.filter((one) => one !== null);
  if (bad) {
    const { id: by, reason } = bad;
    return { look: { verdict: "dangerous", reason, host, by } };
  }
  return { look: seen, ...(goesTo ? { goesTo } : {}) };
}

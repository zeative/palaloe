import { CRM_AI_LIMITS, type TCrmPage } from "@palaloe/contracts";
import { OutsideError } from "$lib/outside";
import { fail, ok, type Result } from "$lib/result";
import { log } from "$pkg/logger";
import * as WebPage from "$pkg/web-page";
import * as KnowledgeIndexer from "./knowledge.indexer";
import * as KnowledgeRepository from "./knowledge.repository";

/**
 * Entries that are a page on the web: a shop's own documentation, its price list. Each
 * is read again every hour, so the AI never tells what was changed there since. When a
 * page is down, what it said last still stands.
 */

const EVERY_MS = 60 * 60_000;
const TICK_MS = 5 * 60_000;
const AT_ONCE = 20;

/** What is there now, before it is added. */
export async function look(url: string): Promise<Result<TCrmPage>> {
  try {
    const page = await WebPage.read(url);
    return page.text.length > CRM_AI_LIMITS.knowledgePage
      ? fail("This page is too long. Add its parts one by one.", 422)
      : ok({
          ...page,
          title: page.title.slice(0, CRM_AI_LIMITS.knowledgeTitle),
        });
  } catch (error) {
    if (!(error instanceof OutsideError)) throw error;
    return fail(error.message, 422);
  }
}

/** "Back soon" where a long page was is not what it says from now on. */
const isGone = (now: string, before: string) =>
  before.length > 2_000 && now.length < before.length / 20;

/** Reads it again. Only what differs is given to the search. */
export async function refresh(
  id: string,
  { isAsked = false } = {}
): Promise<Result<null>> {
  const entry = await KnowledgeRepository.findById(id);
  if (!entry?.url) return ok(null);
  const { url, content, updatedAt } = entry;
  const found = await look(url);
  const problem = !found.ok
    ? found.message
    : !isAsked && isGone(found.data.text, content)
      ? "There is almost nothing on this page any more"
      : null;
  const text = found.ok && problem === null ? found.data.text : content;
  const isSame = text === content;
  const count = await KnowledgeRepository.updatePage(id, url, {
    readAt: new Date(),
    readProblem: problem,
    ...(isSame
      ? // It was looked at, and not changed.
        { updatedAt }
      : {
          content: text,
          charLength: text.length,
          ...(entry.isActive ? { vectorStatus: "PENDING" as const } : {}),
        }),
  });
  if (!isSame && count > 0) KnowledgeIndexer.enqueue(id);
  if (problem)
    log.warn("A page was not read", { documentId: id, reason: problem });
  return problem ? fail(problem, 422) : ok(null);
}

let timer: ReturnType<typeof setInterval> | null = null;
let working: Promise<void> | null = null;

async function tick() {
  const before = new Date(Date.now() - EVERY_MS);
  // One after another: they are often all on the same server.
  for (const id of await KnowledgeRepository.stalePages(before, AT_ONCE)) {
    if (!timer) return;
    await refresh(id);
  }
}

export function schedulePages() {
  const run = () => {
    working ??= tick()
      .catch((error) => log.warn("Pages were not read again", { error }))
      .finally(() => {
        working = null;
      });
  };
  timer = setInterval(run, TICK_MS);
  timer.unref();
  run();
}

export async function stopPages() {
  if (timer) clearInterval(timer);
  timer = null;
  await working;
}

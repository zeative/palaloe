import { createHash } from "node:crypto";
import * as Ai from "$pkg/ai";
import { log } from "$pkg/logger";
import * as Providers from "./ai-providers.service";
import {
  CHUNKS_VERSION,
  documentChunks,
  filesLine,
  type TDocumentText,
} from "./knowledge.chunks";
import * as KnowledgeRepository from "./knowledge.repository";
import {
  normalize,
  passagesOf,
  searchPassages,
  type TPassages,
  type TRanked,
} from "./knowledge.search";
import { isSample } from "./sample-id";

/**
 * The knowledge base, read and searched without a vector database.
 *
 * A document is cut into passages (`knowledge.chunks`), each embedded by the
 * chosen model and stored as a `Float[]` beside it. With nothing that embeds,
 * they are stored without. Search (`knowledge.search`) keeps every passage of
 * the active documents in memory and finds them by meaning and by words. The
 * index is rebuilt after any change, and at most every INDEX_TTL_MS so a second
 * API instance catches up too.
 *
 * Indexing runs here, in the API process, one document at a time: a save
 * queues the document, and a tick picks up anything left PENDING (after a
 * restart, or an edit made on another instance).
 */

const TICK_MS = 60_000;
const TICK_BATCH = 20;
const INDEX_TTL_MS = 10 * 60_000;
const ERROR_CHARS = 500;
/** What `embeddingModel` says on chunks that are searched by their words. */
const BY_WORDS = "words";

/** How a passage was made and embedded: another key, another reading. */
export const readingKey = (embedder: Ai.TEmbedder | null) =>
  `${embedder ? Ai.embedderKey(embedder) : BY_WORDS}@${CHUNKS_VERSION}`;

/** Identifies what was embedded: same hash, same vectors. */
export function contentHash(doc: TDocumentText, reading: string): string {
  const read = [reading, doc.type, doc.title, doc.question, doc.content];
  const files = filesLine(doc);
  return createHash("sha256")
    .update(JSON.stringify(files ? [...read, files] : read))
    .digest("hex");
}

// --- Searching --------------------------------------------------------------

export type TKnowledgeHit = {
  documentId: string;
  type: "DOCUMENT" | "FAQ";
  title: string;
  content: string;
  score: number;
};

type TIndex = { reading: string; passages: TPassages; loadedAt: number };

let index: TIndex | null = null;
let loading: Promise<TIndex> | null = null;
let generation = 0;

/** Drops the in-memory index; the next search reloads it. */
export function invalidateIndex() {
  generation++;
  index = null;
}

async function loadIndex(reading: string): Promise<TIndex> {
  if (index?.reading === reading && Date.now() - index.loadedAt < INDEX_TTL_MS)
    return index;
  if (loading) {
    const other = await loading;
    if (other.reading === reading) return other;
  }
  const started = generation;
  loading = (async () => {
    const rows = await KnowledgeRepository.searchableChunks();
    const loaded: TIndex = {
      reading,
      passages: passagesOf(
        rows.map((row) => ({
          chunkId: row.id,
          documentId: row.documentId,
          type: row.document.type,
          title: row.document.question ?? row.document.title,
          content: row.content,
          vector:
            row.embeddingModel === reading && row.embedding.length > 0
              ? normalize(row.embedding)
              : null,
        }))
      ),
      loadedAt: Date.now(),
    };
    // A change made while loading leaves the result unsaved, not stale.
    if (started === generation) index = loaded;
    return loaded;
  })().finally(() => {
    loading = null;
  });
  return loading;
}

/** The question as numbers; null leaves it to the words, today at least. */
async function toVector(embedder: Ai.TEmbedder | null, question: string) {
  if (!embedder) return null;
  try {
    const [vector, floor] = await Promise.all([
      Ai.embedQuestion(embedder, question),
      Ai.embeddingFloor(embedder),
    ]);
    return { vector: normalize(vector), floor };
  } catch (error) {
    log.warn("The knowledge base was searched by words alone", {
      reason: Ai.describeError(error),
    });
    return null;
  }
}

const rounded = (score: number) => Math.round(score * 1000) / 1000;

/**
 * What was found, and the best passage of each entry the chat is about already:
 * "and when does it start?" says nothing of what "it" is.
 */
function alsoAbout(
  about: string[] = [],
  found: TRanked[],
  ranked: TRanked[],
  { entries }: TPassages,
  isOpen: (entry: { documentId: string }) => boolean
): TRanked[] {
  const known = new Set(found.map(({ documentId }) => documentId));
  const rest = about
    .filter((id) => !known.has(id) && isOpen({ documentId: id }))
    .flatMap((id) => {
      const best = ranked.find(({ documentId }) => documentId === id);
      const first = entries.find(({ documentId }) => documentId === id);
      return best ?? (first ? { ...first, score: 0 } : []);
    });
  return [...found, ...rest];
}

/**
 * The knowledge-base passages closest to `query`. `topScore` is the best
 * score found even when it falls under `minScore`: the reply guard reads it.
 */
export async function search(
  query: string,
  options: {
    topK: number;
    minScore: number;
    /** Only for a chat of the sample shop: its answers are made up. */
    withSample: boolean;
    /** Entries the chat is about already: they come along, found or not. */
    about?: string[];
  }
): Promise<{ hits: TKnowledgeHit[]; topScore: number | null }> {
  const question = query.trim().slice(0, 4000);
  if (!question) return { hits: [], topScore: null };
  const embedder = await Providers.embedder();
  const { passages } = await loadIndex(readingKey(embedder));
  const isOpen = ({ documentId }: { documentId: string }) =>
    options.withSample || !isSample(documentId);
  if (!passages.entries.some(isOpen)) return { hits: [], topScore: null };
  const asked = await toVector(embedder, question);
  const ranked = searchPassages(passages, question, asked?.vector ?? null, {
    floor: asked?.floor ?? 0,
    isOpen,
  });
  const found = ranked
    .filter(({ score }) => score >= options.minScore)
    .slice(0, options.topK);
  const hits = alsoAbout(options.about, found, ranked, passages, isOpen);
  return {
    hits: hits.map(({ documentId, type, title, content, score }) => ({
      documentId,
      type,
      title,
      content,
      score: rounded(score),
    })),
    topScore:
      ranked.length > 0
        ? rounded(Math.max(...ranked.map(({ score }) => score)))
        : null,
  };
}

/**
 * Everything the shop wrote down, to be known by heart: on the phone a search is a
 * second of silence. Null when that is too much for it.
 */
export async function everything(
  most: number,
  withSample: boolean
): Promise<string | null> {
  const all = await KnowledgeRepository.allActive(most);
  return (
    all
      ?.filter(({ id }) => withSample || !isSample(id))
      .map(({ type, title, question, content }) =>
        type === "FAQ"
          ? `Q: ${question ?? title}\nA: ${content}`
          : `# ${title}\n${content}`
      )
      .join("\n\n") ?? null
  );
}

// --- Indexing -------------------------------------------------------------

/**
 * What each passage means. Of a page where one price changed, only that passage is
 * asked for again; `before` is the document whose passages may be kept.
 */
async function vectorsFor(
  embedder: Ai.TEmbedder,
  chunks: string[],
  before: string | null,
  reading: string
): Promise<Map<string, number[]>> {
  const kept = before
    ? await KnowledgeRepository.chunksOf(before, reading)
    : [];
  const known = new Map(
    kept
      .filter(({ embedding }) => embedding.length > 0)
      .map(({ content, embedding }) => [content, embedding])
  );
  const fresh = [...new Set(chunks)].filter((chunk) => !known.has(chunk));
  if (fresh.length === 0) return known;
  const vectors = await Ai.embed(embedder, fresh);
  for (const [i, chunk] of fresh.entries()) known.set(chunk, vectors[i] ?? []);
  return known;
}

/** Embeds one document, or clears it when it is switched off. */
export async function indexDocument(id: string): Promise<void> {
  const doc = await KnowledgeRepository.findById(id);
  if (!doc) return;
  try {
    if (!doc.isActive) {
      await KnowledgeRepository.clearChunks(id);
      return;
    }
    const embedder = await Providers.embedder();
    const reading = readingKey(embedder);
    const hash = contentHash(doc, reading);
    if (doc.indexedHash === hash && doc.chunkCount > 0) {
      // The edit changed nothing that is embedded.
      await KnowledgeRepository.setStatus(id, "INDEXED");
      return;
    }
    const chunks = documentChunks(doc);
    if (chunks.length === 0) {
      await KnowledgeRepository.setStatus(id, "FAILED", "The entry is empty");
      return;
    }
    const vectors = embedder
      ? await vectorsFor(embedder, chunks, doc.indexedHash ? id : null, reading)
      : new Map<string, number[]>();
    await KnowledgeRepository.replaceChunks(id, {
      chunks: chunks.map((content) => ({
        content,
        embedding: vectors.get(content) ?? [],
      })),
      embeddingModel: reading,
      indexedHash: hash,
    });
  } catch (error) {
    const reason = Ai.describeError(error).slice(0, ERROR_CHARS);
    log.warn("Knowledge indexing failed", { documentId: id, reason });
    await KnowledgeRepository.setStatus(id, "FAILED", reason).catch(
      () => undefined
    );
  } finally {
    invalidateIndex();
  }
}

const queue = new Set<string>();
let working: Promise<void> | null = null;
let stopping = false;
let timer: ReturnType<typeof setInterval> | null = null;

async function drain() {
  while (queue.size > 0 && !stopping) {
    const id = queue.values().next().value as string;
    queue.delete(id);
    await indexDocument(id);
  }
}

function kick() {
  if (working || stopping || queue.size === 0) return;
  working = drain()
    .catch((error) => log.error("Knowledge indexer stopped", { error }))
    .finally(() => {
      working = null;
      kick();
    });
}

/** Indexes the document soon, after anything already queued. */
export function enqueue(id: string) {
  queue.add(id);
  kick();
}

async function tick() {
  if (stopping) return;
  try {
    for (const id of await KnowledgeRepository.pendingIds(TICK_BATCH)) {
      queue.add(id);
    }
    kick();
  } catch (error) {
    log.warn("Knowledge indexer tick failed", { error });
  }
}

/** Every active document again: another provider embeds from now on. */
async function startOver() {
  invalidateIndex();
  await KnowledgeRepository.requeueAll();
  await tick();
}

/** Starts the indexer. What failed before is tried once more. */
export function scheduleKnowledgeIndexer() {
  Providers.whenEmbedderChanges(() => {
    startOver().catch((error) =>
      log.error("The knowledge base was not indexed again", { error })
    );
  });
  void (async () => {
    await KnowledgeRepository.retryFailed().catch(() => undefined);
    await Providers.refreshModels().catch(() => undefined);
    // Read by an older version, or with a model that has changed since.
    await Providers.embedder()
      .then((one) => KnowledgeRepository.requeueStale(readingKey(one)))
      .catch(() => undefined);
    await tick();
  })();
  timer = setInterval(() => void tick(), TICK_MS);
  timer.unref();
}

/** Lets the document being embedded finish; the rest stay PENDING. */
export async function stopKnowledgeIndexer() {
  stopping = true;
  if (timer) clearInterval(timer);
  await working;
}

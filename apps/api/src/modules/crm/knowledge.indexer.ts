import { createHash } from "node:crypto";
import * as Ai from "$pkg/ai";
import { log } from "$pkg/logger";
import * as Providers from "./ai-providers.service";
import * as KnowledgeRepository from "./knowledge.repository";
import { isSample } from "./sample-id";
import { buildWordIndex, searchWords, type TWordIndex } from "./word-search";

/**
 * The knowledge base's vectors, without a vector database.
 *
 * A document is split into chunks of a few paragraphs, each embedded by a
 * connected AI provider and stored as a `Float[]` beside it. With no provider
 * that embeds, the chunks are stored without and searched by their words. Search keeps every chunk of the
 * active, indexed documents in memory (a shop's knowledge base is a few
 * thousand chunks at most: a few MB) and scores them by cosine similarity.
 * The index is rebuilt after any change, and at most every INDEX_TTL_MS so a
 * second API instance catches up too.
 *
 * Indexing runs here, in the API process, one document at a time: a save
 * queues the document, and a tick picks up anything left PENDING (after a
 * restart, or an edit made on another instance).
 */

const CHUNK_CHARS = 1200;
const OVERLAP_CHARS = 200;
const TICK_MS = 60_000;
const TICK_BATCH = 20;
const INDEX_TTL_MS = 10 * 60_000;
const ERROR_CHARS = 500;
/** What `embeddingModel` says on chunks that are searched by their words. */
const BY_WORDS = "words";
/** Part of the hash since the first version; changing it embeds all again. */
const HASH_DIMENSIONS = 512;

// --- Chunking -------------------------------------------------------------

type TDocumentText = {
  type: "DOCUMENT" | "FAQ";
  title: string;
  question: string | null;
  content: string;
};

/** Splits a piece longer than `max` at sentence ends, then at spaces. */
function splitLong(text: string, max: number): string[] {
  if (text.length <= max) return [text];
  const sentences = text.split(/(?<=[.!?…])\s+/);
  const pieces: string[] = [];
  for (const sentence of sentences) {
    if (sentence.length <= max) {
      pieces.push(sentence);
      continue;
    }
    let rest = sentence;
    while (rest.length > max) {
      const cut = rest.lastIndexOf(" ", max);
      const at = cut > max / 2 ? cut : max;
      pieces.push(rest.slice(0, at).trim());
      rest = rest.slice(at).trim();
    }
    if (rest) pieces.push(rest);
  }
  return pieces;
}

/**
 * Splits text into chunks of at most `max` characters along paragraphs and
 * sentences. Each chunk after the first repeats the end of the one before
 * (up to `overlap` characters), so a fact cut in two is still found whole.
 */
export function chunkText(
  text: string,
  max = CHUNK_CHARS,
  overlap = OVERLAP_CHARS
): string[] {
  const normalized = text
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (!normalized) return [];
  const pieces = normalized
    .split(/\n\s*\n/)
    .flatMap((paragraph) => splitLong(paragraph.trim(), max))
    .filter(Boolean);

  const chunks: string[] = [];
  let current: string[] = [];
  let length = 0;
  // How many pieces at the head of `current` repeat the previous chunk.
  let carried = 0;
  const lengthOf = (list: string[]) =>
    list.reduce((sum, piece, i) => sum + piece.length + (i > 0 ? 2 : 0), 0);
  const flush = () => {
    if (current.length > carried) chunks.push(current.join("\n\n"));
    const tail: string[] = [];
    for (let i = current.length - 1; i > 0; i--) {
      const next = [current[i] as string, ...tail];
      if (lengthOf(next) > overlap) break;
      tail.unshift(current[i] as string);
    }
    current = tail;
    carried = tail.length;
    length = lengthOf(tail);
  };
  for (const piece of pieces) {
    if (current.length > 0 && length + 2 + piece.length > max) {
      if (current.length > carried) flush();
      else {
        // The overlap alone leaves no room: start this chunk clean.
        current = [];
        carried = 0;
        length = 0;
      }
    }
    current.push(piece);
    length = lengthOf(current);
  }
  if (current.length > carried) chunks.push(current.join("\n\n"));
  return chunks;
}

/**
 * What is embedded and later quoted to the model: every chunk carries its
 * title (or an FAQ's question), so a chunk read alone still says what it is
 * about.
 */
export function documentChunks(doc: TDocumentText): string[] {
  const heading =
    doc.type === "FAQ"
      ? `Q: ${doc.question ?? doc.title}\nA:`
      : `# ${doc.title}\n`;
  return chunkText(doc.content).map((chunk) => `${heading} ${chunk}`.trim());
}

/** Identifies what was embedded: same hash, same vectors. */
export function contentHash(doc: TDocumentText, model: string): string {
  return createHash("sha256")
    .update(
      JSON.stringify([
        model,
        HASH_DIMENSIONS,
        doc.type,
        doc.title,
        doc.question,
        doc.content,
      ])
    )
    .digest("hex");
}

// --- Vectors --------------------------------------------------------------

/** The vector scaled to length 1, so a dot product is its cosine. */
export function normalize(vector: ArrayLike<number>): Float32Array {
  let sum = 0;
  for (let i = 0; i < vector.length; i++) {
    const value = vector[i] as number;
    sum += value * value;
  }
  const norm = Math.sqrt(sum) || 1;
  const out = new Float32Array(vector.length);
  for (let i = 0; i < vector.length; i++) out[i] = (vector[i] as number) / norm;
  return out;
}

/** Dot product of two normalized vectors; 0 when their sizes differ. */
export function similarity(a: Float32Array, b: Float32Array): number {
  if (a.length !== b.length) return 0;
  let dot = 0;
  for (let i = 0; i < a.length; i++) dot += (a[i] as number) * (b[i] as number);
  return dot;
}

type TIndexEntry = {
  chunkId: string;
  documentId: string;
  type: "DOCUMENT" | "FAQ";
  title: string;
  content: string;
  vector: Float32Array;
};

export type TKnowledgeHit = {
  documentId: string;
  type: "DOCUMENT" | "FAQ";
  title: string;
  content: string;
  score: number;
};

type TIndex = {
  /** What the vectors were made with; BY_WORDS has none. */
  model: string;
  entries: TIndexEntry[];
  words: TWordIndex<TIndexEntry> | null;
  loadedAt: number;
};

let index: TIndex | null = null;
let loading: Promise<TIndex> | null = null;
let generation = 0;

/** Drops the in-memory index; the next search reloads it. */
export function invalidateIndex() {
  generation++;
  index = null;
}

async function loadIndex(model: string): Promise<TIndex> {
  if (index?.model === model && Date.now() - index.loadedAt < INDEX_TTL_MS)
    return index;
  if (loading) {
    const other = await loading;
    if (other.model === model) return other;
  }
  const started = generation;
  loading = (async () => {
    const rows = await KnowledgeRepository.searchableChunks(model);
    const entries = rows
      .filter((row) => model === BY_WORDS || row.embedding.length > 0)
      .map((row) => ({
        chunkId: row.id,
        documentId: row.documentId,
        type: row.document.type,
        title: row.document.question ?? row.document.title,
        content: row.content,
        vector: normalize(row.embedding),
      }));
    const loaded: TIndex = {
      model,
      entries,
      words:
        model === BY_WORDS
          ? buildWordIndex(entries, (entry) => entry.content)
          : null,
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

/** Scores every chunk against a query vector; best first. */
export function rank(
  entries: TIndexEntry[],
  query: Float32Array,
  topK: number
): (TIndexEntry & { score: number })[] {
  const scored = entries.map((entry) => ({
    ...entry,
    score: similarity(entry.vector, query),
  }));
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, topK);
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
  }
): Promise<{ hits: TKnowledgeHit[]; topScore: number | null }> {
  if (!query.trim()) return { hits: [], topScore: null };
  const embedder = await Providers.embedder();
  const loaded = await loadIndex(
    embedder ? Ai.embedderKey(embedder) : BY_WORDS
  );
  const isOpen = (entry: TIndexEntry) =>
    options.withSample || !isSample(entry.documentId);
  let ranked: (TIndexEntry & { score: number })[] = [];
  if (loaded.words) {
    ranked = searchWords(loaded.words, query.slice(0, 4000), Infinity)
      .filter(({ item }) => isOpen(item))
      .slice(0, options.topK)
      .map(({ item, score }) => ({ ...item, score }));
  } else if (embedder) {
    const entries = loaded.entries.filter(isOpen);
    if (entries.length === 0) return { hits: [], topScore: null };
    const [vector] = await Ai.embed(embedder, [query.slice(0, 4000)]);
    ranked = rank(entries, normalize(vector ?? []), options.topK);
  }
  return {
    hits: ranked
      .filter((entry) => entry.score >= options.minScore)
      .map(({ documentId, type, title, content, score }) => ({
        documentId,
        type,
        title,
        content,
        score: Math.round(score * 1000) / 1000,
      })),
    topScore: ranked[0] ? Math.round(ranked[0].score * 1000) / 1000 : null,
  };
}

// --- Indexing -------------------------------------------------------------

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
    const model = embedder ? Ai.embedderKey(embedder) : BY_WORDS;
    const hash = contentHash(doc, model);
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
    const vectors = embedder ? await Ai.embed(embedder, chunks) : [];
    await KnowledgeRepository.replaceChunks(id, {
      chunks: chunks.map((content, i) => ({
        content,
        embedding: vectors[i] ?? [],
      })),
      embeddingModel: model,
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

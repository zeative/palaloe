import type { TWordIndex } from "./word-search";
import { buildWordIndex, searchWords } from "./word-search";

/**
 * Finds the passages that answer a question: by what they mean, and by the
 * words they share with it. Vectors know that "kekecilan" is about exchanging
 * a size, and words know that "KL-02" is KL-02 and nothing else.
 *
 * What a passage means decides, and shared words push it up a little
 * (WORDS_COUNT). That was measured, not assumed: `bun evals/search.ts`. Merging
 * the two orders as equals (reciprocal rank fusion) finds less than meaning
 * alone, because customers rarely write the words a shop does.
 *
 * It all happens in memory: a shop's knowledge base is a few thousand passages
 * at most, and scoring them takes a few milliseconds.
 */

export type TPassage = {
  chunkId: string;
  documentId: string;
  type: "DOCUMENT" | "FAQ";
  title: string;
  content: string;
  /** Null while it waits to be embedded: words still find it. */
  vector: Float32Array | null;
};

export type TPassages = { entries: TPassage[]; words: TWordIndex<TPassage> };

export type TRanked = TPassage & { score: number };

export const passagesOf = (entries: TPassage[]): TPassages => ({
  entries,
  words: buildWordIndex(entries, ({ content }) => content),
});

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

/**
 * How alike two texts are that have nothing to do with each other, for one
 * model: 0.1 for some, 0.7 for others. A score is counted from there, so the
 * same number means the same whichever model it is.
 */
export const aboveFloor = (cosine: number, floor: number) =>
  Math.max(0, (cosine - floor) / (1 - floor));

/** What sharing every word of the question adds to a score. */
const WORDS_COUNT = 0.2;

/** Best first, each passage with how sure it is of being about the question. */
export function searchPassages(
  { entries, words }: TPassages,
  query: string,
  vector: Float32Array | null,
  options: { floor: number; isOpen?: (entry: TPassage) => boolean }
): TRanked[] {
  const isOpen = options.isOpen ?? (() => true);
  const shared = new Map(
    searchWords(words, query, Infinity).map(({ item, score }) => [item, score])
  );
  return entries
    .filter(isOpen)
    .map((entry) => {
      const byWords = shared.get(entry) ?? 0;
      // Not embedded yet, or nothing embeds: its words are all there is.
      const score =
        vector && entry.vector
          ? aboveFloor(similarity(entry.vector, vector), options.floor) +
            WORDS_COUNT * byWords
          : byWords;
      return { ...entry, score: Math.min(1, score) };
    })
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score);
}

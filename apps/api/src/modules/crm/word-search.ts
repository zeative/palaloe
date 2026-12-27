/**
 * Finding a passage by the words it shares with a question, for installs
 * whose AI provider has no embeddings (Claude, DeepSeek, one's own server).
 *
 * A passage scores the share of the question it covers, 0 to 1, where a rare
 * word counts for more than a common one. Words need not be equal: shops write
 * "pengiriman" and customers "kirim", so a word that contains the other, or
 * shares most of its letter triples, counts in part.
 */

const COMMON = new Set(
  (
    "a an and are as at be by can do does for from get have how i if in is it me my of on or our " +
    "that the this to was we what when where which who will with you your " +
    "ada aja apa apakah atau bagaimana berapa bisa buat dan dari dengan di gak ga gan gimana ini itu " +
    "ka kah kak kakak kalau kalo ke lagi min mau nggak ngga nya pada saya sih sis sudah tidak untuk udah ya yang"
  ).split(" ")
);

export function wordsOf(text: string): string[] {
  return (
    text
      .toLowerCase()
      .normalize("NFKD")
      .replace(/\p{M}/gu, "")
      .match(/[\p{L}\p{N}]+/gu) ?? []
  ).filter((word) => word.length > 1 && !COMMON.has(word));
}

function triples(word: string): Set<string> {
  const padded = ` ${word} `;
  const out = new Set<string>();
  for (let i = 0; i + 3 <= padded.length; i++) out.add(padded.slice(i, i + 3));
  return out;
}

/** How much two different words look like the same one, 0 to 1. */
export function likeness(a: string, b: string): number {
  if (a === b) return 1;
  const [short, long] = a.length < b.length ? [a, b] : [b, a];
  if (short.length < 4) return 0;
  // "kirim" in "pengiriman" loses its k: the word without its first letter.
  if (long.includes(short)) return 0.8;
  if (short.length > 4 && long.includes(short.slice(1))) return 0.7;
  const [one, two] = [triples(a), triples(b)];
  let shared = 0;
  for (const triple of one) if (two.has(triple)) shared++;
  const dice = (2 * shared) / (one.size + two.size);
  return dice >= 0.6 ? dice * 0.8 : 0;
}

export type TWordIndex<T> = {
  entries: { item: T; words: Set<string> }[];
  /** In how many passages each word is. */
  spread: Map<string, number>;
};

export function buildWordIndex<T>(
  items: T[],
  textOf: (item: T) => string
): TWordIndex<T> {
  const spread = new Map<string, number>();
  const entries = items.map((item) => {
    const words = new Set(wordsOf(textOf(item)));
    for (const word of words) spread.set(word, (spread.get(word) ?? 0) + 1);
    return { item, words };
  });
  return { entries, spread };
}

export function searchWords<T>(
  index: TWordIndex<T>,
  query: string,
  topK: number
): { item: T; score: number }[] {
  const asked = [...new Set(wordsOf(query))].slice(0, 40);
  if (asked.length === 0) return [];
  const total = index.entries.length;
  // Each word of the question, the known words like it, and what it weighs.
  const terms = asked.map((word) => {
    const like = new Map<string, number>();
    let found = 0;
    for (const [known, count] of index.spread) {
      const score = likeness(word, known);
      if (score === 0) continue;
      like.set(known, score);
      found = Math.max(found, count);
    }
    return { like, weight: Math.log(1 + total / (1 + found)) + 0.1 };
  });
  const whole = terms.reduce((sum, term) => sum + term.weight, 0);
  return index.entries
    .map(({ item, words }) => {
      let covered = 0;
      for (const { like, weight } of terms) {
        let best = 0;
        for (const [known, score] of like) {
          if (score > best && words.has(known)) best = score;
        }
        covered += best * weight;
      }
      return { item, score: covered / whole };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);
}

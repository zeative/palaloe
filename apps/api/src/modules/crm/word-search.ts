/**
 * Finding a passage by the words it shares with a question, for installs
 * whose AI provider has no embeddings (Claude, DeepSeek, one's own server).
 *
 * A passage scores the share of the question it covers, 0 to 1, where a rare
 * word counts for more than a common one. Words need not be equal: shops write
 * "pengiriman" and customers "kirim", so a word with the same stem, that
 * contains the other, or shares most of its letter triples, counts in part.
 */

const ENGLISH = new Set(
  (
    "a an and are as at be by can do does for from get have how i if in is it me my of on or our " +
    "that the this to was we what when where which who will with you your"
  ).split(" ")
);
const INDONESIAN = new Set(
  (
    "ada aja apa apakah atau bagaimana berapa bisa buat dan dari dengan di gak ga gan gimana ini itu " +
    "ka kah kak kakak kalau kalo ke lagi min mau nggak ngga nya pada saya sih sis sudah tidak untuk udah ya yang"
  ).split(" ")
);
const COMMON = new Set([...ENGLISH, ...INDONESIAN]);

/** What Indonesian puts around a word, written neatly or as it is said. */
const ENDINGS = /(nya|kan|lah|kah|an|in|ku|mu|i)$/;
const BEGINNINGS =
  /^(meng|meny|mem|men|me|peng|peny|pem|pen|per|pe|ber|ter|di|ke|se|ng|ny)/;

/** "dibatalin" and "membatalkan" are both "batal", near enough. */
function stemOf(word: string): string {
  // A code or a size means what it says.
  if (/\d/.test(word)) return word;
  let stem = word;
  for (const part of [ENDINGS, BEGINNINGS]) {
    const without: string = stem.replace(part, "");
    if (without.length >= 4) stem = without;
  }
  return stem;
}

/** Whether someone writes Indonesian; null when they said too little to tell. */
export function isIndonesian(text: string): boolean | null {
  const words = text.toLowerCase().match(/\p{L}+/gu) ?? [];
  const theirs = words.filter((word) => INDONESIAN.has(word)).length;
  const others = words.filter((word) => ENGLISH.has(word)).length;
  return theirs === others ? null : theirs > others;
}

export function wordsOf(text: string): string[] {
  return (
    text
      .toLowerCase()
      .normalize("NFKD")
      .replace(/\p{M}/gu, "")
      .match(/[\p{L}\p{N}]+/gu) ?? []
  ).filter((word) => word.length > 1 && !COMMON.has(word));
}

function triplesOf(word: string): Set<string> {
  const padded = ` ${word} `;
  const out = new Set<string>();
  for (let i = 0; i + 3 <= padded.length; i++) out.add(padded.slice(i, i + 3));
  return out;
}

/** How much two different words look like the same one, 0 to 1. */
export function likeness(a: string, b: string): number {
  if (a === b) return 1;
  if (stemOf(a) === stemOf(b)) return 0.9;
  const [short, long] = a.length < b.length ? [a, b] : [b, a];
  if (short.length < 4) return 0;
  // "kirim" in "pengiriman" loses its k: the word without its first letter.
  if (long.includes(short)) return 0.8;
  if (short.length > 4 && long.includes(short.slice(1))) return 0.7;
  const [one, two] = [triplesOf(a), triplesOf(b)];
  let shared = 0;
  for (const triple of one) if (two.has(triple)) shared++;
  const dice = (2 * shared) / (one.size + two.size);
  return dice >= 0.6 ? dice * 0.8 : 0;
}

/** Turned inside out, so a question only looks at what could match it. */
export type TWordIndex<T> = {
  items: T[];
  /** Which passages each word is in, by their place in `items`. */
  where: Map<string, number[]>;
  /** The words that have this stem, or these three letters in a row. */
  byStem: Map<string, string[]>;
  byTriple: Map<string, string[]>;
};

const add = <V>(map: Map<string, V[]>, key: string, value: V) => {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
};

export function buildWordIndex<T>(
  items: T[],
  textOf: (item: T) => string
): TWordIndex<T> {
  const where = new Map<string, number[]>();
  for (const [i, item] of items.entries()) {
    for (const word of new Set(wordsOf(textOf(item)))) add(where, word, i);
  }
  const byStem = new Map<string, string[]>();
  const byTriple = new Map<string, string[]>();
  for (const word of where.keys()) {
    add(byStem, stemOf(word), word);
    for (const triple of triplesOf(word)) add(byTriple, triple, word);
  }
  return { items, where, byStem, byTriple };
}

/** The known words that look like this one, and how much. */
function wordsLike<T>(index: TWordIndex<T>, word: string) {
  // Whatever is alike shares a stem or a good part of the letters.
  const shared = new Map<string, number>();
  const triples = triplesOf(word);
  for (const triple of triples) {
    for (const known of index.byTriple.get(triple) ?? [])
      shared.set(known, (shared.get(known) ?? 0) + 1);
  }
  for (const known of index.byStem.get(stemOf(word)) ?? [])
    shared.set(known, triples.size);
  const like = new Map<string, number>();
  for (const [known, count] of shared) {
    if (count < 2 && known !== word) continue;
    const score = likeness(word, known);
    if (score > 0) like.set(known, score);
  }
  return like;
}

export function searchWords<T>(
  index: TWordIndex<T>,
  query: string,
  topK: number
): { item: T; score: number }[] {
  const asked = [...new Set(wordsOf(query))].slice(0, 40);
  if (asked.length === 0) return [];
  const covered = new Float64Array(index.items.length);
  let whole = 0;
  for (const word of asked) {
    const like = wordsLike(index, word);
    let found = 0;
    const best = new Map<number, number>();
    for (const [known, score] of like) {
      const places = index.where.get(known) ?? [];
      found = Math.max(found, places.length);
      for (const at of places)
        if (score > (best.get(at) ?? 0)) best.set(at, score);
    }
    const weight = Math.log(1 + index.items.length / (1 + found)) + 0.1;
    whole += weight;
    for (const [at, score] of best)
      covered[at] = (covered[at] ?? 0) + score * weight;
  }
  return index.items
    .flatMap((item, at) => {
      const score = (covered[at] ?? 0) / whole;
      return score > 0 ? [{ item, score }] : [];
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);
}

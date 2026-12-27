/**
 * What is known about embedding models by their name, whoever runs them. Of
 * one that is not known nothing is assumed: it gets the text as it is, and
 * its vectors are kept whole.
 */

type TWording = {
  passage: (text: string) => string;
  question: (text: string) => string;
};

const asIs = (text: string) => text;

/**
 * Some are trained to be told whether a text is a question or a passage, each
 * in its own words, and find noticeably less without.
 */
const WORDINGS: [RegExp, TWording][] = [
  [
    /qwen.*embed/i,
    {
      passage: asIs,
      question: (text) =>
        `Instruct: Given a customer's question, retrieve passages of the shop's knowledge base that answer it\nQuery:${text}`,
    },
  ],
  [
    /\be5-/i,
    {
      passage: (text) => `passage: ${text}`,
      question: (text) => `query: ${text}`,
    },
  ],
  [
    /nomic-embed-text/i,
    {
      passage: (text) => `search_document: ${text}`,
      question: (text) => `search_query: ${text}`,
    },
  ],
  [
    /embedding-?gemma/i,
    {
      passage: (text) => `title: none | text: ${text}`,
      question: (text) => `task: search result | query: ${text}`,
    },
  ],
];

export const wordingOf = (model: string): TWording =>
  WORDINGS.find(([name]) => name.test(model))?.[1] ?? {
    passage: asIs,
    question: asIs,
  };

/** Open models, as they did on the questions of `evals/search.ts`. */
const BEST_FIRST = [/bge-m3/i, /embedding-?gemma/i, /qwen.*embed/i, /\be5-/i];

/** The one to use of a server that has several, while nobody has chosen. */
export const bestOf = (models: string[]): string | undefined =>
  BEST_FIRST.flatMap((name) => models.filter((model) => name.test(model)))[0] ??
  models[0];

/**
 * These put what matters first in a vector, so the rest can be left off: a
 * third of the memory for next to no loss.
 */
const SHORTENS =
  /text-embedding-3|text-embedding-v[34]|gemini-embedding|qwen.*embed|embedding-?gemma|nomic-embed-text/i;
const KEEP = 1024;

export const shorten = (model: string, vector: number[]) =>
  SHORTENS.test(model) ? vector.slice(0, KEEP) : vector;

/** Pairs that have nothing to do with each other, to see what a model says. */
const UNRELATED: [string, string][] = [
  ["Berapa ongkos kirim ke Medan?", "Kucing itu tidur di atas sofa."],
  ["Do you have this in blue?", "The meeting was moved to Thursday."],
  ["Cara mencuci kemeja linen", "Harga emas turun lagi pagi ini."],
  ["Kapan toko buka?", "Resep rendang memakai santan kental."],
  ["Can I return my order?", "Mount Everest is 8,849 metres high."],
  ["Barang saya belum sampai", "Pertandingan berakhir dengan skor imbang."],
];

/** The cosine of two vectors. */
function cosine(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let [dot, one, two] = [0, 0, 0];
  for (let i = 0; i < a.length; i++) {
    const [x, y] = [a[i] ?? 0, b[i] ?? 0];
    dot += x * y;
    one += x * x;
    two += y * y;
  }
  return dot / (Math.sqrt(one * two) || 1);
}

/** How alike this model finds texts that are not: where its scores start. */
export async function floorOf(
  embed: (texts: string[]) => Promise<ArrayLike<number>[]>,
  { passage, question }: TWording
): Promise<number> {
  const vectors = await embed(
    UNRELATED.flatMap(([asked, said]) => [question(asked), passage(said)])
  );
  const alike = UNRELATED.map((_, i) =>
    cosine(vectors[i * 2] ?? [], vectors[i * 2 + 1] ?? [])
  );
  const mean = alike.reduce((sum, one) => sum + one, 0) / alike.length;
  return Math.min(0.9, Math.max(0, mean));
}

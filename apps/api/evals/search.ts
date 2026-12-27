/**
 * How often the right entry is found, by words, by meaning and by both:
 *
 *   EMBED_URL=http://127.0.0.1:11434/v1 bun evals/search.ts bge-m3 …
 *
 * with the names of the embedding models to compare, on any server with
 * OpenAI's API (EMBED_KEY where it asks for one).
 */
import { documentChunks } from "../src/modules/crm/knowledge.chunks";
import {
  aboveFloor,
  normalize,
  passagesOf,
  searchPassages,
  similarity,
  type TPassage,
} from "../src/modules/crm/knowledge.search";
import { searchWords } from "../src/modules/crm/word-search";
import { floorOf, shorten, wordingOf } from "../src/pkg/ai/embedders";
import { DOCUMENTS, QUESTIONS } from "./shop";

/** The default of CrmAiConfig.ragMinScore. */
const MIN_SCORE = 0.2;
const { EMBED_URL = "http://127.0.0.1:11434/v1", EMBED_KEY } = process.env;

async function embed(model: string, input: string[]): Promise<Float32Array[]> {
  const vectors: Float32Array[] = [];
  for (let start = 0; start < input.length; start += 10) {
    const res = await fetch(`${EMBED_URL}/embeddings`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(EMBED_KEY ? { Authorization: `Bearer ${EMBED_KEY}` } : {}),
      },
      body: JSON.stringify({ model, input: input.slice(start, start + 10) }),
    });
    if (!res.ok) throw new Error(`${model}: ${await res.text()}`);
    const { data } = (await res.json()) as { data: { embedding: number[] }[] };
    vectors.push(
      ...data.map(({ embedding }) => normalize(shorten(model, embedding)))
    );
  }
  return vectors;
}

type TFound = { documentId: string; score: number }[];
const asked = QUESTIONS.filter(([, id]) => id !== null);

function report(name: string, find: (i: number) => TFound) {
  const places = QUESTIONS.map(
    ([, id], i) =>
      [...new Set(find(i).map((one) => one.documentId))].indexOf(id ?? "") + 1
  );
  const within = (k: number) =>
    places.filter((at, i) => QUESTIONS[i]?.[1] && at > 0 && at <= k).length /
    asked.length;
  const mrr =
    places.reduce((sum, at) => sum + (at > 0 ? 1 / at : 0), 0) / asked.length;
  // Of the questions it can answer, those whose entry is among the five given
  // to the model, and of the others, those that still bring something along.
  const kept = QUESTIONS.filter(
    ([, id], i) =>
      id &&
      find(i)
        .slice(0, 5)
        .some((one) => one.documentId === id && one.score >= MIN_SCORE)
  ).length;
  const noise = QUESTIONS.filter(
    ([, id], i) => !id && (find(i)[0]?.score ?? 0) >= MIN_SCORE
  ).length;
  const pct = (value: number) => `${Math.round(value * 100)}%`.padStart(4);
  console.log(
    `${name.padEnd(20)} first ${pct(within(1))}  in 3 ${pct(within(3))}  in 5 ${pct(within(5))}  mrr ${mrr.toFixed(3)}  given ${pct(kept / asked.length)}  noise ${noise}/${QUESTIONS.length - asked.length}`
  );
  return places;
}

const texts = DOCUMENTS.flatMap((doc) =>
  documentChunks(doc).map((content) => ({ doc, content }))
);
console.log(
  `${DOCUMENTS.length} entries, ${texts.length} passages, ${asked.length} questions, ${QUESTIONS.length - asked.length} it cannot answer\n`
);
const passages = (vectors: Float32Array[] | null) =>
  passagesOf(
    texts.map(
      ({ doc, content }, i): TPassage => ({
        chunkId: String(i),
        documentId: doc.id,
        type: doc.type,
        title: doc.title,
        content,
        vector: vectors?.[i] ?? null,
      })
    )
  );
const plain = passages(null);
const byWords = (i: number) =>
  searchWords(plain.words, QUESTIONS[i]?.[0] ?? "", Infinity).map(
    ({ item, score }) => ({ documentId: item.documentId, score })
  );
report("words", byWords);

for (const model of process.argv.slice(2)) {
  const wording = wordingOf(model);
  const vectors = await embed(
    model,
    texts.map(({ content }) => wording.passage(content))
  );
  const queries = await embed(
    model,
    QUESTIONS.map(([question]) => wording.question(question))
  );
  const floor = await floorOf((input) => embed(model, input), wording);
  const all = passages(vectors);
  console.log(
    `\n${model}, ${vectors[0]?.length} numbers, floor ${floor.toFixed(2)}`
  );
  report("  meaning", (i) =>
    all.entries
      .map(({ documentId, vector }) => ({
        documentId,
        score: aboveFloor(
          similarity(vector as Float32Array, queries[i] as Float32Array),
          floor
        ),
      }))
      .sort((a, b) => b.score - a.score)
  );
  const places = report("  both", (i) =>
    searchPassages(all, QUESTIONS[i]?.[0] ?? "", queries[i] ?? null, { floor })
  );
  const missed = QUESTIONS.filter(
    ([, id], i) => id && !(places[i] && places[i] <= 3)
  );
  if (missed.length > 0)
    console.log(
      `  not in 3: ${missed.map(([q, id]) => `${q} (${id})`).join(" | ")}`
    );
}

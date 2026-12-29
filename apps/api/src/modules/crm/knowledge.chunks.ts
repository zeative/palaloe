/**
 * Cuts a document into the passages that are searched and quoted.
 *
 * A passage is read alone, by a search and then by a model, so each one says
 * what it is about: the document's title, and the headings it stands under. It
 * never runs from one heading into the next, and a table is cut between its
 * rows with its column names on every part.
 */

/** Rises when passages are made another way: everything is then read again. */
export const CHUNKS_VERSION = 2;
const CHUNK_CHARS = 1200;
const OVERLAP_CHARS = 200;

export type TDocumentText = {
  type: "DOCUMENT" | "FAQ";
  title: string;
  question: string | null;
  content: string;
  /** What can be sent with it: found by what it is called. */
  files?: unknown;
};

/** "Files: Webinar poster, Price list", or nothing. */
export function filesLine({ files }: Pick<TDocumentText, "files">): string {
  const names = (Array.isArray(files) ? files : []).map(
    ({ name }: { name: string }) => name
  );
  return names.length > 0 ? `Files: ${names.join(", ")}` : "";
}

/** Splits a piece longer than `max` at sentence ends, then at spaces. */
function splitLong(text: string, max: number): string[] {
  if (text.length <= max) return [text];
  const sentences = text.split(/(?<=[.!?…])\s+|\n/);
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

const tidy = (text: string) =>
  text
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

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
  const normalized = tidy(text);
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

const HEADING = /^(#{1,6})\s+(.+?)\s*#*$/;
/** Longer than this it is no heading, whatever it starts with. */
const HEADING_MAX = 300;
const isTableLine = (line: string) => /^\s*\|.*\|\s*$/.test(line);

type TBlock = { path: string[]; kind: "text" | "table"; lines: string[] };

/** The text as blocks, each with the headings it stands under. */
function blocksOf(text: string): TBlock[] {
  const blocks: TBlock[] = [];
  const path: { level: number; text: string }[] = [];
  let current: TBlock | null = null;
  const open = (kind: TBlock["kind"]) => {
    if (current?.kind !== kind) {
      current = { path: path.map((one) => one.text), kind, lines: [] };
      blocks.push(current);
    }
    return current;
  };
  // "# install it" in an example of code is no heading.
  let isCode = false;
  for (const line of tidy(text).split("\n")) {
    if (line.trimStart().startsWith("```")) isCode = !isCode;
    const heading =
      isCode || line.length > HEADING_MAX ? null : HEADING.exec(line);
    if (heading) {
      const level = (heading[1] as string).length;
      while (path.length > 0 && (path.at(-1)?.level ?? 0) >= level) path.pop();
      path.push({ level, text: heading[2] as string });
      current = null;
    } else {
      open(!isCode && isTableLine(line) ? "table" : "text").lines.push(line);
    }
  }
  return blocks;
}

/** Rows of a Markdown table, each part under the names of its columns. */
function tableChunks(lines: string[], max: number): string[] {
  const hasNames = /^[\s|:-]+$/.test(lines[1] ?? "");
  const names = hasNames ? lines.slice(0, 2) : [];
  const chunks: string[] = [];
  let part: string[] = [];
  const size = () => [...names, ...part].join("\n").length;
  for (const row of lines.slice(names.length)) {
    if (part.length > 0 && size() + row.length > max) {
      chunks.push([...names, ...part].join("\n"));
      part = [];
    }
    part.push(row);
  }
  if (part.length > 0 || names.length > 0)
    chunks.push([...names, ...part].join("\n"));
  return chunks;
}

/** What is embedded and later quoted to the model. */
export function documentChunks(doc: TDocumentText): string[] {
  if (doc.type === "FAQ") {
    const heading = `Q: ${doc.question ?? doc.title}\nA:`;
    const answers = chunkText(doc.content).map(
      (chunk) => `${heading} ${chunk}`
    );
    const last = answers.pop();
    return last === undefined
      ? []
      : [...answers, [last, filesLine(doc)].filter(Boolean).join("\n")];
  }
  const chunks: string[] = [];
  // Short sections side by side are one passage: a line alone says little.
  let small: { path: string[]; text: string }[] = [];
  const headed = (path: string[], text: string) =>
    [`# ${[doc.title, ...path].join(" > ")}`, text].join("\n");
  const flush = () => {
    if (small.length === 0) return;
    const [first] = small;
    chunks.push(
      small.length === 1 && first
        ? headed(first.path, first.text)
        : headed(
            [],
            small
              .map(({ path, text }) =>
                path.length > 0 ? `## ${path.join(" > ")}\n${text}` : text
              )
              .join("\n\n")
          )
    );
    small = [];
  };
  const sizeOf = () => small.reduce((sum, { text }) => sum + text.length, 0);
  for (const { path, kind, lines } of blocksOf(doc.content)) {
    const parts =
      kind === "table"
        ? tableChunks(lines, CHUNK_CHARS)
        : chunkText(lines.join("\n"));
    for (const text of parts) {
      if (text.length >= CHUNK_CHARS / 3) {
        flush();
        chunks.push(headed(path, text));
        continue;
      }
      if (sizeOf() + text.length > CHUNK_CHARS / 2) flush();
      small.push({ path, text });
    }
  }
  flush();
  // On its own: "send me the poster" is asked in none of the text's words.
  const files = filesLine(doc);
  if (files && chunks.length > 0) chunks.push(headed([], files));
  return chunks;
}

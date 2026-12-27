/**
 * A PDF has no paragraphs, only pieces of text at places on a page. This puts
 * them back together: pieces into lines, lines into paragraphs, wide gaps into
 * columns of a table, and large letters into headings. Without it a document is
 * one long line, and neither a search nor a model finds its way in it.
 */

export type TPiece = {
  text: string;
  x: number;
  y: number;
  width: number;
  size: number;
};
type TLine = {
  cells: string[];
  x: number;
  end: number;
  y: number;
  size: number;
};

function linesOf(pieces: TPiece[]): TLine[] {
  const lines: TLine[] = [];
  let line: TLine | null = null;
  for (const { text, x, y, width, size } of pieces) {
    // A space may be drawn as wide as the column it fills: the gap says it all.
    if (!text.trim()) continue;
    const isSame =
      line !== null &&
      Math.abs(line.y - y) < Math.max(line.size, size) * 0.5 &&
      x >= line.end - size;
    if (!line || !isSame) {
      line = { cells: [text], x, end: x + width, y, size };
      lines.push(line);
      continue;
    }
    const gap = x - line.end;
    const last = line.cells.length - 1;
    // Two letters wide is no space between words any more.
    if (gap > size * 1.6) line.cells.push(text);
    else {
      const needsSpace =
        gap > size * 0.15 &&
        !/\s$/.test(line.cells[last] ?? "") &&
        !/^\s/.test(text);
      line.cells[last] += `${needsSpace ? " " : ""}${text}`;
    }
    line.end = Math.max(line.end, x + width);
    line.size = Math.max(line.size, size);
  }
  return lines
    .map((one) => ({
      ...one,
      cells: one.cells
        .map((cell) => cell.replace(/\s+/g, " ").trim())
        .filter(Boolean),
    }))
    .filter(({ cells }) => cells.length > 0);
}

/** The size most of the text is set in. */
function bodySize(pages: TLine[][]): number {
  const letters = new Map<number, number>();
  for (const { size, cells } of pages.flat()) {
    const key = Math.round(size * 2) / 2;
    letters.set(key, (letters.get(key) ?? 0) + cells.join("").length);
  }
  return [...letters].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0;
}

/** Page numbers and the lines printed on every page, at its head and foot. */
function repeated(pages: TLine[][]): Set<string> {
  const seen = new Map<string, number>();
  for (const page of pages) {
    const edges = new Set(
      [...page.slice(0, 2), ...page.slice(-2)].map(shapeOf),
    );
    for (const one of edges) seen.set(one, (seen.get(one) ?? 0) + 1);
  }
  return new Set(
    [...seen]
      .filter(([, count]) => pages.length > 2 && count >= pages.length * 0.6)
      .map(([one]) => one),
  );
}
const shapeOf = ({ cells }: TLine) => cells.join(" ").replace(/\d+/g, "0");

const isListItem = (text: string) => /^([-•*▪◦–]|\d{1,2}[.)])\s/.test(text);

export function pagesToText(pages: TPiece[][]): string {
  const laid = pages.map(linesOf);
  const body = bodySize(laid);
  const noise = repeated(laid);
  const out: string[] = [];
  let paragraph = "";
  let table: string[][] = [];
  const endTable = () => {
    if (table.length === 0) return;
    const rows = table.map(
      (row) => `| ${row.map((c) => c.replaceAll("|", "/")).join(" | ")} |`,
    );
    // Two lines that line up are a table; one is a line with a gap in it.
    if (rows.length > 1) {
      const width = table[0]?.length ?? 1;
      out.push(
        [rows[0], `|${" --- |".repeat(width)}`, ...rows.slice(1)].join("\n"),
      );
    } else out.push((table[0] ?? []).join(" "));
    table = [];
  };
  const endParagraph = () => {
    if (paragraph) out.push(paragraph);
    paragraph = "";
  };

  for (const page of laid) {
    const right = Math.max(0, ...page.map(({ end }) => end));
    let before: TLine | null = null;
    let title: TLine | null = null;
    for (const line of page) {
      if (noise.has(shapeOf(line))) continue;
      const text = line.cells.join(" ");
      if (line.cells.length > 1) {
        endParagraph();
        table.push(line.cells);
        before = line;
        continue;
      }
      endTable();
      const isHeading =
        line.size >= body * 1.15 && text.length <= 120 && /\p{L}/u.test(text);
      if (isHeading) {
        endParagraph();
        const mark = line.size >= body * 1.6 ? "##" : "###";
        // One that is too long for its line goes on in the next.
        if (
          title &&
          title.size === line.size &&
          title.y - line.y < line.size * 1.6
        )
          out[out.length - 1] += ` ${text}`;
        else out.push(`${mark} ${text}`);
        title = line;
        before = null;
        continue;
      }
      title = null;
      const drop = before ? Math.abs(before.y - line.y) : 0;
      const isNew =
        !before || drop > line.size * 1.9 || line.y > before.y + line.size;
      if (isNew && before) endParagraph();
      if (!paragraph) paragraph = text;
      else if (isListItem(text)) paragraph += `\n${text}`;
      // A line that ran to the edge goes on in the next one.
      else if (before && before.end >= right * 0.82)
        paragraph = /\p{L}-$/u.test(paragraph)
          ? paragraph.slice(0, -1) + text
          : `${paragraph} ${text}`;
      else paragraph += `\n${text}`;
      before = line;
    }
    endTable();
    // A sentence may run on over the page; a finished one does not.
    if (/[.!?:…]$/.test(paragraph)) endParagraph();
  }
  endTable();
  endParagraph();
  return out.join("\n\n").trim();
}

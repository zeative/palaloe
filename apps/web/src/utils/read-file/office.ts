import { toTable } from "./table";
import { type TZip, openZip } from "./zip";
import { t } from "@/i18n";

/**
 * Word and Excel files as text the AI can be given: headings stay headings,
 * and tables stay tables.
 */

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
};
const plain = (text: string) =>
  text.replace(
    /&(#x?)?(\w+);/g,
    (whole, code: string | undefined, name: string) =>
      code
        ? String.fromCodePoint(parseInt(name, code === "#x" ? 16 : 10) || 32)
        : (ENTITIES[name] ?? whole),
  );

type TPart = { tag: string; isEnd: boolean; attributes: string };

/**
 * Goes through XML once, front to back: what opens, what closes, what is said.
 * "<a/>" closes at once.
 */
function walk(
  xml: string,
  onTag: (part: TPart) => void,
  onText: (text: string) => void,
) {
  for (const [, end, tag, attributes = "", closed, text] of xml.matchAll(
    /<(\/?)([\w:.-]+)((?:\s[^<>]*?)?)(\/?)>|([^<]+)/g,
  )) {
    if (text !== undefined) onText(plain(text));
    else if (tag) {
      onTag({ tag, isEnd: end === "/", attributes });
      if (closed) onTag({ tag, isEnd: true, attributes: "" });
    }
  }
}
const attribute = (attributes: string, name: string) =>
  plain(new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(attributes)?.[1] ?? "");

// --- Word -------------------------------------------------------------------

/** A heading in the languages Word calls it by here. */
const HEADING = /^(?:heading|judul|title|subtitle)\s*(\d)?$/i;
/** "List Bullet", "ListNumber2", "DaftarParagraf". */
const LIST = /^(?:list|daftar)/i;

export async function readDocx(file: Blob): Promise<string> {
  const zip = await openZip(file);
  const xml = await zip("word/document.xml");
  if (xml === null) throw new Error(t("This is not a Word document."));
  const out: string[] = [];
  let paragraph = "";
  let level = 0;
  let isItem = false;
  let isText = false;
  // Only the outermost table: one inside a cell is part of what the cell says.
  let depth = 0;
  let rows: string[][] = [];

  walk(
    xml,
    ({ tag, isEnd, attributes }) => {
      if (tag === "w:t") isText = !isEnd;
      else if (tag === "w:tab" && !isEnd) paragraph += " ";
      else if ((tag === "w:br" || tag === "w:cr") && !isEnd) paragraph += "\n";
      else if (tag === "w:pStyle") {
        const name = attribute(attributes, "w:val");
        const heading = HEADING.exec(name);
        if (heading) level = Number(heading[1] ?? 1);
        else if (LIST.test(name)) isItem = true;
      } else if (tag === "w:numPr" && !isEnd) isItem = true;
      else if (tag === "w:tbl") {
        depth += isEnd ? -1 : 1;
        if (!isEnd && depth === 1) rows = [];
        if (isEnd && depth === 0) out.push(toTable(rows));
      } else if (tag === "w:tr" && !isEnd && depth === 1) rows.push([]);
      else if (tag === "w:tc" && !isEnd && depth === 1) rows.at(-1)?.push("");
      else if (tag === "w:p" && isEnd) {
        const text = paragraph.trim();
        const row = rows.at(-1);
        if (depth > 0 && row && row.length > 0) {
          row[row.length - 1] = `${row.at(-1)} ${text}`.trim();
        } else if (text) {
          out.push(
            level > 0
              ? `${"#".repeat(Math.min(6, level + 1))} ${text}`
              : isItem
                ? `- ${text}`
                : text,
          );
        }
        paragraph = "";
        level = 0;
        isItem = false;
      }
    },
    (text) => {
      if (isText) paragraph += text;
    },
  );
  return out.filter(Boolean).reduce(
    (all, one, i) =>
      // The items of a list stay together.
      `${all}${i === 0 ? "" : one.startsWith("- ") && out[i - 1]?.startsWith("- ") ? "\n" : "\n\n"}${one}`,
    "",
  );
}

// --- Excel --------------------------------------------------------------------

async function sharedStrings(zip: TZip): Promise<string[]> {
  const strings: string[] = [];
  let isText = false;
  walk(
    (await zip("xl/sharedStrings.xml")) ?? "",
    ({ tag, isEnd }) => {
      if (tag === "si" && !isEnd) strings.push("");
      else if (tag === "t") isText = !isEnd;
    },
    (text) => {
      if (isText) strings[strings.length - 1] += text;
    },
  );
  return strings;
}

/** Which styles show a number as a date. */
async function dateStyles(zip: TZip): Promise<Set<number>> {
  const dates = new Set<number>();
  const own = new Set<string>();
  let style = -1;
  let isCells = false;
  walk(
    (await zip("xl/styles.xml")) ?? "",
    ({ tag, isEnd, attributes }) => {
      if (tag === "numFmt" && !isEnd) {
        const format = attribute(attributes, "formatCode");
        if (/[dmy]/i.test(format.replace(/"[^"]*"|\[[^\]]*\]/g, "")))
          own.add(attribute(attributes, "numFmtId"));
      } else if (tag === "cellXfs") isCells = !isEnd;
      else if (tag === "xf" && !isEnd && isCells) {
        style++;
        const id = attribute(attributes, "numFmtId");
        if (own.has(id) || (Number(id) >= 14 && Number(id) <= 22))
          dates.add(style);
      }
    },
    () => undefined,
  );
  return dates;
}

/** "AB12" is in the 28th column. */
const columnOf = (ref: string) =>
  [...ref.replace(/\d+$/, "")].reduce(
    (sum, letter) => sum * 26 + letter.charCodeAt(0) - 64,
    0,
  ) - 1;

/** Excel counts days from the end of 1899. */
const dateOf = (days: number) =>
  new Date(Math.round((days - 25569) * 86_400_000)).toISOString().slice(0, 10);

export async function readXlsx(file: Blob): Promise<string> {
  const zip = await openZip(file);
  const sheets = zip.names
    .filter((name) => /^xl\/worksheets\/sheet\d+\.xml$/.test(name))
    .sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
  if (sheets.length === 0) throw new Error(t("This is not an Excel file."));
  const names: string[] = [];
  walk(
    (await zip("xl/workbook.xml")) ?? "",
    ({ tag, isEnd, attributes }) => {
      if (tag === "sheet" && !isEnd) names.push(attribute(attributes, "name"));
    },
    () => undefined,
  );
  const [strings, dates] = await Promise.all([
    sharedStrings(zip),
    dateStyles(zip),
  ]);

  const parts: string[] = [];
  for (const [i, sheet] of sheets.entries()) {
    const rows: string[][] = [];
    let column = 0;
    let type = "";
    let style = 0;
    let isValue = false;
    walk(
      (await zip(sheet)) ?? "",
      ({ tag, isEnd, attributes }) => {
        if (tag === "row" && !isEnd) {
          rows.push([]);
          column = -1;
        } else if (tag === "c" && !isEnd) {
          const ref = attribute(attributes, "r");
          column = ref ? columnOf(ref) : column + 1;
          type = attribute(attributes, "t");
          style = Number(attribute(attributes, "s")) || 0;
        } else if (tag === "v" || tag === "t") isValue = !isEnd;
      },
      (text) => {
        const row = rows.at(-1);
        if (!isValue || !row) return;
        const value =
          type === "s"
            ? (strings[Number(text)] ?? "")
            : type === "b"
              ? text === "1"
                ? "yes"
                : "no"
              : (type === "" || type === "n") &&
                  dates.has(style) &&
                  Number(text) > 0
                ? dateOf(Number(text))
                : text;
        while (row.length < column) row.push("");
        row[column] = `${row[column] ?? ""}${value}`;
      },
    );
    const table = toTable(rows);
    if (!table) continue;
    parts.push(
      sheets.length > 1
        ? `## ${names[i] ?? t("Sheet {n}", { n: i + 1 })}\n\n${table}`
        : table,
    );
  }
  return parts.join("\n\n");
}

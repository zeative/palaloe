const cell = (value: string) =>
  value.replaceAll("|", "/").replace(/\s+/g, " ").trim();
const line = (cells: string[]) => `| ${cells.map(cell).join(" | ")} |`;

/**
 * Rows as a Markdown table, the first of them its column names. What is empty
 * all the way, down or across, is left out.
 */
export function toTable(rows: string[][]): string {
  const filled = rows
    .map((row) => row.map((value) => String(value ?? "")))
    .filter((row) => row.some((value) => value.trim()));
  const width = Math.max(0, ...filled.map((row) => row.length));
  const columns = Array.from({ length: width }, (_, i) => i).filter((i) =>
    filled.some((row) => row[i]?.trim()),
  );
  const [names, ...rest] = filled.map((row) =>
    columns.map((i) => row[i] ?? ""),
  );
  if (!names) return "";
  // One column is a list, and one row a sentence.
  if (columns.length === 1)
    return [names, ...rest].map(([one]) => one).join("\n");
  if (rest.length === 0) return names.map(cell).join(", ");
  return [
    line(names),
    `|${" --- |".repeat(names.length)}`,
    ...rest.map(line),
  ].join("\n");
}

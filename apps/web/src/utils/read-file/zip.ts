import { t } from "@/i18n";

/** Word and Excel files are zip archives of XML: this opens one. */

const END = 0x06054b50;
const ENTRY = 0x02014b50;
/** Unpacked, together: a file that is more than this is not a document. */
const MAX_BYTES = 60 * 1024 * 1024;

export type TZip = (name: string) => Promise<string | null>;

/** Its files by name, unpacked when they are asked for. */
export async function openZip(file: Blob): Promise<TZip & { names: string[] }> {
  const bytes = await file.arrayBuffer();
  const view = new DataView(bytes);
  let end = bytes.byteLength - 22;
  while (end >= 0 && view.getUint32(end, true) !== END) end--;
  if (end < 0)
    throw new Error(t("This file is damaged, or is something else."));

  const decoder = new TextDecoder();
  const entries = new Map<
    string,
    { at: number; size: number; packed: boolean }
  >();
  let at = view.getUint32(end + 16, true);
  let total = 0;
  for (let left = view.getUint16(end + 10, true); left > 0; left--) {
    if (view.getUint32(at, true) !== ENTRY) break;
    const [name, extra, comment] = [28, 30, 32].map((of) =>
      view.getUint16(at + of, true),
    ) as [number, number, number];
    total += view.getUint32(at + 24, true);
    entries.set(decoder.decode(new Uint8Array(bytes, at + 46, name)), {
      at: view.getUint32(at + 42, true),
      size: view.getUint32(at + 20, true),
      packed: view.getUint16(at + 10, true) === 8,
    });
    at += 46 + name + extra + comment;
  }
  if (total > MAX_BYTES) throw new Error(t("This file is too large to read."));

  const read = async (name: string) => {
    const entry = entries.get(name);
    if (!entry) return null;
    const start =
      entry.at +
      30 +
      view.getUint16(entry.at + 26, true) +
      view.getUint16(entry.at + 28, true);
    const data = new Blob([bytes.slice(start, start + entry.size)]);
    if (!entry.packed) return data.text();
    return new Response(
      data.stream().pipeThrough(new DecompressionStream("deflate-raw")),
    ).text();
  };
  return Object.assign(read, { names: [...entries.keys()] });
}

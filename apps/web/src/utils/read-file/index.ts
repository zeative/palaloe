import { type TCrmKnowledgeRead, apiUrl } from "@palaloe/contracts";
import Papa from "papaparse";
import { t } from "@/i18n";
import { request } from "@/utils/api";
import { readDocx, readXlsx } from "./office";
import { type TPiece, pagesToText } from "./pdf-text";
import { toTable } from "./table";

/**
 * Any file a shop keeps its knowledge in, as text to look over and save. All of
 * it happens in the browser, but for what has no words in it: a photo of a
 * price list and a scanned page are written out by the AI's own model.
 */

export const FILE_KINDS = {
  pdf: { icon: "solar:document-text-linear" },
  docx: { icon: "solar:document-text-linear" },
  xlsx: { icon: "solar:file-spreadsheet-linear" },
  csv: { icon: "solar:file-spreadsheet-linear" },
  txt: { icon: "solar:file-type-linear" },
  md: { icon: "solar:file-code-linear" },
  json: { icon: "solar:file-braces-linear" },
  jpg: { icon: "solar:gallery-minimalistic-linear" },
  jpeg: { icon: "solar:gallery-minimalistic-linear" },
  png: { icon: "solar:gallery-minimalistic-linear" },
  webp: { icon: "solar:gallery-minimalistic-linear" },
} as const;
export type TFileKind = keyof typeof FILE_KINDS;

export const ACCEPTED = Object.keys(FILE_KINDS)
  .map((kind) => `.${kind}`)
  .join(",");

export function kindOf(name: string): TFileKind | null {
  const extension = name.split(".").pop()?.toLowerCase() ?? "";
  return extension in FILE_KINDS ? (extension as TFileKind) : null;
}

export type TProgress = { page: number; pages: number };
export type TReadFile = { text: string; pages: number | null };

/** As much of a page as a model can still read letters on. */
const PICTURE_SIDE = 1568;
const PICTURE_MAX = 880_000;
/** Pages without words that are looked at: each of them is a question asked. */
const LOOKED_AT_MAX = 30;
/** Fewer letters than this and it is a picture with a page number. */
const PAGE_MIN = 16;

// --- Pictures -------------------------------------------------------------------

/** Small enough to send, and still sharp. */
function toDataUrl(canvas: HTMLCanvasElement): string {
  for (const quality of [0.85, 0.7, 0.5, 0.35]) {
    const url = canvas.toDataURL("image/jpeg", quality);
    if (url.length <= PICTURE_MAX) return url;
  }
  throw new Error(t("This picture is too large to read."));
}

const readPicture = async (picture: string) =>
  (
    await request<TCrmKnowledgeRead>("post", apiUrl.crm.knowledgeRead, {
      picture,
    })
  ).text;

async function readImage(file: File): Promise<TReadFile> {
  const image = await createImageBitmap(file).catch(() => {
    throw new Error(t("This picture can't be opened."));
  });
  const scale = Math.min(1, PICTURE_SIDE / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  const context = canvas.getContext("2d");
  if (!context) throw new Error(t("This picture can't be opened."));
  // JPEG has no see-through: that would come out black.
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  return { text: await readPicture(toDataUrl(canvas)), pages: null };
}

// --- PDF ------------------------------------------------------------------------

async function readPdf(
  file: File,
  onProgress?: (progress: TProgress) => void,
): Promise<TReadFile> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    "pdfjs-dist/build/pdf.worker.min.mjs",
    import.meta.url,
  ).toString();
  const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer() })
    .promise;
  const pages: TPiece[][] = [];
  const written = new Map<number, string>();
  let looked = 0;
  for (let i = 1; i <= pdf.numPages; i++) {
    onProgress?.({ page: i, pages: pdf.numPages });
    const page = await pdf.getPage(i);
    const { items } = await page.getTextContent();
    const pieces = items.flatMap((item): TPiece[] => {
      if (!("str" in item)) return [];
      const [, , c = 0, d = 0, x = 0, y = 0] = item.transform as number[];
      return [
        {
          text: item.str,
          x,
          y,
          width: item.width,
          size: item.height || Math.hypot(c, d) || 1,
        },
      ];
    });
    const letters = pieces.reduce(
      (sum, { text }) => sum + text.trim().length,
      0,
    );
    pages.push(letters >= PAGE_MIN ? pieces : []);
    if (letters < PAGE_MIN && looked < LOOKED_AT_MAX) {
      looked++;
      const natural = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({
        scale: PICTURE_SIDE / Math.max(natural.width, natural.height),
      });
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      await page.render({ canvas, viewport }).promise;
      // An empty page is no reason to give up on the others.
      const text = await readPicture(toDataUrl(canvas)).catch((error) => {
        if ((error as { status?: number }).status === 422 && pdf.numPages > 1)
          return "";
        throw error;
      });
      if (text) written.set(i, text);
    }
  }
  const text =
    written.size === 0
      ? pagesToText(pages)
      : // In their order, the read ones and the looked at.
        pages
          .map((page, i) => written.get(i + 1) ?? pagesToText([page]))
          .filter(Boolean)
          .join("\n\n");
  if (!text) throw new Error(t("There is nothing to read in this PDF."));
  return { text, pages: pdf.numPages };
}

// --- Everything -------------------------------------------------------------------

export async function readFile(
  file: File,
  onProgress?: (progress: TProgress) => void,
): Promise<TReadFile> {
  const whole = (text: string): TReadFile => ({ text, pages: null });
  switch (kindOf(file.name)) {
    case "pdf":
      return readPdf(file, onProgress);
    case "docx":
      return whole(await readDocx(file));
    case "xlsx":
      return whole(await readXlsx(file));
    case "csv":
      return whole(
        toTable(
          Papa.parse<string[]>(await file.text(), { skipEmptyLines: "greedy" })
            .data,
        ),
      );
    case "json":
      return whole(await file.text());
    case "txt":
    case "md":
      return whole(await file.text());
    case "jpg":
    case "jpeg":
    case "png":
    case "webp":
      return readImage(file);
    default:
      throw new Error(
        t("Use a PDF, Word, Excel, CSV or text file, or a photo."),
      );
  }
}

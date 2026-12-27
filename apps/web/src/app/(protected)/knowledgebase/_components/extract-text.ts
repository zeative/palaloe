import Papa from "papaparse";

export const ACCEPTED_EXTENSIONS = ["pdf", "txt", "md", "csv", "json"] as const;
export type AcceptedExtension = (typeof ACCEPTED_EXTENSIONS)[number];

export const FILE_TYPE_META: Record<
  AcceptedExtension,
  { label: string; icon: string }
> = {
  pdf: { label: "PDF", icon: "solar:document-text-linear" },
  txt: { label: "Text", icon: "solar:file-type-linear" },
  md: { label: "Markdown", icon: "solar:file-code-linear" },
  csv: { label: "CSV", icon: "solar:file-spreadsheet-linear" },
  json: { label: "JSON", icon: "solar:file-braces-linear" },
};

export function extensionOf(name: string): AcceptedExtension | null {
  const ext = name.split(".").pop()?.toLowerCase();
  return ext && (ACCEPTED_EXTENSIONS as readonly string[]).includes(ext)
    ? (ext as AcceptedExtension)
    : null;
}

export type ExtractProgress = { page: number; totalPages: number };
export type ExtractResult = { text: string; pages: number | null };

const PDF_TIMEOUT_MS = 60_000;

async function extractPdf(
  file: File,
  onProgress?: (p: ExtractProgress) => void,
): Promise<ExtractResult> {
  const pdfjs = await import("pdfjs-dist");
  // pdfjs v5 only ships an ES-module worker (.mjs); the old `.min.js` URL 404s and broke every PDF upload.
  pdfjs.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjs.version}/pdf.worker.min.mjs`;

  const data = await file.arrayBuffer();
  const work = (async () => {
    const pdf = await pdfjs.getDocument({ data }).promise;
    const parts: string[] = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      onProgress?.({ page: i, totalPages: pdf.numPages });
      const page = await pdf.getPage(i);
      const content = await page.getTextContent();
      parts.push(
        content.items.map((item) => ("str" in item ? item.str : "")).join(" "),
      );
    }
    const text = parts.join("\n").trim();
    if (!text) {
      throw new Error(
        "This PDF has no selectable text. If it's a scan, run OCR on it first.",
      );
    }
    return { text, pages: pdf.numPages };
  })();

  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () =>
        reject(new Error("Reading the PDF took too long. Try a smaller file.")),
      PDF_TIMEOUT_MS,
    );
  });
  try {
    return await Promise.race([work, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

function extractCsv(file: File): Promise<ExtractResult> {
  return new Promise((resolve, reject) => {
    Papa.parse<unknown[]>(file, {
      header: false,
      complete: (results) =>
        resolve({
          text: results.data
            .map((row) =>
              Array.isArray(row) ? row.join(", ") : JSON.stringify(row),
            )
            .join("\n"),
          pages: null,
        }),
      error: (error) => reject(error),
    });
  });
}

async function extractJson(file: File): Promise<ExtractResult> {
  const raw = await file.text();
  try {
    return { text: JSON.stringify(JSON.parse(raw), null, 2), pages: null };
  } catch {
    return { text: raw, pages: null };
  }
}

export async function extractText(
  file: File,
  onProgress?: (p: ExtractProgress) => void,
): Promise<ExtractResult> {
  const ext = extensionOf(file.name);
  switch (ext) {
    case "pdf":
      return extractPdf(file, onProgress);
    case "csv":
      return extractCsv(file);
    case "json":
      return extractJson(file);
    case "txt":
    case "md":
      return { text: await file.text(), pages: null };
    default:
      throw new Error("Unsupported file type. Use PDF, TXT, MD, CSV or JSON.");
  }
}

export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

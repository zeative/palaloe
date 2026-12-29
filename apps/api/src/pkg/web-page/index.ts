import { createHash } from "node:crypto";
import { fetchOutside, OutsideError } from "$lib/outside";
import { markdownOf, titleIn } from "./html";

/** What a page on the web says, as text with its headings, lists and tables. */

const MOST_BYTES = 5 * 1024 * 1024;
const MOST_MS = 20_000;
const TEXT = /^(text\/|application\/(json|xhtml\+xml|markdown|x-markdown)$)/;
const HTML = /^(text\/html|application\/xhtml\+xml)$/;

export type TWebPage = { url: string; title: string; text: string };

const decoded = (bytes: Uint8Array, charset: string | null) => {
  // It may say so in its own head, which is in plain letters either way.
  const inside = /<meta[^>]{0,200}charset=["']?([\w-]+)/i.exec(
    new TextDecoder("latin1").decode(bytes.subarray(0, 2048))
  )?.[1];
  for (const name of [charset, inside, "utf-8"]) {
    try {
      if (name) return new TextDecoder(name as "utf-8").decode(bytes);
    } catch {
      // One nobody knows.
    }
  }
  return "";
};

/** "example.com/docs", for a page without a name. */
const placeOf = (url: string) => {
  const { host, pathname } = new URL(url);
  return `${host}${pathname}`.replace(/\/$/, "");
};

/** Throws an OutsideError when there is nothing to read, which says why. */
export async function read(address: string): Promise<TWebPage> {
  const { bytes, type, charset, url } = await fetchOutside(address, {
    most: MOST_BYTES,
    timeoutMs: MOST_MS,
    // Many sites for developers have the same page as text.
    accept: "text/markdown, text/plain;q=0.9, text/html;q=0.8, */*;q=0.1",
  });
  if (type && !TEXT.test(type)) {
    throw new OutsideError("This is a file. Save it and add it as a document.");
  }
  const raw = decoded(bytes, charset);
  const isHtml =
    HTML.test(type) || (!type && /^\s*<(!doctype|html)/i.test(raw));
  const text = (isHtml ? markdownOf(raw, url) : raw.replace(/\r\n?/g, "\n"))
    // Nothing a database or a model would choke on.
    .replaceAll("\0", "")
    .trim();
  if (!text) {
    throw new OutsideError(
      isHtml
        ? "There is no text on this page. It may only show up in a browser."
        : "There is nothing on this page"
    );
  }
  const title = isHtml ? titleIn(raw) : /^#\s+(.+)$/m.exec(text)?.[1];
  return { url: address, title: title?.trim() || placeOf(url), text };
}

/** Whether it says the same as before. */
export const markOf = (text: string) =>
  createHash("sha256").update(text).digest("hex");

/**
 * Parses WhatsApp template message content that embeds metadata markers
 * inside the raw text string. Extracts and strips:
 *
 *   [📢 BROADCAST: FREECLASS]  → broadcastType
 *   [Media Header: IMAGE]      → mediaHeaderType (stripped from text)
 *   [ Acme Store ]     → footer (stripped from text)
 *   _Acme Store_       → footer (standalone italic line = footer)
 *   Buttons: ... / [ Button: ] → buttons extracted + stripped from text
 */

export interface ParsedButton {
  type: "QUICK_REPLY" | "URL" | "PHONE_NUMBER" | string;
  text: string;
  url?: string;
  phone?: string;
}

export interface ParsedTemplateContent {
  /** e.g. "FREECLASS", "PROMO" — null if not a broadcast */
  broadcastType: string | null;
  /** e.g. "IMAGE", "VIDEO", "DOCUMENT" — null if no media header declared */
  mediaHeaderType: string | null;
  /** Footer text extracted from template (without formatting markers) */
  footerText: string | null;
  /** Buttons extracted from template */
  buttons: ParsedButton[];
  /** Cleaned body text with all metadata lines removed */
  bodyText: string;
}

export function parseTemplateContent(raw: string): ParsedTemplateContent {
  if (!raw)
    return {
      broadcastType: null,
      mediaHeaderType: null,
      footerText: null,
      buttons: [],
      bodyText: raw,
    };

  let broadcastType: string | null = null;
  let mediaHeaderType: string | null = null;
  let footerText: string | null = null;
  const buttons: ParsedButton[] = [];

  // Extract broadcast marker
  const broadcastMatch = raw.match(/\[(?:📢\s*)?BROADCAST:\s*([^\]]+)\]/i);
  if (broadcastMatch) broadcastType = broadcastMatch[1].trim();

  // Extract media header marker
  const mediaHeaderMatch = raw.match(/\[Media Header:\s*([^\]]+)\]/i);
  if (mediaHeaderMatch)
    mediaHeaderType = mediaHeaderMatch[1].trim().toUpperCase();

  // Extract footer from [ text ] pattern; the broadcast, media header and button
  // markers are bracketed lines too, so they are not footers.
  const bracketFooterMatch = raw.match(
    /^\[\s*(?!(?:📢\s*)?BROADCAST:|Media Header:|Button:)([^\]]+?)\s*\]\s*$/im,
  );
  if (bracketFooterMatch) footerText = bracketFooterMatch[1].trim();

  // Extract buttons from [ Button: TYPE | text | url ] pattern
  const buttonMatches = [
    ...raw.matchAll(/\[\s*Button:\s*([^|^\]]+)\|([^|^\]]+)(?:\|([^\]]*))?\]/gi),
  ];
  for (const m of buttonMatches) {
    const type = m[1]?.trim().toUpperCase() || "QUICK_REPLY";
    const text = m[2]?.trim() || "";
    const extra = m[3]?.trim() || "";
    if (text) {
      buttons.push({
        type: type as ParsedButton["type"],
        text,
        url: type === "URL" ? extra : undefined,
        phone: type === "PHONE_NUMBER" ? extra : undefined,
      });
    }
  }

  // Extract buttons from simple "Buttons: text1, text2" line
  const simpleBtnMatch = raw.match(/^Buttons?:\s*(.+)$/im);
  if (simpleBtnMatch && buttons.length === 0) {
    const parts = simpleBtnMatch[1].split(",");
    for (const p of parts) {
      const words = p.trim();
      if (words) buttons.push({ type: "QUICK_REPLY", text: words });
    }
  }

  let bodyText = raw
    // Remove broadcast line (whole line)
    .replace(/^.*\[(?:📢\s*)?BROADCAST:[^\]]*\].*$(\r?\n)?/gim, "")
    // Remove media header line (whole line)
    .replace(/^.*\[Media Header:[^\]]*\].*$(\r?\n)?/gim, "")
    // Remove bracket footer lines: [ some text ] on its own line
    .replace(/^\[\s*[^\]]+\s*\]\s*$(\r?\n)?/gim, "")
    // Remove button lines
    .replace(/^.*Buttons?:.*$(\r?\n)?/gim, "")
    .replace(/^.*\[\s*Button:[^\]]*\].*$(\r?\n)?/gim, "")
    // Remove trailing/leading blank lines
    .replace(/^\n+/, "")
    .replace(/\n+$/, "");

  // Extract footer from standalone _text_ line at end of body (WhatsApp encodes footer as _text_)
  // A standalone line that is entirely wrapped in underscores with no other content = footer
  if (!footerText) {
    const lines = bodyText.split("\n");
    // Walk from end to find the footer line
    let footerLineIdx = -1;
    for (let i = lines.length - 1; i >= 0; i--) {
      const line = lines[i].trim();
      if (line === "") continue;
      // Match _..._ on a line by itself (the whole non-empty line is wrapped in single underscores)
      const m = line.match(/^_([^_]+)_$/);
      if (m) {
        footerText = m[1].trim();
        footerLineIdx = i;
      }
      break; // Only check the last non-empty line
    }
    if (footerLineIdx !== -1) {
      lines.splice(footerLineIdx, 1);
      bodyText = lines.join("\n").replace(/\n+$/, "");
    }
  }

  return { broadcastType, mediaHeaderType, footerText, buttons, bodyText };
}

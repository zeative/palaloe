/**
 * Mirrors the backend `src/services/helpers/igDmTemplate.ts`. Keep the two in sync —
 * the preview is only useful if it renders exactly what the API will send.
 */

// Shared across the whole Instagram section (also used by the inbox contact sidebar).
export { proxiedImageUrl } from "../../_lib/ig-image";

export type PreviewButton = {
  type?: string;
  text?: string;
  url?: string;
  phone_number?: string;
};

export type PreviewTemplate = {
  headerType?: string | null;
  headerMediaUrl?: string | null;
  bodyText?: string | null;
  bodyVariables?: string[] | null;
  footerText?: string | null;
  buttons?: unknown;
};

export type DmPreview = {
  text: string;
  imageUrl?: string;
  /** Things Instagram silently changes, surfaced so the rule author isn't surprised. */
  notes: string[];
};

// Instagram DMs render plain text; WhatsApp markers would show up as literal characters.
export function stripWhatsappFormatting(input: string): string {
  return input
    .replace(/\*(\S(?:[^*\n]*\S)?)\*/g, "$1")
    .replace(/_(\S(?:[^_\n]*\S)?)_/g, "$1")
    .replace(/~(\S(?:[^~\n]*\S)?)~/g, "$1")
    .replace(/`(\S(?:[^`\n]*\S)?)`/g, "$1");
}

export function hasWhatsappFormatting(input: string): boolean {
  return stripWhatsappFormatting(input) !== input;
}

function renderButtons(buttons: PreviewButton[]): string {
  return buttons
    .map((b) => {
      const label = b.text?.trim();
      const target = b.url?.trim() || b.phone_number?.trim();
      if (!target) return undefined;
      return label ? `${label}: ${target}` : target;
    })
    .filter((l): l is string => !!l)
    .join("\n");
}

function substitute(body: string, vars: string[] | null | undefined): string {
  let out = body;
  (vars ?? []).forEach((v, i) => {
    out = out.split(`{{${v}}}`).join(`[${v}]`);
    out = out.split(`{{${i + 1}}}`).join(`[${v}]`);
  });
  return out;
}

/** Flatten a template into the single text bubble + optional image bubble Instagram allows. */
export function renderTemplatePreview(tpl: PreviewTemplate): DmPreview {
  const notes: string[] = [];
  const parts: string[] = [];

  const body = substitute(tpl.bodyText ?? "", tpl.bodyVariables);
  if (body.trim()) parts.push(body.trim());
  if (tpl.footerText?.trim()) parts.push(tpl.footerText.trim());

  const buttons = Array.isArray(tpl.buttons)
    ? (tpl.buttons as PreviewButton[])
    : [];
  const linkText = renderButtons(buttons);
  if (linkText) parts.push(linkText);

  const joined = parts.join("\n\n");
  const text = stripWhatsappFormatting(joined);

  if (hasWhatsappFormatting(joined)) {
    notes.push(
      "Instagram has no bold or italic — the * and _ markers are removed.",
    );
  }
  if (buttons.length > 0) {
    const dropped =
      buttons.length - (linkText ? linkText.split("\n").length : 0);
    notes.push(
      dropped > 0
        ? "Instagram DMs have no buttons — links are sent as text, and reply buttons are dropped."
        : "Instagram DMs have no buttons — the links are sent as text.",
    );
  }

  // Automations send templates with no variable values, so placeholders ship as literal text.
  if ((tpl.bodyVariables ?? []).length > 0) {
    notes.push(
      "Automations can't fill template variables — they send as literal [name] text.",
    );
  }

  const imageUrl =
    tpl.headerType === "IMAGE" && tpl.headerMediaUrl?.trim()
      ? tpl.headerMediaUrl.trim()
      : undefined;
  if (imageUrl) {
    notes.push("The image sends as a second message, just after the text.");
  }

  return { text, imageUrl, notes };
}

/** A plain SEND_TEXT action still goes through the same stripping. */
export function renderTextPreview(raw: string): DmPreview {
  const text = stripWhatsappFormatting(raw.trim());
  return {
    text,
    notes: hasWhatsappFormatting(raw.trim())
      ? ["Instagram has no bold or italic — the * and _ markers are removed."]
      : [],
  };
}

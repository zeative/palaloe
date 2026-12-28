import type { CRM_CONTACT_VARIABLES } from "@palaloe/contracts";
import type { TWhatsappTemplateComponent } from "$pkg/meta";

/**
 * A CRM template turned into what Meta takes: the components it is reviewed
 * with, the parameters a sent copy fills in, and the text the inbox shows for
 * that copy. Pure, so all of it is tested without a database or Meta.
 */

export type TTemplateParts = {
  headerType: string | null;
  headerText: string | null;
  headerMediaUrl: string | null;
  headerMediaHandle: string | null;
  bodyText: string;
  bodyVariables: string[];
  bodySample: unknown;
  footerText: string | null;
  buttons: unknown;
};

type TButton = {
  type: string;
  text: string;
  url?: string;
  phone_number?: string;
};

const MEDIA_HEADERS = ["IMAGE", "VIDEO", "DOCUMENT"] as const;
const PLACEHOLDER = /\{\{([^}]+)\}\}/g;

export const isMediaHeader = (headerType: string | null) =>
  (MEDIA_HEADERS as readonly string[]).includes(headerType ?? "");

function buttonsOf(value: unknown): TButton[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (b): b is TButton =>
      typeof b === "object" &&
      b !== null &&
      typeof (b as TButton).type === "string" &&
      typeof (b as TButton).text === "string"
  );
}

function samplesOf(value: unknown): Record<string, string> {
  if (typeof value !== "object" || value === null) return {};
  return Object.fromEntries(
    Object.entries(value).filter(
      (entry): entry is [string, string] => typeof entry[1] === "string"
    )
  );
}

/** Meta's rules for a template name: lowercase letters, digits and "_". */
export function toTemplateName(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 512);
}

/**
 * The body with each named variable swapped for its position, which is how
 * Meta numbers them. One pass, so a variable literally named "2" cannot be
 * renumbered twice.
 */
export function positionalBody(
  bodyText: string,
  bodyVariables: string[]
): string {
  const position = new Map(bodyVariables.map((name, i) => [name, i + 1]));
  return bodyText.replace(PLACEHOLDER, (match, name: string) => {
    const index = position.get(name);
    return index ? `{{${index}}}` : match;
  });
}

/** Fills each `{{name}}` with its value; a missing one shows as [name]. */
export function renderBody(
  bodyText: string,
  values: Record<string, string>
): string {
  return bodyText.replace(PLACEHOLDER, (_, name: string) =>
    values[name] ? values[name] : `[${name}]`
  );
}

/** The components a WhatsApp template is submitted for review with. */
export function reviewComponents(
  template: TTemplateParts
): TWhatsappTemplateComponent[] {
  const components: TWhatsappTemplateComponent[] = [];

  if (template.headerType === "TEXT" && template.headerText) {
    components.push({
      type: "HEADER",
      format: "TEXT",
      text: template.headerText,
    });
  } else if (isMediaHeader(template.headerType)) {
    components.push({
      type: "HEADER",
      format: template.headerType,
      example: { header_handle: [template.headerMediaHandle ?? ""] },
    });
  }

  const samples = samplesOf(template.bodySample);
  const body: TWhatsappTemplateComponent = {
    type: "BODY",
    text: positionalBody(template.bodyText, template.bodyVariables),
  };
  if (template.bodyVariables.length > 0) {
    body.example = {
      body_text: [
        template.bodyVariables.map(
          (name, i) => samples[name]?.trim() || `contoh ${i + 1}`
        ),
      ],
    };
  }
  components.push(body);

  if (template.footerText) {
    components.push({ type: "FOOTER", text: template.footerText });
  }

  const buttons = buttonsOf(template.buttons);
  if (buttons.length > 0) {
    components.push({
      type: "BUTTONS",
      buttons: buttons.map((button) =>
        button.type === "URL"
          ? { type: "URL", text: button.text, url: button.url }
          : button.type === "PHONE_NUMBER"
            ? {
                type: "PHONE_NUMBER",
                text: button.text,
                phone_number: button.phone_number,
              }
            : { type: "QUICK_REPLY", text: button.text }
      ),
    });
  }

  return components;
}

/**
 * The parameters one sent copy fills in: the header's media link and each body
 * variable in order. Null with the first variable that has no value, because
 * Meta rejects a template with an empty parameter.
 */
export function sendComponents(
  template: TTemplateParts,
  values: Record<string, string>
):
  | { components: TWhatsappTemplateComponent[]; missing: null }
  | { components: null; missing: string } {
  const components: TWhatsappTemplateComponent[] = [];

  if (isMediaHeader(template.headerType) && template.headerMediaUrl) {
    const kind = (template.headerType as string).toLowerCase();
    components.push({
      type: "header",
      parameters: [{ type: kind, [kind]: { link: template.headerMediaUrl } }],
    });
  }

  if (template.bodyVariables.length > 0) {
    const parameters = [];
    for (const name of template.bodyVariables) {
      const text = values[name]?.trim();
      if (!text) return { components: null, missing: name };
      parameters.push({ type: "text", text });
    }
    components.push({ type: "body", parameters });
  }

  return { components, missing: null };
}

/**
 * How a sent campaign message reads in the inbox. The bracketed markers are
 * the ones Palaloe's chat bubble turns back into a badge, a media header, a
 * footer and buttons (apps/web/src/utils/parse-template-content.ts).
 */
export function inboxText(
  template: TTemplateParts,
  values: Record<string, string>,
  /** Null for one that went to one person only. */
  campaignName: string | null
): string {
  const lines =
    campaignName === null
      ? []
      : [`[📢 BROADCAST: ${campaignName.replace(/[[\]]/g, "")}]`, ""];
  if (isMediaHeader(template.headerType)) {
    lines.push(`[Media Header: ${template.headerType}]`, "");
  } else if (template.headerType === "TEXT" && template.headerText) {
    lines.push(`*${template.headerText}*`, "");
  }
  lines.push(renderBody(template.bodyText, values));
  if (template.footerText) lines.push("", `_${template.footerText}_`);
  const buttons = buttonsOf(template.buttons);
  if (buttons.length > 0) lines.push("");
  for (const button of buttons) {
    const target =
      button.type === "URL"
        ? button.url
        : button.type === "PHONE_NUMBER"
          ? button.phone_number
          : "";
    lines.push(
      `[ Button: ${button.type} | ${button.text}${target ? ` | ${target}` : ""} ]`
    );
  }
  return lines.join("\n");
}

/** Contact fields a campaign can put in a variable. */
export type TVariableContact = {
  name: string;
  email: string | null;
  noWhatsapp: string | null;
};

const CONTACT_FIELD: Record<
  (typeof CRM_CONTACT_VARIABLES)[number],
  (contact: TVariableContact) => string
> = {
  "{{contact.name}}": (contact) => contact.name,
  "{{contact.email}}": (contact) => contact.email ?? "",
  "{{contact.noWhatsapp}}": (contact) => contact.noWhatsapp ?? "",
};

/**
 * Each variable's value for one contact: a contact field when the mapping
 * names one, else the mapping's own text.
 */
export function resolveVariables(
  mapping: Record<string, string>,
  contact: TVariableContact
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(mapping).map(([name, source]) => {
      const field = CONTACT_FIELD[source as keyof typeof CONTACT_FIELD];
      return [name, field ? field(contact) : source];
    })
  );
}

/**
 * An Instagram campaign message: Instagram has no templates, so the body goes
 * as plain text, with the footer and each link or number button under it.
 */
export function instagramText(
  template: TTemplateParts,
  values: Record<string, string>
): string {
  const lines = [renderBody(template.bodyText, values)];
  if (template.footerText) lines.push("", template.footerText);
  const links = buttonsOf(template.buttons).filter(
    (button) => button.url || button.phone_number
  );
  if (links.length > 0) lines.push("");
  for (const button of links) {
    lines.push(`${button.text}: ${button.url ?? button.phone_number}`);
  }
  return lines.join("\n");
}

/** What Instagram calls each header kind when sent as an attachment. */
export const INSTAGRAM_ATTACHMENT = {
  IMAGE: "image",
  VIDEO: "video",
  DOCUMENT: "file",
} as const;

import type { TSendChannel } from "@/components/campaigns/shared";
import type { TStatusShape, TStatusTone } from "@/components/status";
import { getError } from "@/utils/api";

export type TemplateStatus =
  "DRAFT" | "PENDING" | "APPROVED" | "REJECTED" | "PAUSED" | "DISABLED";
export type HeaderType = "NONE" | "TEXT" | "IMAGE" | "VIDEO" | "DOCUMENT";

export interface TemplateButton {
  type: "QUICK_REPLY" | "URL" | "PHONE_NUMBER";
  text: string;
  url?: string;
  phone_number?: string;
}

export type Template = {
  id: string;
  name: string;
  displayName: string;
  category: string;
  language: string;
  status: string;
  headerType?: string | null;
  headerText?: string | null;
  headerMediaUrl?: string | null;
  headerMediaHandle?: string | null;
  bodyText: string;
  bodyVariables?: string[];
  bodySample?: Record<string, string> | null;
  footerText?: string | null;
  buttons?: TemplateButton[] | null;
  metaTemplateId?: string | null;
  metaRejectionReason?: string | null;
  channelId?: string | null;
  channel?: { id: string; name: string; type: string } | null;
  createdBy?: { id: string; fullName: string } | null;
  createdAt?: string;
  updatedAt?: string;
  _count?: { broadcasts: number };
};

// Mutation responses come wrapped as { content } or bare, depending on the endpoint.
export type ApiResult<T> = ({ content?: T } & Partial<T>) | undefined;
export const unwrap = <T>(res: ApiResult<T>): Partial<T> | undefined =>
  res?.content ?? res;

/** Meta's review. Instagram has none: its templates can be used at once. */
export const TEMPLATE_STATUS: Record<
  TemplateStatus,
  { label: string; shape: TStatusShape; tone?: TStatusTone }
> = {
  DRAFT: { label: "Draft", shape: "draft" },
  PENDING: { label: "In review", shape: "waiting", tone: "warning" },
  APPROVED: { label: "Approved", shape: "done" },
  REJECTED: { label: "Rejected", shape: "failed" },
  PAUSED: { label: "Paused by Meta", shape: "paused" },
  DISABLED: { label: "Disabled by Meta", shape: "off" },
};
export const STATUS_ORDER = Object.keys(TEMPLATE_STATUS) as TemplateStatus[];

export const CATEGORY_LABEL: Record<string, string> = {
  MARKETING: "Marketing",
  UTILITY: "Utility",
  AUTHENTICATION: "Authentication",
};
export const LANGUAGE_LABEL: Record<string, string> = {
  id: "Indonesian",
  en: "English",
};

export const BUTTON_META: Record<
  TemplateButton["type"],
  { label: string; icon: string }
> = {
  QUICK_REPLY: { label: "Quick reply", icon: "solar:reply-linear" },
  URL: { label: "Link", icon: "solar:square-share-line-linear" },
  PHONE_NUMBER: { label: "Call", icon: "solar:phone-rounded-linear" },
};

/** What can stand above the text. Instagram sends no titles or documents. */
export const HEADER_OPTIONS: {
  value: HeaderType;
  label: string;
  icon: string;
  on: TSendChannel[];
}[] = [
  {
    value: "NONE",
    label: "None",
    icon: "solar:minus-linear",
    on: ["whatsapp", "instagram"],
  },
  {
    value: "TEXT",
    label: "Title",
    icon: "solar:text-format-linear",
    on: ["whatsapp"],
  },
  {
    value: "IMAGE",
    label: "Image",
    icon: "solar:gallery-linear",
    on: ["whatsapp", "instagram"],
  },
  {
    value: "VIDEO",
    label: "Video",
    icon: "solar:videocamera-linear",
    on: ["whatsapp", "instagram"],
  },
  {
    value: "DOCUMENT",
    label: "PDF",
    icon: "solar:document-text-linear",
    on: ["whatsapp"],
  },
];
export const isMedia = (type?: string | null) =>
  type === "IMAGE" || type === "VIDEO" || type === "DOCUMENT";

export const statusOf = (status?: string) =>
  TEMPLATE_STATUS[status as TemplateStatus] ?? TEMPLATE_STATUS.DRAFT;

/** On Instagram always; on WhatsApp only before Meta has it, or turned it down. */
export const isEditable = (channel: TSendChannel, status?: string) =>
  channel === "instagram" || status === "DRAFT" || status === "REJECTED";
export const canSubmit = (channel: TSendChannel, status?: string) =>
  channel === "whatsapp" && (status === "DRAFT" || status === "REJECTED");
export const canSync = (channel: TSendChannel, status?: string) =>
  channel === "whatsapp" && status === "PENDING";

export function errorMessage(e: unknown, fallback: string) {
  const msg = getError(e).message;
  if (msg && msg !== "Something went wrong") return msg;
  return (e as Error)?.message || fallback;
}

export function fileNameOf(url?: string | null) {
  const name = url?.split("/").pop() ?? "";
  try {
    return decodeURIComponent(name);
  } catch {
    return name;
  }
}

export const fillSamples = (
  body: string,
  samples: Record<string, string> = {},
) =>
  body.replace(
    /\{\{([^}]+)\}\}/g,
    (_match, key: string) => samples[key]?.trim() || `[${key}]`,
  );

// Instagram shows plain text, so paired WhatsApp markers read as literal characters.
const hasWhatsappFormatting = (text: string) =>
  /([*_~`])\S(?:[^\n]*?\S)?\1/.test(text);

/** Where an Instagram DM differs from what was written, so nobody is surprised. */
export const instagramNotes = (body?: string | null) =>
  body && hasWhatsappFormatting(body)
    ? ["Instagram has no bold or italic: * and _ show as typed."]
    : [];

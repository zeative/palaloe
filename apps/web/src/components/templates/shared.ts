import { isReviewed } from "@palaloe/contracts";
import type { TSendChannel } from "@/components/campaigns/shared";
import type { TStatusShape, TStatusTone } from "@/components/status";
import { inWords, t } from "@/i18n";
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
  channel?: {
    id: string;
    name: string;
    type: string;
    externalChannelId: string;
  } | null;
  createdBy?: { id: string; fullName: string } | null;
  createdAt?: string;
  updatedAt?: string;
  _count?: { broadcasts: number };
};

// Mutation responses come wrapped as { content } or bare, depending on the endpoint.
export type ApiResult<T> = ({ content?: T } & Partial<T>) | undefined;
export const unwrap = <T>(res: ApiResult<T>): Partial<T> | undefined =>
  res?.content ?? res;

/** Meta's review, for WhatsApp through Meta: any other can be used at once. */
export const TEMPLATE_STATUS = inWords(
  (): Record<
    TemplateStatus,
    { label: string; shape: TStatusShape; tone?: TStatusTone }
  > => ({
    DRAFT: { label: t("Draft"), shape: "draft" },
    PENDING: { label: t("In review"), shape: "waiting", tone: "warning" },
    APPROVED: { label: t("Approved"), shape: "done" },
    REJECTED: { label: t("Rejected"), shape: "failed" },
    PAUSED: { label: t("Paused by Meta"), shape: "paused" },
    DISABLED: { label: t("Disabled by Meta"), shape: "off" },
  }),
);
export const STATUS_ORDER = inWords(
  () => Object.keys(TEMPLATE_STATUS()) as TemplateStatus[],
);

export const CATEGORY_LABEL = inWords((): Record<string, string> => ({
  MARKETING: t("Marketing"),
  UTILITY: t("Utility"),
  AUTHENTICATION: t("Authentication"),
}));
export const LANGUAGE_LABEL = inWords((): Record<string, string> => ({
  id: t("Indonesian"),
  en: t("English"),
}));

export const BUTTON_META = inWords(
  (): Record<TemplateButton["type"], { label: string; icon: string }> => ({
    QUICK_REPLY: { label: t("Quick reply"), icon: "solar:reply-linear" },
    URL: { label: t("Link"), icon: "solar:square-share-line-linear" },
    PHONE_NUMBER: { label: t("Call"), icon: "solar:phone-rounded-linear" },
  }),
);

/** What can stand above the text. Instagram sends no titles or documents. */
export const HEADER_OPTIONS = inWords(
  (): {
    value: HeaderType;
    label: string;
    icon: string;
    on: TSendChannel[];
  }[] => [
    {
      value: "NONE",
      label: t("None"),
      icon: "solar:minus-linear",
      on: ["whatsapp", "instagram"],
    },
    {
      value: "TEXT",
      label: t("Title"),
      icon: "solar:text-format-linear",
      on: ["whatsapp"],
    },
    {
      value: "IMAGE",
      label: t("Image"),
      icon: "solar:gallery-linear",
      on: ["whatsapp", "instagram"],
    },
    {
      value: "VIDEO",
      label: t("Video"),
      icon: "solar:videocamera-linear",
      on: ["whatsapp", "instagram"],
    },
    {
      value: "DOCUMENT",
      label: t("PDF"),
      icon: "solar:document-text-linear",
      on: ["whatsapp"],
    },
  ],
);
export const isMedia = (type?: string | null) =>
  type === "IMAGE" || type === "VIDEO" || type === "DOCUMENT";

export const statusOf = (status?: string) =>
  TEMPLATE_STATUS()[status as TemplateStatus] ?? TEMPLATE_STATUS().DRAFT;

type Reviewed = Pick<Template, "status" | "channel">;
/** Whether Meta has a say in it. */
export const goesToMeta = ({ channel }: Pick<Template, "channel">) =>
  !!channel && isReviewed(channel);
const isOurs = ({ status }: Reviewed) =>
  status === "DRAFT" || status === "REJECTED";
/** Always, but for what Meta has and has not turned down. */
export const isEditable = (one: Reviewed) => !goesToMeta(one) || isOurs(one);
export const canSubmit = (one: Reviewed) => goesToMeta(one) && isOurs(one);
export const canSync = (one: Reviewed) =>
  goesToMeta(one) && one.status === "PENDING";
/** Whether a campaign can go out with it. */
export const isUsable = (one: Reviewed) =>
  !goesToMeta(one) || one.status === "APPROVED";

export function errorMessage(e: unknown, fallback: string) {
  const msg = getError(e).message;
  if (msg && msg !== t("Something went wrong")) return msg;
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
    ? [t("Instagram has no bold or italic: * and _ show as typed.")]
    : [];

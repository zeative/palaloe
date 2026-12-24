"use client";

import { Icon } from "@iconify/react";
import { useState, type ReactNode } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { getError } from "@/utils/api";
import { cn } from "@/utils/classname";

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
export const unwrap = <T,>(res: ApiResult<T>): Partial<T> | undefined =>
  res?.content ?? res;

export const TEMPLATE_STATUS: Record<
  TemplateStatus,
  { label: string; icon: string; tone: string; hint: string }
> = {
  DRAFT: {
    label: "Draft",
    icon: "lucide:pencil-line",
    tone: "bg-muted text-muted-foreground",
    hint: "Not sent to Meta yet. Submit it for review before using it in a campaign.",
  },
  PENDING: {
    label: "In review",
    icon: "lucide:clock",
    tone: "bg-warning/10 text-warning",
    hint: "Meta is reviewing this template. It usually takes a few minutes, sometimes up to 24 hours.",
  },
  APPROVED: {
    label: "Approved",
    icon: "lucide:circle-check",
    tone: "bg-success/10 text-success",
    hint: "Approved by Meta and ready to use in WhatsApp campaigns.",
  },
  REJECTED: {
    label: "Rejected",
    icon: "lucide:circle-x",
    tone: "bg-destructive/10 text-destructive",
    hint: "Meta rejected this template. Edit it and submit again.",
  },
  PAUSED: {
    label: "Paused",
    icon: "lucide:circle-pause",
    tone: "bg-warning/10 text-warning",
    hint: "Meta paused this template because of low quality feedback. It can't be sent for now.",
  },
  DISABLED: {
    label: "Disabled",
    icon: "lucide:ban",
    tone: "bg-muted text-muted-foreground",
    hint: "Meta disabled this template. It can no longer be sent.",
  },
};

export const STATUS_ORDER: TemplateStatus[] = [
  "DRAFT",
  "PENDING",
  "APPROVED",
  "REJECTED",
  "PAUSED",
  "DISABLED",
];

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
  QUICK_REPLY: { label: "Quick reply", icon: "lucide:reply" },
  URL: { label: "Visit website", icon: "lucide:external-link" },
  PHONE_NUMBER: { label: "Call phone", icon: "lucide:phone" },
};

export const MEDIA_HEADERS: HeaderType[] = ["IMAGE", "VIDEO", "DOCUMENT"];

export const statusOf = (s?: string) =>
  TEMPLATE_STATUS[(s as TemplateStatus) ?? "DRAFT"] ?? TEMPLATE_STATUS.DRAFT;
export const isEditable = (s?: string) => s === "DRAFT" || s === "REJECTED";
export const canSubmit = isEditable;
export const canSync = (s?: string) => s === "PENDING";

export function formatWib(iso?: string | null, withTime = false) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-GB", {
    timeZone: "Asia/Jakarta",
    day: "numeric",
    month: "short",
    year: "numeric",
    ...(withTime ? { hour: "2-digit", minute: "2-digit", hour12: false } : {}),
  });
}

export function errorMessage(e: unknown, fallback: string) {
  const msg = getError(e).message;
  if (msg && msg !== "Something went wrong") return msg;
  const data = (e as { response?: { data?: { error?: string } } })?.response
    ?.data;
  return data?.error || (e as Error)?.message || fallback;
}

export function StatusBadge({
  status,
  className,
}: {
  status?: string;
  className?: string;
}) {
  const s = statusOf(status);
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium",
        s.tone,
        className,
      )}
    >
      <Icon icon={s.icon} className="size-3" aria-hidden />
      {s.label}
    </span>
  );
}

export function fillSamples(
  body: string,
  samples: Record<string, string> = {},
) {
  return body.replace(
    /\{\{([^}]+)\}\}/g,
    (_m, key: string) => samples[key]?.trim() || `[${key}]`,
  );
}

const MEDIA_ICON: Record<string, string> = {
  IMAGE: "lucide:image",
  VIDEO: "lucide:video",
  DOCUMENT: "lucide:file-text",
};

function MediaHeader({ type, url }: { type: string; url?: string }) {
  const [failed, setFailed] = useState<string | null>(null);
  const broken = !!url && failed === url;

  // Fixed box from the first render so the bubble never jumps when media lands.
  return (
    <div className="flex aspect-video w-full items-center justify-center overflow-hidden bg-black/5 dark:bg-white/5">
      {url && !broken && type === "IMAGE" ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={url}
          alt="Header media"
          className="size-full object-cover"
          onError={() => setFailed(url)}
        />
      ) : url && !broken && type === "VIDEO" ? (
        <video
          src={url}
          controls
          className="size-full object-cover"
          onError={() => setFailed(url)}
        />
      ) : url && type === "DOCUMENT" ? (
        <div className="flex max-w-full flex-col items-center gap-1.5 px-4 text-center">
          <Icon
            icon="lucide:file-text"
            className="size-8 text-[#128C7E]"
            aria-hidden
          />
          <span className="text-foreground/80 max-w-full truncate text-xs font-medium">
            {decodeURIComponent(url.split("/").pop() || "Document")}
          </span>
        </div>
      ) : (
        <div className="text-muted-foreground flex flex-col items-center gap-1">
          <Icon
            icon={MEDIA_ICON[type] ?? "lucide:file"}
            className="size-8"
            aria-hidden
          />
          <span className="text-[11px]">
            {broken ? "Media couldn't load" : `No ${type.toLowerCase()} yet`}
          </span>
        </div>
      )}
    </div>
  );
}

type PreviewProps = {
  headerType?: string | null;
  headerText?: string | null;
  headerMediaUrl?: string | null;
  body?: string | null;
  footer?: string | null;
  buttons?: TemplateButton[];
};

// Approximates how WhatsApp renders the template; the recipient's app has the final say.
export function MessagePreview({
  headerType,
  headerText,
  headerMediaUrl,
  body,
  footer,
  buttons = [],
}: PreviewProps) {
  const visibleButtons = buttons.filter((b) => b.text?.trim());
  const type = headerType || "NONE";

  return (
    <div className="rounded-lg bg-[#EFEAE2] p-4">
      <div className="text-foreground max-w-[300px] overflow-hidden rounded-lg rounded-tl-none bg-white shadow-sm">
        {MEDIA_HEADERS.includes(type as HeaderType) ? (
          <div className="p-1 pb-0">
            <div className="overflow-hidden rounded-md">
              <MediaHeader type={type} url={headerMediaUrl || undefined} />
            </div>
          </div>
        ) : null}
        <div className="flex flex-col gap-1 px-3 pt-2 pb-2">
          {type === "TEXT" && headerText?.trim() ? (
            <p className="text-sm leading-snug font-semibold">{headerText}</p>
          ) : null}
          {body?.trim() ? (
            <p className="text-sm leading-relaxed wrap-break-word whitespace-pre-wrap">
              {body}
            </p>
          ) : (
            <p className="text-muted-foreground text-sm italic">
              Your message body appears here.
            </p>
          )}
          {footer?.trim() ? (
            <p className="text-muted-foreground text-xs">{footer}</p>
          ) : null}
        </div>
        {visibleButtons.length > 0 ? (
          <div className="divide-border border-border flex flex-col divide-y border-t">
            {visibleButtons.map((btn, i) => (
              <span
                key={i}
                className="flex items-center justify-center gap-1.5 px-3 py-2 text-sm font-medium text-[#008069]"
              >
                <Icon
                  icon={BUTTON_META[btn.type]?.icon ?? "lucide:reply"}
                  className="size-3.5"
                  aria-hidden
                />
                <span className="truncate">{btn.text}</span>
              </span>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function PreviewCard({
  children,
  note,
}: {
  children: ReactNode;
  note?: ReactNode;
}) {
  return (
    <section className="bg-card flex flex-col rounded-xl border shadow-sm">
      <header className="flex items-center justify-between gap-3 border-b px-5 py-4">
        <div className="flex flex-col gap-0.5">
          <h2 className="text-sm font-semibold tracking-tight">Preview</h2>
          <p className="text-muted-foreground text-xs">
            How customers see it in WhatsApp
          </p>
        </div>
        <Icon
          icon="logos:whatsapp-icon"
          className="size-4 shrink-0"
          aria-label="WhatsApp"
        />
      </header>
      <div className="flex flex-col gap-3 p-5">
        {children}
        {note}
      </div>
    </section>
  );
}

export function SectionSkeleton({
  rows = 3,
  className,
}: {
  rows?: number;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "bg-card flex flex-col rounded-xl border shadow-sm",
        className,
      )}
    >
      <div className="flex flex-col gap-1.5 border-b px-5 py-4">
        <Skeleton className="h-4 w-28" />
        <Skeleton className="h-3 w-48" />
      </div>
      <div className="flex flex-col gap-4 p-5">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="flex flex-col gap-2">
            <Skeleton className="h-3.5 w-24" />
            <Skeleton className="h-9 w-full" />
          </div>
        ))}
      </div>
    </div>
  );
}

// Same two-column frame as the form and detail pages, so the swap to real content doesn't shift.
export function TemplatePageSkeleton({ sections = 3 }: { sections?: number }) {
  return (
    <div
      className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_360px]"
      aria-busy="true"
    >
      <div className="flex flex-col gap-6">
        {Array.from({ length: sections }).map((_, i) => (
          <SectionSkeleton key={i} rows={i === 0 ? 3 : 2} />
        ))}
      </div>
      <div className="bg-card flex flex-col rounded-xl border shadow-sm">
        <div className="flex flex-col gap-1.5 border-b px-5 py-4">
          <Skeleton className="h-4 w-20" />
          <Skeleton className="h-3 w-44" />
        </div>
        <div className="p-5">
          <Skeleton className="h-64 w-full rounded-lg" />
        </div>
      </div>
    </div>
  );
}

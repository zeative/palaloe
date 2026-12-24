"use client";

import { Icon } from "@iconify/react";
import { useState, type ReactNode } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { getError } from "@/utils/api";
import { cn } from "@/utils/classname";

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

export const BUTTON_META: Record<
  TemplateButton["type"],
  { label: string; icon: string }
> = {
  QUICK_REPLY: { label: "Quick reply", icon: "lucide:reply" },
  URL: { label: "Visit website", icon: "lucide:external-link" },
  PHONE_NUMBER: { label: "Call phone", icon: "lucide:phone" },
};

// Instagram DMs carry an image or a video, never a text title or a document.
export const MEDIA_HEADERS: HeaderType[] = ["IMAGE", "VIDEO"];

export const isInstagramTemplate = (t: Template) =>
  !t.channel?.type || t.channel.type === "INSTAGRAM";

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

export const fileNameOf = (url?: string | null) => {
  if (!url) return "";
  try {
    return decodeURIComponent(url.split("/").pop() || "");
  } catch {
    return url.split("/").pop() || "";
  }
};

// Instagram templates skip Meta review, so every one is usable; the stored status is a WhatsApp leftover.
export function ReadyBadge({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "bg-success/10 text-success inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium",
        className,
      )}
    >
      <Icon icon="lucide:circle-check" className="size-3" aria-hidden />
      Ready to use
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

// Instagram shows plain text, so paired WhatsApp markers read as literal characters.
const hasWhatsappFormatting = (s: string) =>
  /([*_~`])\S(?:[^\n]*?\S)?\1/.test(s);

// Where an Instagram DM differs from the template, so nobody is surprised after sending.
export function deliveryNotes({
  body,
  headerType,
  buttons = [],
  hasVariables,
}: {
  body?: string | null;
  headerType?: string | null;
  buttons?: TemplateButton[];
  hasVariables?: boolean;
}) {
  const notes: string[] = [];
  if (buttons.some((b) => b.text?.trim())) {
    notes.push(
      "Instagram DMs have no buttons. Automations send link and phone buttons as text and drop quick replies; campaigns leave all buttons out.",
    );
  }
  if (headerType === "VIDEO")
    notes.push(
      "Only campaigns send the video. Automations send the text alone.",
    );
  if (body && hasWhatsappFormatting(body))
    notes.push(
      "Instagram has no bold or italic. Automations remove the * and _ markers.",
    );
  if (hasVariables)
    notes.push(
      "Campaigns fill variables per customer. Automations send them as literal [name] text.",
    );
  return notes;
}

function MediaBubble({ type, url }: { type: string; url?: string }) {
  const [failed, setFailed] = useState<string | null>(null);
  const broken = !!url && failed === url;

  // Fixed box from the first render so the thread never jumps when media lands.
  return (
    <div className="bg-muted flex aspect-4/5 w-44 items-center justify-center overflow-hidden rounded-[18px]">
      {url && !broken && type === "IMAGE" ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={url}
          alt="Template media"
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
      ) : (
        <div className="text-muted-foreground flex flex-col items-center gap-1 px-3 text-center">
          <Icon
            icon={type === "VIDEO" ? "lucide:video" : "lucide:image"}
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
  accountName?: string | null;
  headerType?: string | null;
  headerMediaUrl?: string | null;
  body?: string | null;
  footer?: string | null;
};

// Approximates the thread the customer sees in Instagram; their app has the final say.
export function MessagePreview({
  accountName,
  headerType,
  headerMediaUrl,
  body,
  footer,
}: PreviewProps) {
  const type = headerType || "NONE";
  const initial = (accountName?.trim()[0] || "B").toUpperCase();
  const text = [body?.trim(), footer?.trim()].filter(Boolean).join("\n\n");

  return (
    <div className="text-foreground flex flex-col overflow-hidden rounded-lg border bg-white dark:bg-black">
      <div className="border-border flex items-center gap-2.5 border-b px-3 py-2.5">
        <span
          className="flex size-7 shrink-0 items-center justify-center rounded-full bg-linear-to-tr from-[#FEDA75] via-[#D62976] to-[#4F5BD5] text-xs font-semibold text-white"
          aria-hidden
        >
          {initial}
        </span>
        <span className="truncate text-sm font-semibold">
          {accountName || "Your Instagram account"}
        </span>
      </div>
      <div className="flex min-h-56 flex-col justify-end gap-1 px-3 py-4">
        {MEDIA_HEADERS.includes(type as HeaderType) ? (
          <div className="flex items-end gap-2">
            <span className="size-6 shrink-0" aria-hidden />
            <MediaBubble type={type} url={headerMediaUrl || undefined} />
          </div>
        ) : null}
        <div className="flex items-end gap-2">
          <span
            className="flex size-6 shrink-0 items-center justify-center rounded-full bg-linear-to-tr from-[#FEDA75] via-[#D62976] to-[#4F5BD5] text-[10px] font-semibold text-white"
            aria-hidden
          >
            {initial}
          </span>
          {text ? (
            <p className="max-w-[240px] rounded-[22px] bg-[#EFEFEF] px-3.5 py-2 text-sm leading-snug wrap-break-word whitespace-pre-wrap dark:bg-[#262626]">
              {text}
            </p>
          ) : (
            <p className="text-muted-foreground max-w-[240px] rounded-[22px] bg-[#EFEFEF] px-3.5 py-2 text-sm italic dark:bg-[#262626]">
              Your message appears here.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

export function PreviewCard({
  children,
  notes = [],
}: {
  children: ReactNode;
  notes?: ReactNode[];
}) {
  return (
    <section className="bg-card flex flex-col rounded-xl border shadow-sm">
      <header className="flex items-center justify-between gap-3 border-b px-5 py-4">
        <div className="flex flex-col gap-0.5">
          <h2 className="text-sm font-semibold tracking-tight">Preview</h2>
          <p className="text-muted-foreground text-xs">
            How customers see it in Instagram DMs
          </p>
        </div>
        <Icon
          icon="brand:instagram"
          className="size-4 shrink-0"
          aria-label="Instagram"
        />
      </header>
      <div className="flex flex-col gap-3 p-5">
        {children}
        {notes.length > 0 ? (
          <ul className="flex flex-col gap-1.5">
            {notes.map((n, i) => (
              <li
                key={i}
                className="text-muted-foreground flex gap-1.5 text-xs"
              >
                <Icon
                  icon="lucide:info"
                  className="mt-px size-3.5 shrink-0"
                  aria-hidden
                />
                <span>{n}</span>
              </li>
            ))}
          </ul>
        ) : null}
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

"use client";

import { Icon } from "@/components/icon";
import { t } from "@/i18n";
import type { TSnippetAttachment } from "@/services/snippet/types";
import { cn } from "@/utils/classname";
import { mediaSrc } from "@/utils/media-url";
import { formatBytes } from "./channel-meta";

// Thumbnails for images, a file tile for documents; `onRemove` turns on the × button.
export function SnippetAttachments({
  attachments,
  onRemove,
  size = "md",
  className,
}: {
  attachments: TSnippetAttachment[];
  onRemove?: (index: number) => void;
  size?: "sm" | "md";
  className?: string;
}) {
  if (attachments.length === 0) return null;
  const box = size === "sm" ? "size-14" : "size-20";

  return (
    <ul className={cn("flex flex-wrap gap-2", className)}>
      {attachments.map((a, i) => (
        <li
          key={`${a.url}-${i}`}
          className={cn("bg-card relative shrink-0 rounded-lg border", box)}
          title={`${a.name} · ${formatBytes(a.size)}`}
        >
          <a
            href={mediaSrc(a.url) ?? undefined}
            target="_blank"
            rel="noreferrer"
            className="block h-full w-full overflow-hidden rounded-[7px]"
          >
            {a.type === "image" ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={mediaSrc(a.url) ?? undefined}
                alt={a.name}
                className="h-full w-full object-cover"
              />
            ) : (
              <span className="bg-sidebar flex size-full flex-col items-center justify-center gap-1 p-1.5">
                <Icon
                  icon="solar:document-text-linear"
                  className="text-muted-foreground size-5"
                  aria-hidden
                />
                <span className="text-muted-foreground w-full truncate text-center text-[10px] leading-tight">
                  {a.name}
                </span>
              </span>
            )}
          </a>
          {onRemove ? (
            <button
              type="button"
              onClick={() => onRemove(i)}
              className="bg-background text-muted-foreground hover:text-destructive shadow-elevated absolute -top-1.5 -right-1.5 grid size-5 place-items-center rounded-full transition-colors"
              aria-label={t("Remove {name}", { name: a.name })}
            >
              <Icon icon="solar:close-linear" className="size-3" aria-hidden />
            </button>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

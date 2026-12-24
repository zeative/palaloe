"use client";

import { Icon } from "@iconify/react";
import type { TSnippetAttachment } from "@/services/snippet/types";
import { cn } from "@/utils/classname";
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
  const box = size === "sm" ? "h-16 w-16" : "h-24 w-24";

  return (
    <ul className={cn("flex flex-wrap gap-2", className)}>
      {attachments.map((a, i) => (
        <li
          key={`${a.url}-${i}`}
          className={cn(
            "border-border bg-card relative shrink-0 rounded-xl border shadow-sm",
            box,
          )}
          title={`${a.name} · ${formatBytes(a.size)}`}
        >
          <a
            href={a.url}
            target="_blank"
            rel="noreferrer"
            className="block h-full w-full overflow-hidden rounded-xl"
          >
            {a.type === "image" ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={a.url}
                alt={a.name}
                className="h-full w-full object-cover"
              />
            ) : (
              <span className="bg-primary/5 flex h-full w-full flex-col items-center justify-center p-1.5">
                <span className="bg-primary/10 text-primary mb-1 flex size-7 items-center justify-center rounded-lg">
                  <Icon
                    icon="lucide:file-text"
                    className="size-4"
                    aria-hidden
                  />
                </span>
                <span className="text-foreground w-full truncate px-0.5 text-center text-[9px] leading-tight font-semibold">
                  {a.name}
                </span>
                <span className="text-muted-foreground mt-0.5 text-[8px] font-bold uppercase">
                  {a.name.split(".").pop() || "FILE"}
                </span>
              </span>
            )}
          </a>
          {onRemove ? (
            <button
              type="button"
              onClick={() => onRemove(i)}
              className="border-border bg-background text-muted-foreground hover:bg-destructive hover:text-destructive-foreground absolute -top-2 -right-2 flex size-6 items-center justify-center rounded-full border shadow-sm transition-colors"
              aria-label={`Remove ${a.name}`}
            >
              <Icon icon="lucide:x" className="size-3.5" aria-hidden />
            </button>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

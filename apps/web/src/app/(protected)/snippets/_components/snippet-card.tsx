"use client";

import { Icon } from "@iconify/react";
import { SNIPPET_CHANNEL_META } from "@/components/snippets/channel-meta";
import { SnippetAttachments } from "@/components/snippets/snippet-attachments";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { TSnippet } from "@/services/snippet/types";

export function SnippetCard({
  snippet,
  onEdit,
  onDelete,
}: {
  snippet: TSnippet;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const channel = SNIPPET_CHANNEL_META[snippet.channel];

  return (
    <article
      onClick={onEdit}
      onKeyDown={(e) => {
        if (
          e.target === e.currentTarget &&
          (e.key === "Enter" || e.key === " ")
        ) {
          e.preventDefault();
          onEdit();
        }
      }}
      tabIndex={0}
      aria-label={`Edit snippet /${snippet.shortcut}`}
      className="bg-card hover:border-primary/40 focus-visible:border-primary flex min-w-0 cursor-pointer flex-col gap-3 rounded-xl border p-4 shadow-sm transition-colors focus-visible:outline-none"
    >
      <header className="flex items-start gap-2">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="text-primary truncate text-sm font-semibold">
            /{snippet.shortcut}
          </span>
          <span className="text-foreground truncate text-sm font-medium">
            {snippet.title}
          </span>
        </div>
        <span
          className="border-border bg-muted text-muted-foreground inline-flex shrink-0 items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-medium"
          title={`Channel: ${channel.label}`}
        >
          <Icon icon={channel.icon} className="size-3" aria-hidden />
          {snippet.channel === "ALL" ? "All" : channel.label}
        </span>
        <div
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => e.stopPropagation()}
        >
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="xs"
                className="size-7 p-0"
                aria-label={`More actions for /${snippet.shortcut}`}
              >
                <Icon icon="lucide:ellipsis" className="size-4" aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-40">
              <DropdownMenuItem onSelect={onEdit}>
                <Icon icon="lucide:pencil" className="size-4" aria-hidden />
                Edit
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                className="text-destructive focus:text-destructive"
                onSelect={onDelete}
              >
                <Icon icon="lucide:trash-2" className="size-4" aria-hidden />
                Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>

      {snippet.content ? (
        <p className="text-muted-foreground line-clamp-3 text-sm break-words whitespace-pre-line">
          {snippet.content}
        </p>
      ) : (
        <p className="text-muted-foreground text-sm italic">Attachments only</p>
      )}

      {snippet.attachments.length > 0 ? (
        <div onClick={(e) => e.stopPropagation()}>
          <SnippetAttachments attachments={snippet.attachments} size="sm" />
        </div>
      ) : null}
    </article>
  );
}

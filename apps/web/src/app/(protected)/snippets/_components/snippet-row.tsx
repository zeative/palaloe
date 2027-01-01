"use client";

import { Icon } from "@/components/icon";
import { RowMenu } from "@/components/list";
import { SNIPPET_CHANNEL_META } from "@/components/snippets/channel-meta";
import {
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { WithVariables } from "@/components/variables";
import { t, tn } from "@/i18n";
import type { TSnippet } from "@/services/snippet/types";

/** What is typed, and what comes out of it. */
export function SnippetRow({
  snippet,
  onEdit,
  onDelete,
}: {
  snippet: TSnippet;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const channel = SNIPPET_CHANNEL_META()[snippet.channel];
  const files = snippet.attachments.length;
  return (
    <li className="group/row hover:bg-accent/35 relative -mx-3 flex gap-x-6 gap-y-2 rounded-2xl px-3 py-3 transition-colors duration-(--duration-fast) max-sm:flex-col">
      <div className="w-36 shrink-0 pt-1.5 max-sm:w-auto max-sm:pt-0">
        <button
          type="button"
          onClick={onEdit}
          className="font-display block max-w-full truncate text-base leading-6 font-bold tracking-[-0.02em] after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-[color-mix(in_srgb,var(--ring)_50%,transparent)]"
        >
          <span className="text-brand-text/70 mr-0.5">/</span>
          {snippet.shortcut}
        </button>
        <span className="text-subtle-foreground mt-0.5 flex items-center gap-1.5 text-xs">
          {snippet.channel === "ALL" ? null : (
            <Icon
              icon={channel.icon}
              className="size-3.5 shrink-0"
              aria-label={t("Only on {name}", { name: channel.label })}
            />
          )}
          <span className="truncate">{snippet.title}</span>
        </span>
      </div>
      <div className="flex min-w-0 flex-1 flex-col items-start gap-1.5">
        {snippet.content ? (
          <p className="bg-muted line-clamp-4 max-w-full rounded-2xl rounded-tl-md px-3.5 py-2 text-sm wrap-break-word whitespace-pre-line">
            <WithVariables text={snippet.content} />
          </p>
        ) : null}
        {files > 0 ? (
          <span className="text-subtle-foreground flex items-center gap-1 pl-1 text-xs">
            <Icon
              icon="solar:paperclip-linear"
              className="size-3.5"
              aria-hidden
            />
            {tn(files, "{n} file", "{n} files")}
          </span>
        ) : null}
      </div>
      <span className="relative z-10 pt-1 max-sm:absolute max-sm:top-2 max-sm:right-2 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-focus-within/row:opacity-100 [@media(hover:hover)]:group-hover/row:opacity-100">
        <RowMenu
          label={t("More actions for /{shortcut}", {
            shortcut: snippet.shortcut,
          })}
        >
          <DropdownMenuItem onSelect={onEdit}>
            <Icon icon="solar:pen-linear" className="size-4" aria-hidden />
            {t("Edit")}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            className="text-destructive focus:text-destructive"
            onSelect={onDelete}
          >
            <Icon
              icon="solar:trash-bin-minimalistic-linear"
              className="size-4"
              aria-hidden
            />
            {t("Delete")}
          </DropdownMenuItem>
        </RowMenu>
      </span>
    </li>
  );
}

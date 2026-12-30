import { inWords, t } from "@/i18n";
import type { TSnippetChannel } from "@/services/snippet/types";

export const SNIPPET_KEY = ["snippets"] as const;

export const SNIPPET_CHANNEL_META = inWords(
  (): Record<TSnippetChannel, { label: string; icon: string }> => ({
    ALL: { label: t("All channels"), icon: "solar:layers-minimalistic-linear" },
    WHATSAPP: { label: "WhatsApp", icon: "logos:whatsapp-icon" },
    INSTAGRAM: { label: "Instagram", icon: "brand:instagram" },
  }),
);

export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

"use client";

import type { TCrmMessageSource } from "@palaloe/contracts";
import { Icon } from "@/components/icon";
import Link from "next/link";
import { inWords, t } from "@/i18n";

const TOOL_LABEL = inWords(
  () =>
    ({
      search_products: t("Product search"),
      check_order: t("Order lookup"),
      save_deal: t("Deal"),
      remind_team: t("Reminder"),
      escalate_to_human: t("Handover"),
    }) as const,
);

/** What an AI answer was based on, each entry a click away. */
export function AiSources({ sources }: { sources: TCrmMessageSource[] }) {
  return (
    <ul className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
      {sources.map((source) => {
        const isKnowledge = source.type === "knowledge";
        const icon = !isKnowledge
          ? source.type === "tool"
            ? "solar:shop-2-linear"
            : "solar:plug-circle-linear"
          : source.kind === "FAQ"
            ? "solar:question-circle-linear"
            : "solar:book-2-linear";
        const label = isKnowledge
          ? source.title
          : source.type === "tool"
            ? TOOL_LABEL()[source.name]
            : source.name;
        const body = (
          <>
            <Icon icon={icon} className="size-3.5 shrink-0" aria-hidden />
            <span className="truncate">{label}</span>
          </>
        );
        const className =
          "text-muted-foreground flex max-w-64 min-w-0 items-center gap-1.5";
        return (
          <li
            key={isKnowledge ? source.documentId : source.name}
            className="min-w-0"
          >
            {isKnowledge ? (
              <Link
                href={`/knowledgebase/${source.kind === "FAQ" ? "faqs" : "documents"}?q=${encodeURIComponent(source.title)}`}
                className={`${className} tap hover:text-foreground transition-colors`}
              >
                {body}
              </Link>
            ) : (
              <span className={className}>{body}</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

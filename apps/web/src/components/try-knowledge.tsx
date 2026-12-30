"use client";

import { type TCrmKnowledgeFound, apiUrl } from "@palaloe/contracts";
import { useMutation } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { Icon } from "@/components/icon";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { t } from "@/i18n";
import { CanEditProvider } from "@/stores/auth";
import { type TApiError, request } from "@/utils/api";
import { cn } from "@/utils/classname";

type TFound = TCrmKnowledgeFound["passages"][number];

/** What the AI would be given for a question, before a customer asks it. */
export const TryKnowledge = (props: { onClose: () => void }) => (
  // Asking changes nothing.
  <CanEditProvider value>
    <Question {...props} />
  </CanEditProvider>
);

function Question({ onClose }: { onClose: () => void }) {
  const [question, setQuestion] = useState("");
  const search = useMutation<TCrmKnowledgeFound, TApiError, string>({
    mutationFn: (asked) =>
      request<TCrmKnowledgeFound>("post", apiUrl.crm.knowledgeSearch, {
        question: asked,
      }),
  });
  const found = search.data?.passages ?? [];
  const used = found.filter(({ isUsed }) => isUsed);
  const rest = found.filter(({ isUsed }) => !isUsed);
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-lg" aria-describedby={undefined}>
        <DialogHeader className="pb-0">
          <DialogTitle>{t("Try a question")}</DialogTitle>
        </DialogHeader>
        <form
          className="flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (question.trim()) search.mutate(question.trim());
          }}
        >
          <Input
            autoFocus
            value={question}
            maxLength={500}
            aria-label={t("Question")}
            placeholder={t("How long does delivery take?")}
            onChange={(event) => setQuestion(event.target.value)}
          />
          <Button
            type="submit"
            isLoading={search.isPending}
            disabled={!question.trim()}
          >
            {t("Search")}
          </Button>
        </form>
        {search.error ? (
          <p role="alert" className="text-destructive text-sm">
            {search.error.message}
          </p>
        ) : null}
        {search.data ? (
          <div
            aria-live="polite"
            className="custom-scrollbar -mx-2 flex max-h-[55dvh] flex-col gap-1 overflow-y-auto"
          >
            {used.length === 0 ? (
              <p className="flex items-center gap-2 px-2 py-2 text-sm font-medium">
                <Icon
                  icon="solar:minimalistic-magnifier-x-bold-duotone"
                  className="text-muted-foreground size-5"
                  aria-hidden
                />
                {t("Nothing answers this")}
              </p>
            ) : null}
            {used.map((one, i) => (
              <Passage key={`${one.documentId} ${i}`} one={one} />
            ))}
            {rest.length > 0 ? (
              <>
                <p className="text-subtle-foreground flex items-center gap-3 px-2 pt-3 pb-1 text-xs">
                  {t("Not close enough")}
                  <span className="bg-border h-px flex-1" />
                </p>
                {rest.map((one, i) => (
                  <Passage key={`${one.documentId} ${i}`} one={one} />
                ))}
              </>
            ) : null}
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function Passage({ one }: { one: TFound }) {
  const { documentId, type, title, content, score, isUsed } = one;
  return (
    <Link
      href={
        type === "FAQ"
          ? `/knowledgebase/faqs?q=${encodeURIComponent(title)}`
          : `/knowledgebase/documents/${documentId}`
      }
      prefetch={false}
      className={cn(
        "hover:bg-accent focus-visible:bg-accent flex flex-col gap-1 rounded-lg p-2 text-sm transition-colors focus-visible:outline-none",
        !isUsed && "text-muted-foreground",
      )}
    >
      <span className="flex items-center gap-2">
        <Icon
          icon={
            type === "FAQ"
              ? "solar:question-circle-linear"
              : "solar:book-2-linear"
          }
          className="text-muted-foreground size-4 shrink-0"
          aria-hidden
        />
        <span className="min-w-0 flex-1 truncate font-medium">{title}</span>
        <span className="text-subtle-foreground text-xs tabular-nums">
          {Math.round(score * 100)}%
        </span>
      </span>
      <span className="text-muted-foreground line-clamp-2 pl-6 text-xs">
        {bodyOf(content)}
      </span>
    </Link>
  );
}

/** Without the title and the signs of Markdown: the title is over it. */
const bodyOf = (content: string) =>
  content
    .replace(/^(# .*|Q: .*)\n(A: )?/, "")
    .replace(/^\|[\s|:-]+\|$/gm, "")
    .replace(/[#|]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

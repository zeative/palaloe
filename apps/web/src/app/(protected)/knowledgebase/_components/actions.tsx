"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import {
  deleteKnowledgeDocument,
  reindexAllKnowledgeDocuments,
  reindexKnowledgeDocument,
} from "@/services/knowledge-document";
import { KB_KEY, errorMessage, type KnowledgeEntry } from "./api";

type Kind = "document" | "faq";

const NOUN: Record<Kind, string> = { document: "document", faq: "FAQ" };

export const nameOf = (e: KnowledgeEntry) =>
  (e.type === "FAQ" ? e.question : e.title) || "Untitled";

// Re-index, delete and re-index-all, confirmed and reported the same way on both pages.
export function useKnowledgeActions(
  kind: Kind,
  { onDeleted }: { onDeleted?: () => void } = {},
) {
  const queryClient = useQueryClient();
  const [deleteTarget, setDeleteTarget] = useState<KnowledgeEntry | null>(null);
  const [confirmAll, setConfirmAll] = useState(false);
  const [reindexingIds, setReindexingIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [flashId, setFlashId] = useState<string | null>(null);
  const flashTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );

  const refresh = useCallback(
    () => queryClient.invalidateQueries({ queryKey: KB_KEY }),
    [queryClient],
  );

  // Briefly mark the entry that just changed so the eye lands on it.
  const flash = useCallback((id: string) => {
    clearTimeout(flashTimer.current);
    setFlashId(id);
    flashTimer.current = setTimeout(() => setFlashId(null), 2500);
  }, []);
  useEffect(() => () => clearTimeout(flashTimer.current), []);

  const reindexOne = useMutation({
    mutationFn: (entry: KnowledgeEntry) => reindexKnowledgeDocument(entry.id),
    onMutate: (entry) => setReindexingIds((s) => new Set(s).add(entry.id)),
    onSuccess: (_res, entry) => {
      flash(entry.id);
    },
    onError: (e) => toast.error(errorMessage(e, "Couldn't read it again")),
    onSettled: (_res, _err, entry) => {
      setReindexingIds((s) => {
        const next = new Set(s);
        next.delete(entry.id);
        return next;
      });
      return refresh();
    },
  });

  const remove = useMutation({
    mutationFn: (entry: KnowledgeEntry) => deleteKnowledgeDocument(entry.id),
    onSuccess: (_res, entry) => {
      toast.success(`"${nameOf(entry)}" was deleted`);
      setDeleteTarget(null);
      onDeleted?.();
    },
    onError: (e) =>
      toast.error(errorMessage(e, `Couldn't delete the ${NOUN[kind]}.`)),
    // The lists, but not the entry itself: its page would ask for what is gone.
    onSettled: () =>
      queryClient.invalidateQueries({
        queryKey: KB_KEY,
        predicate: ({ queryKey }) => queryKey[1] !== "one",
      }),
  });

  const reindexAll = useMutation({
    mutationFn: () => reindexAllKnowledgeDocuments(),
    onSuccess: () => setConfirmAll(false),
    onError: (e) => toast.error(errorMessage(e, "Couldn't read it again")),
    onSettled: () => refresh(),
  });

  const dialogs = (
    <>
      <ConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(open) => {
          if (!open && !remove.isPending) setDeleteTarget(null);
        }}
        title={`Delete this ${NOUN[kind]}?`}
        description={`The AI stops using "${deleteTarget ? nameOf(deleteTarget) : ""}". This can't be undone.`}
        confirmLabel="Delete"
        confirmVariant="destructive"
        isConfirming={remove.isPending}
        onConfirm={() => {
          if (deleteTarget) remove.mutate(deleteTarget);
        }}
      />
      <ConfirmDialog
        open={confirmAll}
        onOpenChange={(open) => {
          if (!reindexAll.isPending) setConfirmAll(open);
        }}
        title="Read everything again?"
        description="The AI knows less for a few minutes meanwhile."
        confirmLabel="Read again"
        isConfirming={reindexAll.isPending}
        onConfirm={() => reindexAll.mutate()}
      />
    </>
  );

  return {
    askDelete: setDeleteTarget,
    askReindexAll: () => setConfirmAll(true),
    reindex: (entry: KnowledgeEntry) => reindexOne.mutate(entry),
    isReindexing: (id: string) => reindexingIds.has(id),
    flash,
    flashId,
    dialogs,
  };
}

export type KnowledgeActions = ReturnType<typeof useKnowledgeActions>;

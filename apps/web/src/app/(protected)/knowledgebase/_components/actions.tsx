"use client";

import { Icon } from "@iconify/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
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
export function useKnowledgeActions(kind: Kind) {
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
      toast.success(`Re-indexing "${nameOf(entry)}" in the background.`);
      flash(entry.id);
    },
    onError: (e) => toast.error(errorMessage(e, "Couldn't start re-indexing.")),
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
      toast.success(`"${nameOf(entry)}" was deleted.`);
      setDeleteTarget(null);
    },
    onError: (e) =>
      toast.error(errorMessage(e, `Couldn't delete the ${NOUN[kind]}.`)),
    onSettled: () => refresh(),
  });

  const reindexAll = useMutation({
    mutationFn: () => reindexAllKnowledgeDocuments(),
    onSuccess: (res) => {
      const queued = res.content?.queued;
      toast.success(
        typeof queued === "number"
          ? `Re-indexing ${queued} active ${queued === 1 ? "entry" : "entries"} in the background.`
          : "Re-indexing all active entries in the background.",
      );
      setConfirmAll(false);
    },
    onError: (e) => toast.error(errorMessage(e, "Couldn't start re-indexing.")),
    onSettled: () => refresh(),
  });

  const dialogs = (
    <>
      <AlertDialog
        open={!!deleteTarget}
        onOpenChange={(open) => {
          if (!open && !remove.isPending) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this {NOUN[kind]}?</AlertDialogTitle>
            <AlertDialogDescription>
              <strong className="text-foreground">
                {deleteTarget ? nameOf(deleteTarget) : ""}
              </strong>{" "}
              and its indexed content will be removed, so the AI agent can no
              longer use it. This can&apos;t be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={remove.isPending}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={remove.isPending}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={(e) => {
                e.preventDefault();
                if (deleteTarget) remove.mutate(deleteTarget);
              }}
            >
              {remove.isPending ? (
                <Icon
                  icon="lucide:loader-2"
                  className="size-4 animate-spin"
                  aria-hidden
                />
              ) : null}
              {remove.isPending ? "Deleting…" : `Delete ${NOUN[kind]}`}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={confirmAll}
        onOpenChange={(open) => {
          if (!reindexAll.isPending) setConfirmAll(open);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Re-index the whole knowledge base?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Every active document and FAQ is embedded again in the background.
              While an entry re-indexes, the AI agent can&apos;t retrieve it, so
              answers may be thinner for a few minutes. Inactive entries are
              cleared from the AI&apos;s knowledge.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={reindexAll.isPending}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={reindexAll.isPending}
              onClick={(e) => {
                e.preventDefault();
                reindexAll.mutate();
              }}
            >
              <Icon
                icon={
                  reindexAll.isPending ? "lucide:loader-2" : "lucide:refresh-cw"
                }
                className={
                  reindexAll.isPending ? "size-4 animate-spin" : "size-4"
                }
                aria-hidden
              />
              {reindexAll.isPending ? "Starting…" : "Re-index all"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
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

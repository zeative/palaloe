"use client";

import { Icon } from "@iconify/react";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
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
  useDeleteTemplate,
  useSubmitTemplate,
  useSyncTemplate,
} from "@/services/templates";
import {
  errorMessage,
  statusOf,
  unwrap,
  type ApiResult,
} from "./template-parts";

type Target = {
  id: string;
  displayName?: string;
  name?: string;
  metaTemplateId?: string | null;
};

// One place for submit / sync / delete so the list and detail pages confirm and report the same way.
export function useTemplateActions({
  onDeleted,
}: { onDeleted?: () => void } = {}) {
  const queryClient = useQueryClient();
  const submit = useSubmitTemplate();
  const sync = useSyncTemplate();
  const remove = useDeleteTemplate();
  const [submitTarget, setSubmitTarget] = useState<Target | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Target | null>(null);
  const [syncingId, setSyncingId] = useState<string | null>(null);

  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: ["broadcast-templates"] });
  const nameOf = (t: Target | null) =>
    t?.displayName || t?.name || "This template";

  const runSubmit = () => {
    if (!submitTarget) return;
    submit.mutate(submitTarget.id, {
      onSuccess: () => {
        toast.success(
          `${nameOf(submitTarget)} was submitted to Meta for review.`,
        );
        setSubmitTarget(null);
        refresh();
      },
      onError: (e) =>
        toast.error(errorMessage(e, "Couldn't submit the template to Meta.")),
    });
  };

  const runSync = (id: string) => {
    setSyncingId(id);
    sync.mutate(id, {
      onSuccess: (res: ApiResult<{ status: string }>) => {
        const status = unwrap(res)?.status;
        toast.success(
          status
            ? `Status synced from Meta: ${statusOf(status).label}.`
            : "Status synced from Meta.",
        );
        refresh();
      },
      onError: (e) =>
        toast.error(errorMessage(e, "Couldn't sync the status from Meta.")),
      onSettled: () => setSyncingId(null),
    });
  };

  const runDelete = () => {
    if (!deleteTarget) return;
    remove.mutate(deleteTarget.id, {
      onSuccess: () => {
        toast.success(`${nameOf(deleteTarget)} was deleted.`);
        setDeleteTarget(null);
        // Drop the detail entry first so an open detail page doesn't refetch into a 404 before it navigates away.
        queryClient.removeQueries({
          queryKey: ["broadcast-templates", deleteTarget.id],
          exact: true,
        });
        onDeleted?.();
        refresh();
      },
      onError: (e) =>
        toast.error(errorMessage(e, "Couldn't delete the template.")),
    });
  };

  const dialogs = (
    <>
      <AlertDialog
        open={!!submitTarget}
        onOpenChange={(open) => {
          if (!open && !submit.isPending) setSubmitTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Submit to Meta for review?</AlertDialogTitle>
            <AlertDialogDescription>
              <strong className="text-foreground">
                {nameOf(submitTarget)}
              </strong>{" "}
              will be sent to Meta. You can&apos;t edit it while it&apos;s in
              review, which usually takes a few minutes and at most 24 hours.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={submit.isPending}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={submit.isPending}
              onClick={(e) => {
                e.preventDefault();
                runSubmit();
              }}
            >
              <Icon
                icon={submit.isPending ? "lucide:loader-2" : "lucide:send"}
                className={submit.isPending ? "size-4 animate-spin" : "size-4"}
                aria-hidden
              />
              {submit.isPending ? "Submitting…" : "Submit for review"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={!!deleteTarget}
        onOpenChange={(open) => {
          if (!open && !remove.isPending) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this template?</AlertDialogTitle>
            <AlertDialogDescription>
              <strong className="text-foreground">
                {nameOf(deleteTarget)}
              </strong>{" "}
              will be permanently deleted.
              {deleteTarget?.metaTemplateId
                ? " It will also be removed from your WhatsApp Business account on Meta."
                : ""}{" "}
              This can&apos;t be undone.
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
                runDelete();
              }}
            >
              {remove.isPending ? (
                <Icon
                  icon="lucide:loader-2"
                  className="size-4 animate-spin"
                  aria-hidden
                />
              ) : null}
              {remove.isPending ? "Deleting…" : "Delete template"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );

  return {
    askSubmit: setSubmitTarget,
    askDelete: setDeleteTarget,
    runSync,
    syncingId,
    submittingId: submit.isPending ? (submitTarget?.id ?? null) : null,
    dialogs,
  };
}

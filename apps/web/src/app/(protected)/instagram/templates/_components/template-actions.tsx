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
import { useDeleteTemplate } from "@/services/templates";
import { errorMessage } from "./template-parts";

type Target = { id: string; displayName?: string; name?: string };

// One place for delete so the list and detail pages confirm and report the same way.
export function useTemplateActions({
  onDeleted,
}: { onDeleted?: () => void } = {}) {
  const queryClient = useQueryClient();
  const remove = useDeleteTemplate();
  const [deleteTarget, setDeleteTarget] = useState<Target | null>(null);

  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: ["broadcast-templates"] });
  const nameOf = (t: Target | null) =>
    t?.displayName || t?.name || "This template";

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
            <strong className="text-foreground">{nameOf(deleteTarget)}</strong>{" "}
            will be permanently deleted. This can&apos;t be undone.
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
  );

  return {
    askDelete: setDeleteTarget,
    dialogs,
  };
}

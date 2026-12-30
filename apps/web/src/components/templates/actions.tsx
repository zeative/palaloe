"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { t } from "@/i18n";
import {
  useDeleteTemplate,
  useSubmitTemplate,
  useSyncTemplate,
} from "@/services/templates";
import { errorMessage, statusOf, unwrap, type ApiResult } from "./shared";

type Target = {
  id: string;
  displayName?: string;
  name?: string;
  metaTemplateId?: string | null;
};

const nameOf = (target: Target | null) =>
  target?.displayName || target?.name || t("This template");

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

  const runSubmit = () => {
    if (!submitTarget) return;
    submit.mutate(submitTarget.id, {
      onSuccess: () => {
        toast.success(
          t("{name} is with Meta for review", {
            name: nameOf(submitTarget),
          }),
        );
        setSubmitTarget(null);
        refresh();
      },
      onError: (e) => toast.error(errorMessage(e, t("Couldn't submit it"))),
    });
  };

  const runSync = (id: string) => {
    setSyncingId(id);
    sync.mutate(id, {
      onSuccess: (res: ApiResult<{ status: string }>) => {
        toast.success(
          t("Meta says: {status}", {
            status: statusOf(unwrap(res)?.status).label,
          }),
        );
        refresh();
      },
      onError: (e) => toast.error(errorMessage(e, t("Couldn't ask Meta"))),
      onSettled: () => setSyncingId(null),
    });
  };

  const runDelete = () => {
    if (!deleteTarget) return;
    remove.mutate(deleteTarget.id, {
      onSuccess: () => {
        toast.success(
          t("{name} was deleted", {
            name: nameOf(deleteTarget),
          }),
        );
        setDeleteTarget(null);
        onDeleted?.();
        // The list only: its own page may still be open, and would ask again.
        queryClient.invalidateQueries({
          queryKey: ["broadcast-templates"],
          exact: true,
        });
      },
      onError: (e) => toast.error(errorMessage(e, t("Couldn't delete it"))),
    });
  };

  const dialogs = (
    <>
      <ConfirmDialog
        open={!!submitTarget}
        onOpenChange={(open) => {
          if (!open && !submit.isPending) setSubmitTarget(null);
        }}
        title={t("Submit {name}?", {
          name: nameOf(submitTarget),
        })}
        description={t("Meta reviews it, usually within minutes.")}
        confirmLabel={t("Submit")}
        isConfirming={submit.isPending}
        onConfirm={runSubmit}
      />
      <ConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(open) => {
          if (!open && !remove.isPending) setDeleteTarget(null);
        }}
        title={t("Delete {name}?", {
          name: nameOf(deleteTarget),
        })}
        description={
          deleteTarget?.metaTemplateId
            ? t(
                "It goes from your WhatsApp account at Meta too. This can't be undone.",
              )
            : t("This can't be undone.")
        }
        confirmLabel={t("Delete")}
        confirmVariant="destructive"
        isConfirming={remove.isPending}
        onConfirm={runDelete}
      />
    </>
  );

  return {
    askSubmit: setSubmitTarget,
    askDelete: setDeleteTarget,
    runSync,
    syncingId,
    dialogs,
  };
}

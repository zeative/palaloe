"use client";

import { useState } from "react";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { t } from "@/i18n";

type ClearMessagesDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Resolves once they are gone; a rejection keeps the dialog open with the error. */
  onConfirm: () => Promise<void> | void;
};

const errorMessage = (error: unknown) =>
  (error as Error | null)?.message || t("Couldn't delete them");

export function ClearMessagesDialog({
  open,
  onOpenChange,
  onConfirm,
}: ClearMessagesDialogProps) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleOpenChange = (next: boolean) => {
    if (pending) return;
    if (!next) setError(null);
    onOpenChange(next);
  };

  const handleConfirm = async () => {
    setPending(true);
    setError(null);
    try {
      await onConfirm();
      setPending(false);
      onOpenChange(false);
    } catch (err) {
      setPending(false);
      setError(errorMessage(err));
    }
  };

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={handleOpenChange}
      title={t("Delete every message here?")}
      description={
        <>
          {t("The customer keeps theirs. This can't be undone.")}
          {error ? (
            <p role="alert" className="text-destructive mt-2 text-xs">
              {error}
            </p>
          ) : null}
        </>
      }
      confirmLabel={error ? t("Try again") : t("Delete")}
      confirmVariant="destructive"
      isConfirming={pending}
      onConfirm={handleConfirm}
    />
  );
}

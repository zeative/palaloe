"use client";

import { useState } from "react";
import { Icon } from "@iconify/react";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

type ClearMessagesDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Resolves once they are gone; a rejection keeps the dialog open with the error. */
  onConfirm: () => Promise<void> | void;
};

function errorMessage(error: unknown) {
  const e = error as {
    response?: { data?: { message?: string } };
    message?: string;
  } | null;
  return (
    e?.response?.data?.message ||
    e?.message ||
    "Couldn't delete the messages. Try again."
  );
}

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
    <AlertDialog open={open} onOpenChange={handleOpenChange}>
      <AlertDialogContent
        onEscapeKeyDown={(e) => pending && e.preventDefault()}
      >
        <AlertDialogHeader>
          <AlertDialogTitle>
            Delete every message in this chat?
          </AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="text-muted-foreground mt-2 flex flex-col gap-3 text-sm">
              <p>
                The chat is emptied here and starts over, so the AI no longer
                sees what was said. The customer keeps the messages on their
                side.
              </p>
              <p className="text-foreground font-semibold">
                This can&apos;t be undone.
              </p>
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        {error && (
          <div
            role="alert"
            className="border-destructive/30 bg-destructive/10 text-destructive flex items-start gap-2 rounded-lg border px-3 py-2 text-[13px]"
          >
            <Icon
              icon="lucide:alert-circle"
              className="mt-0.5 h-3.5 w-3.5 shrink-0"
              aria-hidden
            />
            <span>{error}</span>
          </div>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
          {/* Plain button: AlertDialogAction would close the dialog before the request settles */}
          <Button
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90 border-0"
            onClick={handleConfirm}
            disabled={pending}
            aria-busy={pending}
          >
            {pending && (
              <Icon
                icon="lucide:loader-2"
                className="h-4 w-4 animate-spin"
                aria-hidden
              />
            )}
            {pending ? "Deleting…" : error ? "Try again" : "Delete messages"}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

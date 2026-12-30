"use client";

import * as React from "react";

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { t } from "@/i18n";

type ConfirmDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  /** What happens then, when the title does not say it. */
  description?: React.ReactNode;
  cascadeItems?: string[];
  confirmLabel?: string;
  cancelLabel?: string;
  confirmVariant?: "default" | "destructive";
  isConfirming?: boolean;
  onConfirm: () => void | Promise<void>;
  /** For dialogs opened from a menu item, which unmounts and can't take focus back. */
  onCloseAutoFocus?: (event: Event) => void;
};

function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  cascadeItems,
  confirmLabel = t("Confirm"),
  cancelLabel = t("Cancel"),
  confirmVariant = "default",
  isConfirming = false,
  onConfirm,
  onCloseAutoFocus,
}: ConfirmDialogProps) {
  const handleConfirm = async () => {
    try {
      await onConfirm();
    } catch {
      // Consumer is responsible for surfacing the error (e.g. via toast);
      // dialog stays open so the user can retry or cancel manually.
    }
  };

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent
        onCloseAutoFocus={onCloseAutoFocus}
        {...(description ? {} : { "aria-describedby": undefined })}
      >
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          {description ? (
            <AlertDialogDescription asChild>
              <div className="text-muted-foreground text-sm">{description}</div>
            </AlertDialogDescription>
          ) : null}
        </AlertDialogHeader>
        {cascadeItems && cascadeItems.length > 0 ? (
          <ul className="text-muted-foreground list-disc space-y-1 pl-5 text-sm">
            {cascadeItems.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        ) : null}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isConfirming}>
            {cancelLabel}
          </AlertDialogCancel>
          <Button
            type="button"
            size="sm"
            variant={confirmVariant}
            onClick={handleConfirm}
            disabled={isConfirming}
            isLoading={isConfirming}
          >
            {confirmLabel}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export { ConfirmDialog };

"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";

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
import type { ContactRow } from "@/app/(protected)/contacts/_types/contact";
import { useDeleteContact } from "../../_api";
import { serverMessage } from "./contact-form";
import { t } from "@/i18n";

export default function ConfirmDeleteContact({
  open,
  onOpenChange,
  contact,
  onDeleted,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  contact: ContactRow | null;
  onDeleted?: (contact: ContactRow) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const remove = useDeleteContact();
  const name = contact?.name || t("this contact");

  const close = (next: boolean) => {
    if (remove.isPending) return;
    onOpenChange(next);
    if (!next) setError(null);
  };

  const confirm = async () => {
    if (!contact) return;
    setError(null);
    try {
      await remove.mutateAsync(contact.id);
      await queryClient.invalidateQueries({ queryKey: ["contacts"] });
      toast.success(t("Deleted {name}", { name }));
      onDeleted?.(contact);
      onOpenChange(false);
    } catch (err) {
      setError(
        serverMessage(err, t("Couldn't delete this contact. Try again.")),
      );
    }
  };

  return (
    <AlertDialog open={open} onOpenChange={close}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("Delete {name}?", { name })}</AlertDialogTitle>
          <AlertDialogDescription>
            {t("Their chats, notes and tasks go with them. Their deals stay.")}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {error ? (
          <p role="alert" className="text-destructive text-xs">
            {error}
          </p>
        ) : null}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={remove.isPending}>
            {t("Cancel")}
          </AlertDialogCancel>
          <Button
            variant="destructive"
            onClick={confirm}
            disabled={remove.isPending || !contact}
            isLoading={remove.isPending}
          >
            {t("Delete")}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

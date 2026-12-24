"use client";

import { useState } from "react";
import { Icon } from "@iconify/react";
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
  const name = contact?.name || "this contact";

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
      toast.success(`${name} deleted`);
      onDeleted?.(contact);
      onOpenChange(false);
    } catch (err) {
      setError(serverMessage(err, "Couldn't delete this contact. Try again."));
    }
  };

  return (
    <AlertDialog open={open} onOpenChange={close}>
      <AlertDialogContent className="max-w-md">
        <AlertDialogHeader className="pb-0">
          <AlertDialogTitle>Delete {name}?</AlertDialogTitle>
          <AlertDialogDescription>
            Their details, tags and lifecycle stage are removed for good, along
            with their rows in past campaign recipient lists (campaign totals
            are kept). Past conversations stay in the inbox, unlinked. This
            can&apos;t be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {error ? (
          <div
            className="border-destructive/30 bg-destructive/5 flex items-start gap-2 rounded-lg border px-3 py-2.5 text-sm"
            role="alert"
          >
            <Icon
              icon="lucide:alert-circle"
              className="text-destructive mt-0.5 size-4 shrink-0"
              aria-hidden
            />
            <span>{error}</span>
          </div>
        ) : null}
        <AlertDialogFooter className="pt-0">
          <AlertDialogCancel disabled={remove.isPending}>
            Cancel
          </AlertDialogCancel>
          <Button
            variant="destructive"
            onClick={confirm}
            disabled={remove.isPending || !contact}
          >
            {remove.isPending ? (
              <Icon
                icon="lucide:loader-2"
                className="size-4 animate-spin"
                aria-hidden
              />
            ) : null}
            {remove.isPending ? "Deleting…" : "Delete contact"}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

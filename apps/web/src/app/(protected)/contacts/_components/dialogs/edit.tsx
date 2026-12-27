"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";

import { Icon } from "@/components/icon";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { ContactRow } from "@/app/(protected)/contacts/_types/contact";
import type { TContactCategory } from "@/constants/contact-categories";
import { useUpdateContact } from "../../_api";
import {
  CATEGORY,
  CATEGORY_UNCHANGED,
  ContactForm,
  cleanUsername,
  contactSchema,
  emptyContactValues,
  serverMessage,
  type ContactFormInput,
  type ContactFormValues,
  type FormCategory,
} from "./contact-form";

function toFormCategory(
  category: TContactCategory | null | undefined,
): FormCategory {
  if (category === "WHATSAPP") return "WhatsApp";
  if (category === "INSTAGRAM") return "Instagram";
  if (category === "EMAIL") return "Email";
  return CATEGORY_UNCHANGED;
}

export default function DialogEdit({
  open,
  onOpenChange,
  contact,
  onChat,
  onDelete,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  contact: ContactRow | null;
  /** The row's own actions, which a phone's row has no room for. */
  onChat: (contact: ContactRow) => void;
  onDelete: (contact: ContactRow) => void;
  onSaved?: (id: string) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const update = useUpdateContact();

  const form = useForm<ContactFormInput, unknown, ContactFormValues>({
    resolver: zodResolver(contactSchema),
    mode: "onTouched",
    defaultValues: emptyContactValues(),
    values: contact
      ? {
          name: contact.name ?? "",
          category: toFormCategory(contact.category),
          noWhatsapp: contact.noWhatsapp ?? "",
          instagramUsername: contact.instagramUsername ?? "",
          email: contact.email ?? "",
          tags: contact.tags ?? [],
        }
      : undefined,
  });

  const close = (next: boolean) => {
    if (update.isPending) return;
    onOpenChange(next);
    if (!next) {
      form.reset();
      setError(null);
    }
  };

  const onSubmit = form.handleSubmit(async (value) => {
    if (!contact) return;
    setError(null);
    try {
      await update.mutateAsync({
        id: contact.id,
        name: value.name,
        // The API writes omitted keys as untouched, so an unrepresentable category keeps its channel and handles.
        ...(value.category === CATEGORY_UNCHANGED
          ? {}
          : {
              category: CATEGORY[value.category],
              // Whoever writes by email may be on the others as well.
              ...(value.category === "Email"
                ? {}
                : {
                    noWhatsapp:
                      value.category === "WhatsApp"
                        ? value.noWhatsapp?.trim() || null
                        : null,
                    instagramUsername:
                      value.category === "Instagram"
                        ? cleanUsername(value.instagramUsername) || null
                        : null,
                  }),
            }),
        email: value.email || null,
        tags: value.tags ?? [],
      });
      await queryClient.invalidateQueries({ queryKey: ["contacts"] });
      toast.success("Saved");
      onSaved?.(contact.id);
      onOpenChange(false);
    } catch (err) {
      setError(serverMessage(err, "Couldn't save your changes. Try again."));
    }
  });

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent
        className="max-w-md"
        aria-describedby={undefined}
        onInteractOutside={(e) => update.isPending && e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>Edit contact</DialogTitle>
        </DialogHeader>
        {contact ? (
          <div className="grid grid-cols-2 gap-2 md:hidden">
            <Button variant="secondary" onClick={() => onChat(contact)}>
              <Icon icon="solar:chat-round-dots-linear" aria-hidden />
              Message
            </Button>
            <Button
              variant="secondary"
              className="text-destructive"
              onClick={() => onDelete(contact)}
            >
              <Icon icon="solar:trash-bin-minimalistic-linear" aria-hidden />
              Delete
            </Button>
          </div>
        ) : null}
        <ContactForm
          form={form}
          onSubmit={onSubmit}
          submitLabel="Save"
          pending={update.isPending}
          error={error}
          onCancel={() => close(false)}
        />
      </DialogContent>
    </Dialog>
  );
}

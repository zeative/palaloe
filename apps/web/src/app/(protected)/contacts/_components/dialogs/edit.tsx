"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { ContactRow } from "@/app/(protected)/contacts/_types/contact";
import type { TContactCategory } from "@/constants/contact-categories";
import { useUpdateContact } from "../../_api";
import {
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
  return CATEGORY_UNCHANGED;
}

export default function DialogEdit({
  open,
  onOpenChange,
  contact,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  contact: ContactRow | null;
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
              category:
                value.category === "WhatsApp" ? "WHATSAPP" : "INSTAGRAM",
              noWhatsapp:
                value.category === "WhatsApp"
                  ? value.noWhatsapp?.trim() || null
                  : null,
              instagramUsername:
                value.category === "Instagram"
                  ? cleanUsername(value.instagramUsername) || null
                  : null,
            }),
        email: value.email || null,
        tags: value.tags ?? [],
      });
      await queryClient.invalidateQueries({ queryKey: ["contacts"] });
      toast.success(`${value.name} updated`);
      onSaved?.(contact.id);
      onOpenChange(false);
    } catch (err) {
      setError(serverMessage(err, "Couldn't save your changes. Try again."));
    }
  });

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent
        className="max-w-lg gap-0 p-6"
        onInteractOutside={(e) => update.isPending && e.preventDefault()}
      >
        <DialogHeader className="gap-1.5 pb-5">
          <DialogTitle>Edit contact</DialogTitle>
          <DialogDescription>
            {contact?.name
              ? `Update ${contact.name}'s details, channel and tags.`
              : "Update this contact's details, channel and tags."}
          </DialogDescription>
        </DialogHeader>
        <ContactForm
          form={form}
          onSubmit={onSubmit}
          submitLabel="Save changes"
          pendingLabel="Saving…"
          pending={update.isPending}
          error={error}
          onCancel={() => close(false)}
          storedCategory={contact?.category}
        />
      </DialogContent>
    </Dialog>
  );
}

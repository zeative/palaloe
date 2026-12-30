"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useCreateContact } from "../../_api";
import {
  CATEGORY,
  ContactForm,
  cleanUsername,
  contactSchema,
  emptyContactValues,
  serverMessage,
  type ContactFormInput,
  type ContactFormValues,
} from "./contact-form";
import { t } from "@/i18n";

export default function DialogAdd({
  open,
  onOpenChange,
  lockedCategory,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  lockedCategory?: "WhatsApp" | "Instagram" | "Email";
  onCreated?: (id?: string) => void;
}) {
  const initial = emptyContactValues(lockedCategory ?? "WhatsApp");
  const form = useForm<ContactFormInput, unknown, ContactFormValues>({
    resolver: zodResolver(contactSchema),
    mode: "onTouched",
    defaultValues: initial,
  });
  const [error, setError] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const create = useCreateContact();

  const close = (next: boolean) => {
    if (create.isPending) return;
    onOpenChange(next);
    if (!next) {
      form.reset(initial);
      setError(null);
    }
  };

  const onSubmit = form.handleSubmit(async (value) => {
    setError(null);
    try {
      const res = await create.mutateAsync({
        name: value.name,
        category: CATEGORY[value.category],
        ...(value.category === "WhatsApp"
          ? { noWhatsapp: value.noWhatsapp?.trim() }
          : {}),
        ...(value.category === "Instagram"
          ? { instagramUsername: cleanUsername(value.instagramUsername) }
          : {}),
        email: value.email || null,
        tags: value.tags ?? [],
      });
      await queryClient.invalidateQueries({ queryKey: ["contacts"] });
      toast.success(t("Added {name}", { name: value.name }));
      onCreated?.(res?.content?.id);
      onOpenChange(false);
      form.reset(initial);
    } catch (err) {
      setError(serverMessage(err, t("Couldn't add this contact. Try again.")));
    }
  });

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent
        className="max-w-md"
        aria-describedby={undefined}
        onInteractOutside={(e) => create.isPending && e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>{t("Add contact")}</DialogTitle>
        </DialogHeader>
        <ContactForm
          form={form}
          onSubmit={onSubmit}
          submitLabel="Add"
          pending={create.isPending}
          error={error}
          onCancel={() => close(false)}
          lockedCategory={lockedCategory}
        />
      </DialogContent>
    </Dialog>
  );
}

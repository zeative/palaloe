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
import { useCreateContact } from "../../_api";
import {
  ContactForm,
  cleanUsername,
  contactSchema,
  emptyContactValues,
  serverMessage,
  type ContactFormInput,
  type ContactFormValues,
} from "./contact-form";

export default function DialogAdd({
  open,
  onOpenChange,
  lockedCategory,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  lockedCategory?: "WhatsApp" | "Instagram";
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
        category: value.category === "Instagram" ? "INSTAGRAM" : "WHATSAPP",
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
      toast.success(`${value.name} added to contacts`);
      onCreated?.(res?.content?.id);
      onOpenChange(false);
      form.reset(initial);
    } catch (err) {
      setError(
        serverMessage(
          err,
          "Couldn't add this contact. Check the details and try again.",
        ),
      );
    }
  });

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent
        className="max-w-lg gap-0 p-6"
        onInteractOutside={(e) => create.isPending && e.preventDefault()}
      >
        <DialogHeader className="gap-1.5 pb-5">
          <DialogTitle>Add contact</DialogTitle>
          <DialogDescription>
            {lockedCategory
              ? `Save a ${lockedCategory} contact so you can message and track them.`
              : "Save a customer so you can message and track them."}
          </DialogDescription>
        </DialogHeader>
        <ContactForm
          form={form}
          onSubmit={onSubmit}
          submitLabel="Add contact"
          pendingLabel="Adding…"
          pending={create.isPending}
          error={error}
          onCancel={() => close(false)}
          lockedCategory={lockedCategory}
        />
      </DialogContent>
    </Dialog>
  );
}

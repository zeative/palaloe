"use client";

import { forwardRef, useImperativeHandle, useState } from "react";
import type { ContactRow } from "@/app/(protected)/contacts/_types/contact";
import { PLATFORM_META } from "@/constants/platforms";
import { useAddedChannels } from "@/services/channels";
import type { ContactChannel } from "../contact-shared";
import DialogAdd from "./add";
import DialogEdit from "./edit";
import DialogImport from "./import";
import ConfirmDeleteContact from "./confirm-delete";

export interface IContactsRef {
  openDialogAdd: () => void;
  openDialogEdit: (contact: ContactRow) => void;
  openDialogImport: () => void;
  openDialogDelete: (contact: ContactRow) => void;
}

type Open = "add" | "edit" | "import" | "delete" | null;

const DialogContacts = forwardRef<
  IContactsRef,
  {
    channel?: ContactChannel;
    onChat: (contact: ContactRow) => void;
    onSaved?: (id: string) => void;
    onDeleted?: (contact: ContactRow) => void;
  }
>(function DialogContacts({ channel, onChat, onSaved, onDeleted }, ref) {
  const [open, setOpen] = useState<Open>(null);
  const [editContact, setEditContact] = useState<ContactRow | null>(null);
  const [deleteContact, setDeleteContact] = useState<ContactRow | null>(null);

  useImperativeHandle(ref, () => ({
    openDialogAdd: () => setOpen("add"),
    openDialogEdit: (contact) => {
      setEditContact(contact);
      setOpen("edit");
    },
    openDialogImport: () => setOpen("import"),
    openDialogDelete: (contact) => {
      setDeleteContact(contact);
      setOpen("delete");
    },
  }));

  const toggle = (which: Exclude<Open, null>) => (next: boolean) =>
    setOpen(next ? which : null);

  // The channel of the page, or the only one of the two that was added.
  const added = useAddedChannels().filter(
    (c) => c === "whatsapp" || c === "instagram",
  );
  const only = channel
    ? PLATFORM_META[channel].channel
    : added.length === 1
      ? added[0]
      : undefined;

  return (
    <>
      <DialogAdd
        open={open === "add"}
        onOpenChange={toggle("add")}
        lockedCategory={
          only === "instagram"
            ? "Instagram"
            : only === "whatsapp"
              ? "WhatsApp"
              : only === "email"
                ? "Email"
                : undefined
        }
        onCreated={(id) => id && onSaved?.(id)}
      />
      <DialogEdit
        open={open === "edit"}
        onOpenChange={toggle("edit")}
        contact={editContact}
        onChat={onChat}
        onDelete={(contact) => {
          setDeleteContact(contact);
          setOpen("delete");
        }}
        onSaved={onSaved}
      />
      <DialogImport open={open === "import"} onOpenChange={toggle("import")} />
      <ConfirmDeleteContact
        open={open === "delete"}
        onOpenChange={toggle("delete")}
        contact={deleteContact}
        onDeleted={onDeleted}
      />
    </>
  );
});

export default DialogContacts;

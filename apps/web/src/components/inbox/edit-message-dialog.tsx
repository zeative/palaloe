"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { t } from "@/i18n";

/** Another text for a message the customer already has. */
export function EditMessageDialog({
  text,
  max,
  onSave,
  onClose,
}: {
  text: string;
  /** The most characters it takes there. */
  max: number;
  onSave: (text: string) => void;
  onClose: () => void;
}) {
  const [value, setValue] = useState(text);
  const isSame = !value.trim() || value.trim() === text.trim();
  const save = () => {
    if (isSame) return;
    onSave(value.trim());
    onClose();
  };
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{t("Edit message")}</DialogTitle>
        </DialogHeader>
        <Textarea
          autoFocus
          rows={4}
          value={value}
          maxLength={max}
          aria-label={t("Message")}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              save();
            }
          }}
        />
        <DialogFooter>
          <Button disabled={isSame} onClick={save}>
            {t("Save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

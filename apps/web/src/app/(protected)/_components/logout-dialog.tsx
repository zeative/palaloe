"use client";

import { useState } from "react";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { t } from "@/i18n";

export default function LogoutDialog({
  open,
  onOpenChange,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
}) {
  // Stays open and busy until the navigation to /login replaces the page.
  const [pending, setPending] = useState(false);
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(next) => !pending && onOpenChange(next)}
      title={t("Sign out?")}
      confirmLabel={t("Sign out")}
      isConfirming={pending}
      onConfirm={() => {
        setPending(true);
        onConfirm();
      }}
    />
  );
}

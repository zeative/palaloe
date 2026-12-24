"use client";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Icon } from "@iconify/react";
import { useState } from "react";

type LogoutDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
};

export default function LogoutDialog({
  open,
  onOpenChange,
  onConfirm,
}: LogoutDialogProps) {
  const [pending, setPending] = useState(false);

  // Stays open and disabled until the navigation to /login replaces the page.
  const handleLogout = () => {
    setPending(true);
    onConfirm();
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !pending && onOpenChange(next)}>
      <DialogContent className="sm:max-w-105">
        <DialogHeader className="gap-1.5">
          <DialogTitle className="text-base font-semibold">
            Sign out?
          </DialogTitle>
          <DialogDescription className="text-sm leading-relaxed">
            You&apos;ll need your email and password to sign in again.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="gap-2 sm:gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={pending}
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button size="sm" disabled={pending} onClick={handleLogout}>
            <Icon
              icon={pending ? "lucide:loader-2" : "lucide:log-out"}
              className={pending ? "size-4 animate-spin" : "size-4"}
              aria-hidden
            />
            {pending ? "Signing out…" : "Sign out"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

"use client";

import { useState } from "react";
import { Icon } from "@iconify/react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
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
import { marketplaceStatusKey, useDisconnectMarketplaceShop } from "../_api";
import { PLATFORM, errorText, handleOf, type Account } from "./account-shared";

export type DialogTarget = {
  account: Account;
  returnFocus: HTMLElement | null;
};

// The card can be re-rendered meanwhile, so focus goes back to its button explicitly.
const restoreFocus = (target: DialogTarget | null) => (e: Event) => {
  if (target?.returnFocus?.isConnected) {
    e.preventDefault();
    target.returnFocus.focus();
  }
};

function InlineError({ message }: { message: string }) {
  return (
    <div
      className="border-destructive/30 bg-destructive/5 flex items-start gap-2 rounded-lg border px-3 py-2.5 text-sm"
      role="alert"
    >
      <Icon
        icon="lucide:alert-circle"
        className="text-destructive mt-0.5 size-4 shrink-0"
        aria-hidden
      />
      <span className="min-w-0 wrap-break-word">{message}</span>
    </div>
  );
}

export function DisconnectDialog({
  target,
  onClose,
}: {
  target: DialogTarget | null;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const { mutateAsync: disconnectShop, isPending } =
    useDisconnectMarketplaceShop();
  const [error, setError] = useState<string | null>(null);
  const [shown, setShown] = useState(target);
  if (target && target !== shown) {
    setShown(target);
    setError(null);
  }

  const account = shown?.account;

  const confirm = async () => {
    if (!target) return;
    setError(null);
    try {
      await disconnectShop(target.account.id);
      await queryClient.invalidateQueries({ queryKey: marketplaceStatusKey });
      await queryClient.invalidateQueries({ queryKey: ["channels"] });
      toast.success(`${target.account.name} disconnected`);
      onClose();
    } catch (err) {
      setError(errorText(err));
    }
  };

  return (
    <AlertDialog
      open={!!target}
      onOpenChange={(open) => !open && !isPending && onClose()}
    >
      <AlertDialogContent onCloseAutoFocus={restoreFocus(shown)}>
        <AlertDialogHeader>
          <AlertDialogTitle>Disconnect {account?.name}?</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="text-muted-foreground flex flex-col gap-2 text-sm">
              <p>
                <span className="text-foreground font-medium">
                  {account ? (handleOf(account) ?? account.name) : null}
                </span>{" "}
                stops sending its buyer chats here.
              </p>
              <ul className="flex list-disc flex-col gap-1 pl-5">
                <li>
                  Palaloe forgets the shop&apos;s tokens and stops receiving and
                  replying to its buyer chats, including AI replies.
                </li>
                <li>Past conversations stay in the inbox, read-only.</li>
                <li>
                  The app stays authorized on{" "}
                  {account ? PLATFORM[account.type].label : "the marketplace"}{" "}
                  until the seller removes it there. Connecting the shop again
                  picks up where it left off.
                </li>
              </ul>
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        {error ? (
          <InlineError message={`Couldn't disconnect. ${error}`} />
        ) : null}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isPending}>
            Keep connected
          </AlertDialogCancel>
          <Button variant="destructive" onClick={confirm} disabled={isPending}>
            {isPending ? (
              <Icon
                icon="lucide:loader-2"
                className="size-4 animate-spin"
                aria-hidden
              />
            ) : null}
            {isPending ? "Disconnecting…" : "Disconnect"}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

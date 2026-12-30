"use client";

import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { marketplaceStatusKey, useDisconnectMarketplaceShop } from "../_api";
import { errorText, type Account } from "./account-shared";
import { t } from "@/i18n";

export function DisconnectDialog({
  account,
  onClose,
}: {
  account: Account | null;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const { mutateAsync: disconnect, isPending } = useDisconnectMarketplaceShop();
  return (
    <ConfirmDialog
      open={!!account}
      onOpenChange={(open) => !open && !isPending && onClose()}
      title={t("Disconnect {name}?", { name: account?.name })}
      description={t("New chats stop coming in. The old ones stay.")}
      confirmLabel={t("Disconnect")}
      confirmVariant="destructive"
      isConfirming={isPending}
      onConfirm={async () => {
        if (!account) return;
        try {
          await disconnect(account.id);
          await queryClient.invalidateQueries({
            queryKey: marketplaceStatusKey,
          });
          await queryClient.invalidateQueries({ queryKey: ["channels"] });
          onClose();
        } catch (err) {
          toast.error(errorText(err));
        }
      }}
    />
  );
}

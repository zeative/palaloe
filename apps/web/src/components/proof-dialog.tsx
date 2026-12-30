"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Icon } from "@/components/icon";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogCancel,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/user-shared";
import { t } from "@/i18n";
import { WAYS_KEY, getWays, prove } from "@/services/account";
import {
  PasskeyClosed,
  signWithPasskey,
  useCanPasskey,
} from "@/services/passkeys";
import { useProof } from "@/stores/proof";

/**
 * Asks who is there before something is changed that a stranger at an open laptop
 * would change (stores/proof.ts). Over whatever dialog is open already.
 */
export function ProofDialog() {
  const answer = useProof((state) => state.answer);
  return answer ? <Ask onAnswer={answer} /> : null;
}

function Ask({ onAnswer }: { onAnswer: (isThem: boolean) => void }) {
  const [password, setPassword] = useState("");
  const isPossible = useCanPasskey();
  const { data: ways } = useQuery({
    queryKey: WAYS_KEY,
    queryFn: getWays,
    enabled: isPossible,
  });
  // One that works here, or the browser would only say that there is none.
  const canPasskey =
    isPossible &&
    ways?.passkeys.some(({ host }) => host === window.location.hostname);
  const byPassword = useMutation({
    mutationFn: () => prove({ password }),
    onSuccess: () => onAnswer(true),
  });
  const byPasskey = useMutation({
    mutationFn: async () => prove(await signWithPasskey()),
    onSuccess: () => onAnswer(true),
  });
  const busy = byPassword.isPending || byPasskey.isPending;
  const failure = byPassword.error ?? byPasskey.error;
  const error = failure instanceof PasskeyClosed ? null : failure?.message;

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onAnswer(false)}>
      <DialogContent className="max-w-sm" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{t("Confirm it's you")}</DialogTitle>
        </DialogHeader>
        <form
          id="proof"
          className="flex flex-col gap-1.5"
          onSubmit={(event) => {
            event.preventDefault();
            // Portals keep React's tree: the form underneath would go as well.
            event.stopPropagation();
            byPasskey.reset();
            if (password) byPassword.mutate();
          }}
        >
          <Label htmlFor="proof-password">{t("Password")}</Label>
          <PasswordInput
            id="proof-password"
            autoFocus
            autoComplete="current-password"
            value={password}
            disabled={busy}
            aria-invalid={error ? true : undefined}
            onChange={(event) => setPassword(event.target.value)}
          />
          {error ? (
            <p role="alert" className="text-destructive text-xs">
              {error}
            </p>
          ) : null}
        </form>
        <DialogFooter className="sm:justify-between">
          {canPasskey ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="sm:-ml-2"
              isLoading={byPasskey.isPending}
              disabled={byPassword.isPending}
              onClick={() => {
                byPassword.reset();
                byPasskey.mutate();
              }}
            >
              <Icon icon="tabler:fingerprint" className="size-4" aria-hidden />
              {t("Use a passkey")}
            </Button>
          ) : (
            <span className="max-sm:hidden" />
          )}
          <span className="flex gap-2 max-sm:*:flex-1">
            <DialogCancel onClick={() => onAnswer(false)} disabled={busy} />
            <Button
              type="submit"
              form="proof"
              size="sm"
              isLoading={byPassword.isPending}
              disabled={!password || byPasskey.isPending}
            >
              {t("Confirm")}
            </Button>
          </span>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

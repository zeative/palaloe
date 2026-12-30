"use client";

import type { TTwoStepStart } from "@palaloe/contracts";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { encode } from "uqr";
import { CopyButton, CopyValue } from "@/components/copy";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { t } from "@/i18n";
import {
  WAYS_KEY,
  renewRecoveryCodes,
  turnOnTwoStep,
} from "@/services/account";
import { useAuth } from "@/stores/auth";
import { useSite } from "@/stores/site";
import type { TApiError } from "@/utils/api";

/** Where it begins: setting it up with this, or ten new recovery codes. */
export type TTwoStepDialog = TTwoStepStart | "codes";

/** Scan, type the first code, keep the recovery codes. */
export function TwoStepDialog({
  begin,
  onClose,
}: {
  begin: TTwoStepDialog;
  onClose: () => void;
}) {
  const client = useQueryClient();
  const [codes, setCodes] = useState<string[] | null>(null);
  const got = ({ codes }: { codes: string[] }) => {
    setCodes(codes);
    void client.invalidateQueries({ queryKey: WAYS_KEY });
  };
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="max-w-sm"
        aria-describedby={undefined}
        // The codes are shown once: not gone by a click beside them.
        onInteractOutside={(event) => codes && event.preventDefault()}
      >
        {codes ? (
          <Codes codes={codes} onClose={onClose} />
        ) : begin === "codes" ? (
          <Renew onDone={got} onClose={onClose} />
        ) : (
          <SetUp start={begin} onDone={got} onClose={onClose} />
        )}
      </DialogContent>
    </Dialog>
  );
}

type TPart = {
  onDone: (made: { codes: string[] }) => void;
  onClose: () => void;
};

function SetUp({ start, onDone, onClose }: TPart & { start: TTwoStepStart }) {
  const [code, setCode] = useState("");
  const turnOn = useMutation({
    mutationFn: turnOnTwoStep,
    onSuccess: onDone,
    onError: () => setCode(""),
  });
  const error = turnOn.error as unknown as TApiError | null;

  return (
    <>
      <DialogHeader>
        <DialogTitle>{t("Scan it with your app")}</DialogTitle>
      </DialogHeader>
      <div className="flex flex-col items-center gap-4">
        <QrCode text={start.link} />
        <div className="w-full">
          <CopyValue label={t("Or type this")} value={start.secret} />
        </div>
      </div>
      <form
        id="two-step"
        className="flex flex-col gap-1.5"
        onSubmit={(event) => {
          event.preventDefault();
          turnOn.mutate({ code });
        }}
      >
        <Label htmlFor="two-step-code">{t("The code it shows")}</Label>
        <Input
          id="two-step-code"
          inputMode="numeric"
          autoComplete="one-time-code"
          placeholder="000000"
          maxLength={7}
          className="h-11 text-center font-mono text-lg! tracking-[0.2em]"
          value={code}
          disabled={turnOn.isPending}
          aria-invalid={error ? true : undefined}
          onChange={(event) => {
            const next = event.target.value;
            setCode(next);
            if (/^\d{6}$/.test(next.replace(/\s/g, "")))
              turnOn.mutate({ code: next });
          }}
        />
        {error ? (
          <p role="alert" className="text-destructive text-xs">
            {error.message}
          </p>
        ) : null}
      </form>
      <DialogFooter>
        <DialogCancel onClick={onClose} disabled={turnOn.isPending} />
        <Button
          type="submit"
          form="two-step"
          size="sm"
          isLoading={turnOn.isPending}
          disabled={!code}
        >
          {t("Turn on")}
        </Button>
      </DialogFooter>
    </>
  );
}

function Renew({ onDone, onClose }: TPart) {
  const renew = useMutation({
    mutationFn: renewRecoveryCodes,
    onSuccess: onDone,
  });
  const error = renew.error as unknown as TApiError | null;
  return (
    <>
      <DialogHeader>
        <DialogTitle>{t("Make new recovery codes?")}</DialogTitle>
      </DialogHeader>
      <p className="text-muted-foreground text-sm">
        {error ? error.message : t("The old ones stop working.")}
      </p>
      <DialogFooter>
        <DialogCancel onClick={onClose} disabled={renew.isPending} />
        <Button
          size="sm"
          isLoading={renew.isPending}
          onClick={() => renew.mutate()}
        >
          {t("Make them")}
        </Button>
      </DialogFooter>
    </>
  );
}

/** Ten lines to keep somewhere that is not the phone. */
function Codes({ codes, onClose }: { codes: string[]; onClose: () => void }) {
  const { email } = useAuth().user;
  const { name } = useSite();
  const text = codes.join("\n");
  const save = () => {
    const file = new Blob(
      [`${t("{name} recovery codes for {email}", { name, email })}\n\n${text}`],
      {
        type: "text/plain",
      },
    );
    const link = document.createElement("a");
    link.href = URL.createObjectURL(file);
    link.download = "recovery-codes.txt";
    link.click();
    URL.revokeObjectURL(link.href);
  };
  return (
    <>
      <DialogHeader>
        <DialogTitle>{t("Keep these recovery codes")}</DialogTitle>
        <p className="text-muted-foreground text-sm">
          {t(
            "Without your phone, each signs you in once. They are not shown again.",
          )}
        </p>
      </DialogHeader>
      <div className="bg-muted relative rounded-xl px-4 py-3.5">
        <ol className="grid grid-cols-2 gap-x-6 gap-y-1.5 font-mono text-sm">
          {codes.map((code) => (
            <li key={code}>{code}</li>
          ))}
        </ol>
        <CopyButton
          value={text}
          label={t("the codes")}
          className="absolute top-1.5 right-1.5"
        />
      </div>
      <DialogFooter>
        <Button variant="outline" size="sm" onClick={save}>
          <Icon
            icon="solar:download-minimalistic-linear"
            className="size-4"
            aria-hidden
          />
          {t("Save as a file")}
        </Button>
        <Button size="sm" onClick={onClose}>
          {t("I have them")}
        </Button>
      </DialogFooter>
    </>
  );
}

/** Dark on white in both themes: not every app reads it the other way round. */
function QrCode({ text }: { text: string }) {
  const { size, data } = encode(text, { ecc: "M", border: 0 });
  const path = data
    .flatMap((row, y) =>
      row.map((isDark, x) => (isDark ? `M${x} ${y}h1v1h-1z` : "")),
    )
    .join("");
  return (
    <svg
      role="img"
      aria-label={t("QR code for your authenticator app")}
      viewBox={`0 0 ${size} ${size}`}
      shapeRendering="crispEdges"
      className="size-48 rounded-xl bg-white fill-[#1a1a18] p-3 ring-1 ring-black/5"
    >
      <path d={path} />
    </svg>
  );
}

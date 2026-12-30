"use client";

import type {
  TPasskey,
  TSignInWays,
  TSignedInDevice,
} from "@palaloe/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { ErrorState } from "@/components/error-state";
import { Icon } from "@/components/icon";
import { Page, Section, SettingRow } from "@/components/page";
import { Time } from "@/components/time";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { t, tx } from "@/i18n";
import {
  WAYS_KEY,
  getWays,
  removePasskey,
  signOutDevice,
  startTwoStep,
  turnOffTwoStep,
} from "@/services/account";
import { PasskeyClosed, addPasskey, useCanPasskey } from "@/services/passkeys";
import { useMay } from "@/stores/auth";
import { cn } from "@/utils/classname";
import { type TTwoStepDialog, TwoStepDialog } from "./two-step-dialog";

const saidWhy = (error: unknown) => {
  if (!(error instanceof PasskeyClosed)) toast.error((error as Error).message);
};

/** How you get in, and where you are in now. Everyone's own, whatever their role. */
export function SignInWays() {
  const { data, isError, refetch } = useQuery({
    queryKey: WAYS_KEY,
    queryFn: getWays,
  });
  return (
    <Page narrow>
      {isError && !data ? (
        <ErrorState
          title={t("Couldn't load your sign-in")}
          onRetry={() => void refetch()}
        />
      ) : (
        <>
          <Section id="password" title={t("Password")}>
            <Button asChild variant="outline" size="sm" className="w-fit">
              <Link href="/profile/sign-in/password">
                {t("Change password")}
              </Link>
            </Button>
          </Section>
          {data ? (
            <>
              <Passkeys passkeys={data.passkeys} />
              <TwoStep {...data.twoStep} />
              <Devices devices={data.devices} />
            </>
          ) : (
            [0, 1, 2].map((i) => (
              <Section key={i} title={<Skeleton className="h-4 w-20" />}>
                <Skeleton className="h-9 w-64 max-w-full" />
              </Section>
            ))
          )}
        </>
      )}
    </Page>
  );
}

/** Asked again after each change, which is also how another tab's gets here. */
function useWaysChange<T, V = void>(mutationFn: (what: V) => Promise<T>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => client.invalidateQueries({ queryKey: WAYS_KEY }),
    onError: saidWhy,
  });
}

/** A line about one thing: what it is, a little about it, and one thing to do. */
function Item({
  icon,
  name,
  mark,
  isPale,
  children,
  action,
}: {
  icon: string;
  name: string;
  mark?: string;
  isPale?: boolean;
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <li className="flex min-h-14 items-center gap-3 border-b py-2 first:pt-0 last:border-b-0 last:pb-0">
      <span
        className={cn(
          "bg-muted grid size-9 shrink-0 place-items-center rounded-xl",
          isPale && "opacity-50",
        )}
      >
        <Icon icon={icon} className="size-[1.125rem]" aria-hidden />
      </span>
      <span
        className={cn("flex min-w-0 flex-1 flex-col", isPale && "opacity-60")}
      >
        <span className="flex items-baseline gap-2">
          <span className="truncate text-sm font-medium">{name}</span>
          {mark ? (
            <span className="text-subtle-foreground shrink-0 text-xs">
              {mark}
            </span>
          ) : null}
        </span>
        <span className="text-muted-foreground truncate text-xs">
          {children}
        </span>
      </span>
      {action}
    </li>
  );
}

function Passkeys({ passkeys }: { passkeys: TPasskey[] }) {
  const canPasskey = useCanPasskey();
  const seesDomain = useMay()("app");
  const [removing, setRemoving] = useState<TPasskey | null>(null);
  const add = useWaysChange(addPasskey);
  const remove = useWaysChange((id: string) => removePasskey(id));

  return (
    <Section id="passkeys" title={t("Passkeys")} bodyClassName="gap-4">
      {passkeys.length > 0 ? (
        <ul>
          {passkeys.map((passkey) => {
            // Made at an address this is not at any more.
            const isElsewhere = passkey.host !== window.location.hostname;
            return (
              <Item
                key={passkey.id}
                icon="tabler:fingerprint"
                name={passkey.name}
                isPale={isElsewhere}
                action={
                  <Button
                    variant="ghost"
                    size="xs"
                    className="text-muted-foreground"
                    aria-label={t("Remove {name}", { name: passkey.name })}
                    onClick={() => setRemoving(passkey)}
                  >
                    {t("Remove")}
                  </Button>
                }
              >
                {isElsewhere ? (
                  t("Only at {host}", { host: passkey.host })
                ) : passkey.usedAt ? (
                  <>
                    {tx("Used {time}", {
                      time: <Time value={passkey.usedAt} />,
                    })}
                  </>
                ) : (
                  <>
                    {tx("Added {time}", {
                      time: <Time value={passkey.addedAt} />,
                    })}
                  </>
                )}
              </Item>
            );
          })}
        </ul>
      ) : null}
      {canPasskey ? (
        <Button
          variant="outline"
          size="sm"
          className="w-fit"
          isLoading={add.isPending}
          onClick={() => add.mutate()}
        >
          <Icon icon="tabler:fingerprint" className="size-4" aria-hidden />
          {t("Add a passkey")}
        </Button>
      ) : (
        <p className="text-muted-foreground text-sm">
          {tx("Needs <domain>a domain</domain> with HTTPS.", {
            domain: (text) =>
              seesDomain ? (
                <Link href="/domain" className="underline underline-offset-2">
                  {text}
                </Link>
              ) : (
                text
              ),
          })}
        </p>
      )}
      <ConfirmDialog
        open={!!removing}
        onOpenChange={(open) => !open && !remove.isPending && setRemoving(null)}
        title={t("Remove {name}?", { name: removing?.name })}
        description={t(
          "It no longer signs you in. Delete it on your device as well.",
        )}
        confirmLabel={t("Remove")}
        confirmVariant="destructive"
        isConfirming={remove.isPending}
        onConfirm={() => {
          if (removing)
            remove.mutate(removing.id, { onSettled: () => setRemoving(null) });
        }}
      />
    </Section>
  );
}

function TwoStep({ isOn, codesLeft }: TSignInWays["twoStep"]) {
  const [open, setOpen] = useState<TTwoStepDialog | null>(null);
  const [leaving, setLeaving] = useState(false);
  const off = useWaysChange(turnOffTwoStep);
  const start = useMutation({
    mutationFn: startTwoStep,
    onSuccess: setOpen,
    onError: saidWhy,
  });
  return (
    <Section id="two-step" title={t("Two-step")}>
      <SettingRow label={t("Code from an app")}>
        <Switch
          checked={isOn}
          disabled={start.isPending}
          aria-label={t("Ask for a code after the password")}
          onCheckedChange={(next) => (next ? start.mutate() : setLeaving(true))}
        />
      </SettingRow>
      {isOn ? (
        <SettingRow label={t("Recovery codes")}>
          <span className="flex items-center gap-3">
            <span
              className={cn(
                "text-xs tabular-nums",
                codesLeft < 3 ? "text-warning" : "text-muted-foreground",
              )}
            >
              {t("{n} left", { n: codesLeft })}
            </span>
            <Button
              variant="outline"
              size="xs"
              onClick={() => setOpen("codes")}
            >
              {t("Make new ones")}
            </Button>
          </span>
        </SettingRow>
      ) : null}
      {open ? (
        <TwoStepDialog begin={open} onClose={() => setOpen(null)} />
      ) : null}
      <ConfirmDialog
        open={leaving}
        onOpenChange={(next) => !off.isPending && setLeaving(next)}
        title={t("Turn off two-step?")}
        description={t("Your password alone will be enough.")}
        confirmLabel={t("Turn off")}
        confirmVariant="destructive"
        isConfirming={off.isPending}
        onConfirm={() =>
          off.mutate(undefined, { onSettled: () => setLeaving(false) })
        }
      />
    </Section>
  );
}

function Devices({ devices }: { devices: TSignedInDevice[] }) {
  const out = useWaysChange((id: string | undefined) => signOutDevice(id));
  return (
    <Section id="devices" title={t("Signed in on")} bodyClassName="gap-4">
      <ul>
        {devices.map(({ id, device, isPhone, address, seenAt, isThis }) => (
          <Item
            key={id}
            icon={isPhone ? "solar:smartphone-linear" : "solar:monitor-linear"}
            name={device ?? t("Another program")}
            mark={isThis ? t("this one") : undefined}
            action={
              isThis ? null : (
                <Button
                  variant="ghost"
                  size="xs"
                  className="text-muted-foreground"
                  isLoading={out.isPending && out.variables === id}
                  disabled={out.isPending}
                  onClick={() => out.mutate(id)}
                >
                  {t("Sign out")}
                </Button>
              )
            }
          >
            {isThis ? null : <Time value={seenAt} />}
            {isThis || !address ? null : " · "}
            {address}
          </Item>
        ))}
      </ul>
      {devices.length > 2 ? (
        <Button
          variant="outline"
          size="sm"
          className="w-fit"
          isLoading={out.isPending && out.variables === undefined}
          disabled={out.isPending}
          onClick={() => out.mutate(undefined)}
        >
          {t("Sign out all others")}
        </Button>
      ) : null}
    </Section>
  );
}

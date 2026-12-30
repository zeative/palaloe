"use client";

import {
  type TSignInRequest,
  signInCodeSchema,
  signInSchema,
} from "@palaloe/contracts";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { forgetCached } from "@/components/analytics/cached-query";
import { Icon } from "@/components/icon";
import { Button } from "@/components/ui/button";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/user-shared";
import { t } from "@/i18n";
import { signIn, signInWithCode, signInWithPasskey } from "@/services/account";
import { PasskeyClosed, useCanPasskey } from "@/services/passkeys";
import { type TApiError, leaveTo } from "@/utils/api";
import { FormAlert, SubmitButton } from "../_components/form-parts";

export function LoginForm({
  hasPasskeys,
  next,
}: {
  hasPasskeys: boolean;
  /** Where they go once they are in. */
  next: string;
}) {
  // A full load, so every layout reads the new session.
  const goIn = () => leaveTo(next);
  // A session that ran out leads here as well.
  useEffect(forgetCached, []);
  const [ticket, setTicket] = useState<string | null>(null);
  const canPasskey = useCanPasskey() && hasPasskeys;
  return ticket ? (
    <CodeForm ticket={ticket} onBack={() => setTicket(null)} goIn={goIn} />
  ) : (
    <PasswordForm onHalfway={setTicket} canPasskey={canPasskey} goIn={goIn} />
  );
}

function PasswordForm({
  onHalfway,
  canPasskey,
  goIn,
}: {
  onHalfway: (ticket: string) => void;
  canPasskey: boolean;
  goIn: () => void;
}) {
  const form = useForm<TSignInRequest>({
    resolver: zodResolver(signInSchema),
    defaultValues: { email: "", password: "" },
  });
  const login = useMutation({
    mutationFn: signIn,
    onSuccess: (ticket) => (ticket ? onHalfway(ticket) : goIn()),
  });
  const passkey = useMutation({
    mutationFn: signInWithPasskey,
    onSuccess: goIn,
  });
  // Stays busy until the inbox replaces the page.
  const busy = login.isPending || login.isSuccess;
  const waits = passkey.isPending || passkey.isSuccess;
  const failure = login.error ?? passkey.error;
  const error = failure instanceof PasskeyClosed ? null : failure;

  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit((values) => {
          passkey.reset();
          login.mutate(values);
        })}
        className="flex flex-col gap-4"
        noValidate
        aria-busy={busy || waits}
      >
        <FormAlert>{error?.message ?? null}</FormAlert>
        <FormField
          control={form.control}
          name="email"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Email</FormLabel>
              <FormControl>
                <Input
                  type="email"
                  autoComplete="email"
                  autoFocus
                  disabled={busy || waits}
                  {...field}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="password"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t("Password")}</FormLabel>
              <FormControl>
                <PasswordInput
                  autoComplete="current-password"
                  disabled={busy || waits}
                  {...field}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <div className="mt-1 flex flex-col gap-2">
          <SubmitButton busy={busy}>{t("Sign in")}</SubmitButton>
          {canPasskey ? (
            <Button
              type="button"
              variant="outline"
              className="w-full"
              isLoading={waits}
              disabled={busy}
              onClick={() => {
                login.reset();
                passkey.mutate();
              }}
            >
              <Icon icon="tabler:fingerprint" className="size-4" aria-hidden />
              {t("Use a passkey")}
            </Button>
          ) : null}
        </div>
      </form>
    </Form>
  );
}

const codeOnly = signInCodeSchema.pick({ code: true });

/** After the password: the six digits, or a recovery code when the phone is gone. */
function CodeForm({
  ticket,
  onBack,
  goIn,
}: {
  ticket: string;
  onBack: () => void;
  goIn: () => void;
}) {
  const [isRecovery, setRecovery] = useState(false);
  const form = useForm({
    resolver: zodResolver(codeOnly),
    defaultValues: { code: "" },
  });
  const enter = useMutation({
    mutationFn: ({ code }: { code: string }) =>
      signInWithCode({ ticket, code }),
    onSuccess: goIn,
    onError: (failure) => {
      const { errors, message } = failure as unknown as TApiError;
      if (errors.length === 0) return;
      form.reset({ code: "" });
      form.setError("code", { message }, { shouldFocus: true });
    },
  });
  const busy = enter.isPending || enter.isSuccess;
  const error = enter.error as unknown as TApiError | null;

  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit((values) => enter.mutate(values))}
        className="flex flex-col gap-4"
        noValidate
        aria-busy={busy}
      >
        <FormAlert>
          {error && error.errors.length === 0 ? error.message : null}
        </FormAlert>
        <FormField
          control={form.control}
          name="code"
          render={({ field }) => (
            <FormItem>
              <FormLabel>
                {isRecovery ? t("Recovery code") : t("Code from your app")}
              </FormLabel>
              <FormControl>
                <Input
                  key={String(isRecovery)}
                  autoFocus
                  spellCheck={false}
                  autoComplete={isRecovery ? "off" : "one-time-code"}
                  inputMode={isRecovery ? "text" : "numeric"}
                  maxLength={isRecovery ? 20 : 7}
                  placeholder={isRecovery ? "xxxxx-xxxxx" : "000000"}
                  className="h-11 text-center font-mono text-lg! tracking-[0.2em]"
                  disabled={busy}
                  {...field}
                  onChange={(event) => {
                    field.onChange(event);
                    // The sixth digit is the last there is to do.
                    const digits = event.target.value.replace(/\s/g, "");
                    if (!isRecovery && /^\d{6}$/.test(digits))
                      void form.handleSubmit((values) =>
                        enter.mutate(values),
                      )();
                  }}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <SubmitButton busy={busy}>{t("Sign in")}</SubmitButton>
        <div className="text-muted-foreground touch:text-sm flex justify-between text-xs">
          <button
            type="button"
            className="tap hover:text-foreground focus-visible:ring-ring/50 rounded-sm focus-visible:ring-2 focus-visible:outline-none"
            onClick={onBack}
          >
            {t("Back")}
          </button>
          <button
            type="button"
            className="tap hover:text-foreground focus-visible:ring-ring/50 rounded-sm focus-visible:ring-2 focus-visible:outline-none"
            onClick={() => {
              form.reset({ code: "" });
              setRecovery((now) => !now);
            }}
          >
            {isRecovery ? t("Use the app") : t("Use a recovery code")}
          </button>
        </div>
      </form>
    </Form>
  );
}

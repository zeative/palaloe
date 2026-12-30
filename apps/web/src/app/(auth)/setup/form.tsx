"use client";

import {
  PASSWORD_MIN_LENGTH,
  type TCreateOwnerRequest,
  createOwnerSchema,
} from "@palaloe/contracts";
import { zodResolver } from "@hookform/resolvers/zod";
import { Icon } from "@/components/icon";
import { useMutation } from "@tanstack/react-query";
import { useEffect, useState, useSyncExternalStore } from "react";
import { useForm } from "react-hook-form";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/user-shared";
import { language, t, tx } from "@/i18n";
import { createOwner } from "@/services/account";
import { type TApiError, leaveTo } from "@/utils/api";
import { FormAlert, SubmitButton } from "../_components/form-parts";

/** The log's link carries the code after the #, which no server ever sees. */
const codeInLink = () =>
  new URLSearchParams(window.location.hash.slice(1)).get("code") ?? "";
const noop = () => () => {};

const Mono = ({ children }: { children: string }) => (
  <code className="bg-muted rounded px-1 py-0.5 font-mono whitespace-nowrap">
    {children}
  </code>
);

export function SetupForm({
  codeInEnvironment,
}: {
  /** SETUP_CODE is set, so that is the one it asks for. */
  codeInEnvironment: boolean;
}) {
  const linkedCode = useSyncExternalStore(noop, codeInLink, () => "");
  const form = useForm<TCreateOwnerRequest>({
    resolver: zodResolver(createOwnerSchema),
    defaultValues: { code: "", fullName: "", email: "", password: "" },
  });
  const { setValue, setError } = form;
  // From the link there is nothing to type, unless it turns out to be old.
  const [linkFailed, setLinkFailed] = useState(false);
  const askCode = !linkedCode || linkFailed;
  useEffect(() => {
    if (linkedCode) setValue("code", linkedCode);
  }, [linkedCode, setValue]);

  const create = useMutation({
    mutationFn: createOwner,
    // A full load, so every layout reads the new session.
    onSuccess: () => leaveTo("/get-started"),
    onError: (failure) => {
      const error = failure as unknown as TApiError;
      if (error.errors.some(({ field }) => field === "code")) {
        setLinkFailed(true);
        setError("code", {
          message: codeInEnvironment
            ? t("Not the one. Copy it from there again.")
            : t(
                "Not the one. A restart makes a new one: see the end of the log.",
              ),
        });
      }
    },
  });
  const busy = create.isPending || create.isSuccess;
  const error = create.error as unknown as TApiError | null;
  const codeWrong = error?.errors.some(({ field }) => field === "code");

  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit((values) =>
          create.mutate({ ...values, language: language() }),
        )}
        className="flex flex-col gap-4"
        noValidate
        aria-busy={busy}
      >
        <FormAlert>
          {error && !codeWrong
            ? (error.errors[0]?.message ?? error.message)
            : null}
        </FormAlert>
        <FormField
          control={form.control}
          name="fullName"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t("Your name")}</FormLabel>
              <FormControl>
                <Input
                  autoComplete="name"
                  autoFocus
                  disabled={busy}
                  {...field}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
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
                  disabled={busy}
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
                  autoComplete="new-password"
                  disabled={busy}
                  {...field}
                />
              </FormControl>
              <FormDescription>
                {t("{min} characters or more", { min: PASSWORD_MIN_LENGTH })}
              </FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />
        {askCode ? (
          <FormField
            control={form.control}
            name="code"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t("Setup code")}</FormLabel>
                <FormControl>
                  <Input
                    autoComplete="off"
                    spellCheck={false}
                    placeholder={
                      codeInEnvironment ? undefined : "xxxx-xxxx-xxxx-xxxx"
                    }
                    className="font-mono"
                    disabled={busy}
                    {...field}
                  />
                </FormControl>
                <FormDescription>
                  {codeInEnvironment
                    ? tx("{name} in your environment variables", {
                        name: <Mono>SETUP_CODE</Mono>,
                      })
                    : tx("It's in the log: {command}", {
                        command: <Mono>docker compose logs api</Mono>,
                      })}
                </FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />
        ) : (
          <p className="text-success flex items-center gap-1.5 text-xs">
            <Icon
              icon="solar:check-circle-linear"
              className="size-3.5 shrink-0"
              aria-hidden
            />
            {t("Setup code filled in")}
          </p>
        )}
        <SubmitButton busy={busy}>{t("Create account")}</SubmitButton>
      </form>
    </Form>
  );
}

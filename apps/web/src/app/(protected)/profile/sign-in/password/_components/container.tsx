"use client";

import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { Notice, Page, Section } from "@/components/page";
import { Button } from "@/components/ui/button";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { inWords, t } from "@/i18n";
import { changePassword } from "@/services/account";
import { cn } from "@/utils/classname";
import { PasswordInput, errorMessage } from "@/components/user-shared";
import { getError } from "@/utils/api";

const MIN_LENGTH = 8;

const schema = z
  .object({
    oldPassword: z.string().min(1, "Enter your current password"),
    newPassword: z
      .string()
      .min(MIN_LENGTH, `Use at least ${MIN_LENGTH} characters`),
    confirmPassword: z.string().min(1, "Type the new password again"),
  })
  .refine((d) => d.newPassword !== d.oldPassword, {
    message: "Pick a password different from your current one",
    path: ["newPassword"],
  })
  .refine((d) => d.newPassword === d.confirmPassword, {
    message: "Passwords don't match",
    path: ["confirmPassword"],
  });

type FormValues = z.infer<typeof schema>;

const EXTRAS = [
  (v: string) => /[a-z]/.test(v) && /[A-Z]/.test(v),
  (v: string) => /\d/.test(v),
  (v: string) => /[^A-Za-z0-9]/.test(v),
];

const STRENGTH = inWords(() => [
  { label: t("Weak"), bar: "bg-destructive" },
  { label: t("Fair"), bar: "bg-warning" },
  { label: t("Good"), bar: "bg-success" },
  { label: t("Strong"), bar: "bg-success" },
]);

/** How good it is, in four steps. Length is the rule; the rest is advice. */
function Strength({ value }: { value: string }) {
  const extras = EXTRAS.filter((test) => test(value)).length;
  const level = !value
    ? -1
    : value.length < MIN_LENGTH
      ? 0
      : Math.min(3, extras + (value.length >= 12 ? 1 : 0));
  return (
    <div className="flex items-center gap-3">
      <div className="flex flex-1 gap-1" aria-hidden>
        {STRENGTH().map(({ label }, i) => (
          <span
            key={label}
            className={cn(
              "h-1 flex-1 rounded-full transition-colors",
              i <= level ? STRENGTH()[level].bar : "bg-muted",
            )}
          />
        ))}
      </div>
      <span
        className="text-subtle-foreground shrink-0 text-right text-xs whitespace-nowrap"
        aria-live="polite"
      >
        {level < 1
          ? t("{min} characters or more", { min: MIN_LENGTH })
          : STRENGTH()[level].label}
      </span>
    </div>
  );
}

export default function Container() {
  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { oldPassword: "", newPassword: "", confirmPassword: "" },
    mode: "onTouched",
  });
  const newPassword =
    useWatch({ control: form.control, name: "newPassword" }) ?? "";
  const mutation = useMutation({ mutationFn: changePassword });
  const [formError, setFormError] = useState<string | null>(null);

  const onSubmit = form.handleSubmit((values) => {
    setFormError(null);
    mutation.mutate(
      { oldPassword: values.oldPassword, newPassword: values.newPassword },
      {
        // This session stays; the API ends every other one.
        onSuccess: () => {
          form.reset();
          toast.success(t("Password changed. Other devices are signed out."));
        },
        onError: (err) => {
          const { errors } = getError(err);
          if (errors.some(({ field }) => field === "oldPassword")) {
            form.setError(
              "oldPassword",
              { message: t("That isn't your current password") },
              { shouldFocus: true },
            );
          } else {
            setFormError(errorMessage(err));
          }
        },
      },
    );
  });

  return (
    <Page
      narrow
      title={t("Password")}
      back={{ href: "/profile/sign-in", label: t("Sign-in") }}
      actions={
        <Button
          type="submit"
          form="password"
          size="sm"
          isLoading={mutation.isPending}
        >
          {t("Change it")}
        </Button>
      }
    >
      {formError ? (
        <Notice tone="danger" role="alert">
          {formError}
        </Notice>
      ) : null}
      <Form {...form}>
        <form id="password" onSubmit={onSubmit} noValidate>
          <Section title={t("Now")} bodyClassName="max-w-sm">
            <FormField
              control={form.control}
              name="oldPassword"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t("Current password")}</FormLabel>
                  <FormControl>
                    <PasswordInput autoComplete="current-password" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </Section>
          <Section title={t("New")} bodyClassName="max-w-sm gap-4">
            <FormField
              control={form.control}
              name="newPassword"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t("New password")}</FormLabel>
                  <FormControl>
                    <PasswordInput autoComplete="new-password" {...field} />
                  </FormControl>
                  <Strength value={newPassword} />
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="confirmPassword"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t("Once more")}</FormLabel>
                  <FormControl>
                    <PasswordInput autoComplete="new-password" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </Section>
        </form>
      </Form>
    </Page>
  );
}

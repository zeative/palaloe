"use client";

import Link from "next/link";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Icon } from "@iconify/react";
import { useMutation } from "@tanstack/react-query";
import { PageHeader } from "@/components/page-header";
import { BackLink } from "@/components/analytics/back-link";
import { SectionCard } from "@/components/analytics/section-card";
import { Button } from "@/components/ui/button";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { changePassword } from "@/services/account";
import { cn } from "@/utils/classname";
import { PasswordInput, errorMessage } from "@/components/user-shared";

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
  {
    label: "Upper and lower case letters",
    test: (v: string) => /[a-z]/.test(v) && /[A-Z]/.test(v),
  },
  { label: "A number", test: (v: string) => /\d/.test(v) },
  { label: "A symbol", test: (v: string) => /[^A-Za-z0-9]/.test(v) },
];

const STRENGTH = [
  { label: "Weak", bar: "bg-destructive", text: "text-destructive" },
  { label: "Fair", bar: "bg-warning", text: "text-warning" },
  { label: "Good", bar: "bg-success", text: "text-success" },
  { label: "Strong", bar: "bg-success", text: "text-success" },
];

function Rule({ met, label }: { met: boolean; label: string }) {
  return (
    <li
      className={cn(
        "flex items-center gap-1.5 text-xs",
        met ? "text-foreground" : "text-muted-foreground",
      )}
    >
      <Icon
        icon={met ? "lucide:check" : "lucide:circle"}
        className={cn("size-3.5 shrink-0", met ? "text-success" : "size-2.5")}
        aria-hidden
      />
      {label}
      <span className="sr-only">{met ? "(done)" : "(not yet)"}</span>
    </li>
  );
}

function PasswordHints({ value }: { value: string }) {
  const longEnough = value.length >= MIN_LENGTH;
  const extras = EXTRAS.filter((e) => e.test(value)).length;
  // Length is the requirement; the extras only move the meter.
  const level = !value
    ? -1
    : !longEnough
      ? 0
      : Math.min(3, extras + (value.length >= 12 ? 1 : 0));
  const strength = level >= 0 ? STRENGTH[level] : null;

  return (
    <div className="bg-muted/30 flex flex-col gap-2 rounded-lg border px-3 py-2.5">
      <div className="flex items-center gap-3">
        <div className="flex flex-1 gap-1" aria-hidden>
          {STRENGTH.map((s, i) => (
            <span
              key={s.label}
              className={cn(
                "bg-muted h-1 flex-1 rounded-full",
                strength && i <= level && strength.bar,
              )}
            />
          ))}
        </div>
        <span
          className={cn(
            "w-12 text-right text-xs font-medium",
            strength ? strength.text : "text-muted-foreground",
          )}
          aria-live="polite"
        >
          {strength ? strength.label : "—"}
        </span>
      </div>
      <ul className="flex flex-col gap-1">
        <Rule
          met={longEnough}
          label={`At least ${MIN_LENGTH} characters (required)`}
        />
        {EXTRAS.map((e) => (
          <Rule key={e.label} met={e.test(value)} label={e.label} />
        ))}
      </ul>
    </div>
  );
}

// The API keeps this session and ends every other one.
function SuccessPanel() {
  return (
    <div
      className="flex flex-col items-center gap-3 py-6 text-center"
      role="status"
    >
      <span className="bg-success/10 text-success flex size-12 items-center justify-center rounded-full">
        <Icon icon="lucide:check" className="size-6" aria-hidden />
      </span>
      <div className="flex flex-col gap-1">
        <h2 className="text-base font-semibold">Password changed</h2>
        <p className="text-muted-foreground max-w-sm text-sm">
          You&apos;re still signed in here. Every other device was signed out
          and needs the new password.
        </p>
      </div>
      <Button asChild>
        <Link href="/profile">
          <Icon icon="lucide:arrow-left" className="size-4" aria-hidden />
          Back to profile
        </Link>
      </Button>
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
        onError: (err) => {
          const message = errorMessage(err);
          if (/old password|current password/i.test(message)) {
            form.setError(
              "oldPassword",
              { message: "That isn't your current password" },
              { shouldFocus: true },
            );
          } else {
            setFormError(message);
          }
        },
      },
    );
  });

  return (
    <section className="flex w-full flex-col gap-6">
      <PageHeader
        breadcrumbs={<BackLink href="/profile" label="Profile" />}
        title="Change password"
        description="Every other device is signed out once it's changed."
        className="pb-0"
      />

      <SectionCard
        title={mutation.isSuccess ? "All set" : "New password"}
        description={
          mutation.isSuccess
            ? undefined
            : "Confirm it's you, then choose a new password."
        }
        className="w-full max-w-xl"
      >
        {mutation.isSuccess ? (
          <SuccessPanel />
        ) : (
          <Form {...form}>
            <form
              onSubmit={onSubmit}
              className="flex flex-col gap-5"
              noValidate
            >
              {formError ? (
                <div
                  className="border-destructive/30 bg-destructive/5 flex items-start gap-2 rounded-lg border px-3 py-2.5 text-sm"
                  role="alert"
                >
                  <Icon
                    icon="lucide:alert-circle"
                    className="text-destructive mt-0.5 size-4 shrink-0"
                    aria-hidden
                  />
                  <span>
                    Couldn&apos;t change your password: {formError}. Your
                    entries are still here — try again.
                  </span>
                </div>
              ) : null}

              <FormField
                control={form.control}
                name="oldPassword"
                render={({ field }) => (
                  <FormItem className="space-y-1.5">
                    <FormLabel>Current password</FormLabel>
                    <FormControl>
                      <PasswordInput
                        autoComplete="current-password"
                        {...field}
                      />
                    </FormControl>
                    <FormMessage className="text-xs" />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="newPassword"
                render={({ field }) => (
                  <FormItem className="space-y-1.5">
                    <FormLabel>New password</FormLabel>
                    <FormControl>
                      <PasswordInput autoComplete="new-password" {...field} />
                    </FormControl>
                    <FormMessage className="text-xs" />
                    <PasswordHints value={newPassword} />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="confirmPassword"
                render={({ field }) => (
                  <FormItem className="space-y-1.5">
                    <FormLabel>Confirm new password</FormLabel>
                    <FormControl>
                      <PasswordInput autoComplete="new-password" {...field} />
                    </FormControl>
                    <FormMessage className="text-xs" />
                  </FormItem>
                )}
              />

              <div className="flex flex-col-reverse gap-2 border-t pt-4 sm:flex-row sm:justify-end">
                <Button type="submit" disabled={mutation.isPending}>
                  <Icon
                    icon={
                      mutation.isPending
                        ? "lucide:loader-2"
                        : "lucide:key-round"
                    }
                    className={cn(
                      "size-4",
                      mutation.isPending && "animate-spin",
                    )}
                    aria-hidden
                  />
                  {mutation.isPending
                    ? "Changing password…"
                    : "Change password"}
                </Button>
              </div>
            </form>
          </Form>
        )}
      </SectionCard>
    </section>
  );
}

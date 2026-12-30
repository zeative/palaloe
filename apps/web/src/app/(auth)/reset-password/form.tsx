"use client";

import { resetPasswordSchema } from "@palaloe/contracts";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/button";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { PasswordInput } from "@/components/user-shared";
import { t } from "@/i18n";
import { resetPassword } from "@/services/account";
import type { TApiError } from "@/utils/api";
import { FormAlert, SubmitButton } from "../_components/form-parts";

const schema = resetPasswordSchema.pick({ newPassword: true });

export function ResetPasswordForm({ token }: { token: string }) {
  const form = useForm({
    resolver: zodResolver(schema),
    defaultValues: { newPassword: "" },
  });
  const reset = useMutation({ mutationFn: resetPassword });

  if (reset.isSuccess) {
    return (
      <div role="status" className="flex flex-col gap-4 text-sm">
        <p>{t("Changed. Every device is signed out.")}</p>
        <Button asChild>
          <Link href="/login">{t("Sign in")}</Link>
        </Button>
      </div>
    );
  }

  const error = reset.error as unknown as TApiError | null;
  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit(({ newPassword }) =>
          reset.mutate({ token, newPassword }),
        )}
        className="flex flex-col gap-4"
        noValidate
      >
        <FormAlert>{error?.message ?? null}</FormAlert>
        <FormField
          control={form.control}
          name="newPassword"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t("New password")}</FormLabel>
              <FormControl>
                <PasswordInput
                  autoComplete="new-password"
                  autoFocus
                  {...field}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <SubmitButton busy={reset.isPending}>
          {t("Change password")}
        </SubmitButton>
      </form>
    </Form>
  );
}

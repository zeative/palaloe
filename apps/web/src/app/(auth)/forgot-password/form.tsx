"use client";

import {
  type TForgotPasswordRequest,
  forgotPasswordSchema,
} from "@palaloe/contracts";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { requestPasswordReset } from "@/services/account";
import type { TApiError } from "@/utils/api";
import { FormAlert, SubmitButton } from "../_components/form-parts";

export function ForgotPasswordForm() {
  const form = useForm<TForgotPasswordRequest>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: "" },
  });
  const ask = useMutation({ mutationFn: requestPasswordReset });

  if (ask.isSuccess) {
    return (
      <div role="status" className="flex flex-col gap-2 text-sm">
        <p className="font-medium">Check your email</p>
        <p className="text-muted-foreground">
          If {form.getValues("email")} has an account, a link to choose a new
          password is on its way. It works for 30 minutes. Nothing arrived? An
          owner can set a new password for you under Team.
        </p>
      </div>
    );
  }

  const error = ask.error as unknown as TApiError | null;
  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit(({ email }) => ask.mutate(email))}
        className="flex flex-col gap-5"
        noValidate
      >
        <FormAlert>{error?.message ?? null}</FormAlert>
        <FormField
          control={form.control}
          name="email"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Email</FormLabel>
              <FormControl>
                <Input type="email" autoComplete="email" autoFocus {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <SubmitButton busy={ask.isPending}>Send the link</SubmitButton>
      </form>
    </Form>
  );
}

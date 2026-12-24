"use client";

import { type TSignInRequest, signInSchema } from "@palaloe/contracts";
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
import { PasswordInput } from "@/components/user-shared";
import { signIn } from "@/services/account";
import { type TApiError, leaveTo } from "@/utils/api";
import { FormAlert, SubmitButton } from "../_components/form-parts";

export function LoginForm() {
  const form = useForm<TSignInRequest>({
    resolver: zodResolver(signInSchema),
    defaultValues: { email: "", password: "" },
  });
  const login = useMutation({
    mutationFn: signIn,
    // A full load, so every layout reads the new session.
    onSuccess: () => leaveTo("/inbox"),
  });
  // Stays busy until the inbox replaces the page.
  const busy = login.isPending || login.isSuccess;
  const error = login.error as unknown as TApiError | null;

  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit((values) => login.mutate(values))}
        className="flex flex-col gap-5"
        noValidate
        aria-busy={busy}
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
              <FormLabel>Password</FormLabel>
              <FormControl>
                <PasswordInput
                  autoComplete="current-password"
                  disabled={busy}
                  {...field}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <SubmitButton busy={busy}>
          {busy ? "Signing in…" : "Sign in"}
        </SubmitButton>
      </form>
    </Form>
  );
}

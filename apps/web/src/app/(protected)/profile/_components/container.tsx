"use client";

import { type TUser, updateProfileSchema } from "@palaloe/contracts";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import type { z } from "zod";
import { LanguageSelect, chooseLanguage } from "@/components/language";
import { Page, Section } from "@/components/page";
import { SaveBar } from "@/components/save-bar";
import { Time } from "@/components/time";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { roleName } from "@/constants/features";
import { language, t, tx } from "@/i18n";
import { updateProfile } from "@/services/account";
import { useAuth } from "@/stores/auth";
import { getError } from "@/utils/api";

const schema = updateProfileSchema
  .pick({ fullName: true, email: true })
  .required();

type FormValues = z.input<typeof schema>;

const toValues = ({ fullName, email }: TUser): FormValues => ({
  fullName,
  email,
});

function PersonalInfo({ profile }: { profile: TUser }) {
  const { setUser } = useAuth();
  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: toValues(profile),
  });
  const { isDirty } = form.formState;

  // Refetches only refresh the form when there are no unsaved edits to overwrite.
  useEffect(() => {
    if (!form.formState.isDirty) form.reset(toValues(profile));
  }, [profile, form]);

  useEffect(() => {
    if (!isDirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [isDirty]);

  const save = useMutation({ mutationFn: updateProfile });

  const onSubmit = form.handleSubmit((values) => {
    const fullName = values.fullName.trim();
    const email = values.email.trim();
    const payload = {
      ...(fullName !== profile.fullName ? { fullName } : {}),
      ...(email !== profile.email ? { email } : {}),
    };
    save.mutate(payload, {
      onSuccess: (updated) => {
        setUser(updated);
        form.reset(toValues(updated));
        toast.success(t("Saved"));
      },
      onError: (err) => {
        const { errors, message } = getError(err);
        if (errors.some(({ field }) => field === "email"))
          form.setError("email", { message }, { shouldFocus: true });
        else
          toast.error(t("Couldn't save your profile"), {
            description: message,
          });
      },
    });
  });

  return (
    <Form {...form}>
      <form
        onSubmit={onSubmit}
        className="flex flex-1 flex-col pb-16"
        noValidate
      >
        <Section title={t("You")} bodyClassName="max-w-sm gap-4">
          <FormField
            control={form.control}
            name="fullName"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t("Name")}</FormLabel>
                <FormControl>
                  <Input autoComplete="name" {...field} />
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
                  <Input type="email" autoComplete="email" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </Section>
        <Section id="your-language" title={t("Language")}>
          <LanguageSelect
            value={language()}
            label={t("Your language")}
            onChange={(next) => next && void chooseLanguage(next)}
          />
        </Section>
        <SaveBar
          show={isDirty}
          saving={save.isPending}
          onDiscard={() => form.reset(toValues(profile))}
        />
      </form>
    </Form>
  );
}

export default function Container() {
  const { user } = useAuth();
  return (
    <Page
      narrow
      meta={
        <span className="text-subtle-foreground text-sm">
          {tx("{role}, since {time}", {
            role: roleName(user.role, user.roleName),
            time: <Time value={user.createdAt} as="date" />,
          })}
        </span>
      }
    >
      <PersonalInfo profile={user} />
    </Page>
  );
}

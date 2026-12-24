"use client";

import { useState, type BaseSyntheticEvent, type ReactNode } from "react";
import type { UseFormReturn } from "react-hook-form";
import { z } from "zod";
import { Icon } from "@iconify/react";

import { Button } from "@/components/ui/button";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { contactCategoryLabel } from "@/constants/contact-categories";
import { cn } from "@/utils/classname";
import { ChannelLogo } from "../contact-shared";

/**
 * Sentinel for a stored category the form cannot represent (e.g. `WEB`). It means
 * "leave the stored category alone": the submit omits `category` and both handles,
 * so such a contact is never silently rewritten to WhatsApp.
 */
export const CATEGORY_UNCHANGED = "__unchanged__";

const PHONE_CHARS = /^\+?[\d\s-]+$/;
const IG_USERNAME = /^@?[A-Za-z0-9._]{1,30}$/;

export const contactSchema = z
  .object({
    name: z.string().trim().min(1, "Enter the contact's name"),
    category: z.enum(["WhatsApp", "Instagram", CATEGORY_UNCHANGED]),
    noWhatsapp: z.string().optional(),
    instagramUsername: z.string().optional(),
    email: z.union([
      z.string().trim().email("Enter a valid email, e.g. name@example.com"),
      z.literal(""),
    ]),
    tags: z.array(z.string()).default([]),
  })
  .superRefine((data, ctx) => {
    if (data.category === "WhatsApp") {
      const phone = data.noWhatsapp?.trim() ?? "";
      const digits = phone.replace(/\D/g, "");
      if (!phone) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["noWhatsapp"],
          message: "Enter a WhatsApp number",
        });
      } else if (
        !PHONE_CHARS.test(phone) ||
        digits.length < 8 ||
        digits.length > 15
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["noWhatsapp"],
          message: "Use 8–15 digits with the country code, e.g. 6281234567890",
        });
      }
    }
    if (data.category === "Instagram") {
      const username = data.instagramUsername?.trim() ?? "";
      if (!username) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["instagramUsername"],
          message: "Enter an Instagram username",
        });
      } else if (!IG_USERNAME.test(username)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["instagramUsername"],
          message: "Letters, numbers, dots and underscores only (max 30)",
        });
      }
    }
  });

export type ContactFormValues = z.infer<typeof contactSchema>;
/** `tags` defaults to `[]`, so react-hook-form holds the input type and submits the parsed output. */
export type ContactFormInput = z.input<typeof contactSchema>;
export type FormCategory = ContactFormInput["category"];

export const emptyContactValues = (
  category: FormCategory = "WhatsApp",
): ContactFormInput => ({
  name: "",
  category,
  noWhatsapp: "",
  instagramUsername: "",
  email: "",
  tags: [],
});

export const cleanUsername = (v?: string) => (v ?? "").trim().replace(/^@/, "");

// 5xx bodies carry generic text like "Internal Server Error", so only 4xx messages are shown verbatim.
export const serverMessage = (err: unknown, fallback: string) => {
  const res = (
    err as { response?: { status?: number; data?: { message?: unknown } } }
  )?.response;
  const msg = res?.data?.message;
  if (!res?.status || res.status >= 500) return fallback;
  return typeof msg === "string" && msg.trim() ? msg : fallback;
};

function TagInput({
  value,
  onChange,
  onBlur,
  id,
  invalid,
}: {
  value: string[];
  onChange: (val: string[]) => void;
  onBlur?: () => void;
  id?: string;
  invalid?: boolean;
}) {
  const [draft, setDraft] = useState("");

  const commit = () => {
    const parts = draft
      .split(",")
      .map((p) => p.trim())
      .filter(Boolean);
    if (parts.length)
      onChange(Array.from(new Set([...(value || []), ...parts])));
    setDraft("");
  };

  return (
    <div
      className={cn(
        "border-input bg-background flex min-h-10 flex-wrap items-center gap-1 rounded-md border px-2 py-1.5",
        "focus-within:ring-ring focus-within:ring-2",
        invalid && "border-destructive",
      )}
    >
      {(value || []).map((tag) => (
        <span
          key={tag}
          className="bg-muted inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-xs"
        >
          {tag}
          <button
            type="button"
            onClick={() => onChange(value.filter((t) => t !== tag))}
            className="text-muted-foreground hover:text-foreground focus-visible:ring-ring rounded focus-visible:ring-2 focus-visible:outline-none"
            aria-label={`Remove tag ${tag}`}
          >
            <Icon icon="lucide:x" className="size-3" aria-hidden />
          </button>
        </span>
      ))}
      <input
        id={id}
        className="placeholder:text-muted-foreground min-w-24 flex-1 border-0 bg-transparent px-1 py-0.5 text-sm outline-none"
        placeholder={value?.length ? "Add another…" : "e.g. vip, webinar"}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === ",") {
            e.preventDefault();
            commit();
          } else if (e.key === "Backspace" && !draft && value?.length) {
            onChange(value.slice(0, -1));
          }
        }}
        onBlur={() => {
          commit();
          onBlur?.();
        }}
      />
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="flex flex-col gap-4">
      <legend className="text-muted-foreground mb-3 text-xs font-medium tracking-wide uppercase">
        {title}
      </legend>
      {children}
    </fieldset>
  );
}

/**
 * Fields shared by the add and edit dialogs.
 * `lockedCategory` pins the channel (channel-scoped pages); `storedCategory` names a category
 * the form can't set so it's shown read-only.
 */
export function ContactForm({
  form,
  onSubmit,
  submitLabel,
  pendingLabel,
  pending,
  error,
  onCancel,
  lockedCategory,
  storedCategory,
}: {
  form: UseFormReturn<ContactFormInput, unknown, ContactFormValues>;
  onSubmit: (e?: BaseSyntheticEvent) => Promise<void>;
  submitLabel: string;
  pendingLabel: string;
  pending: boolean;
  error: string | null;
  onCancel: () => void;
  lockedCategory?: "WhatsApp" | "Instagram";
  storedCategory?: string | null;
}) {
  const category = form.watch("category");

  return (
    <Form {...form}>
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-6">
        {error ? (
          <div
            className="border-destructive/30 bg-destructive/5 flex items-start gap-2 rounded-lg border px-3 py-2.5 text-sm"
            role="alert"
          >
            <Icon
              icon="lucide:alert-circle"
              className="text-destructive mt-0.5 size-4 shrink-0"
              aria-hidden
            />
            <span>{error}</span>
          </div>
        ) : null}

        <fieldset disabled={pending} className="flex flex-col gap-6">
          <Section title="Details">
            <FormField
              control={form.control}
              name="name"
              render={({ field }) => (
                <FormItem className="flex flex-col gap-1.5">
                  <FormLabel>Name</FormLabel>
                  <FormControl>
                    <Input
                      placeholder="e.g. Budi Santoso"
                      autoComplete="off"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage className="text-xs" />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="email"
              render={({ field }) => (
                <FormItem className="flex flex-col gap-1.5">
                  <FormLabel>
                    Email{" "}
                    <span className="text-muted-foreground font-normal">
                      (optional)
                    </span>
                  </FormLabel>
                  <FormControl>
                    <Input
                      placeholder="name@example.com"
                      type="email"
                      autoComplete="off"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage className="text-xs" />
                </FormItem>
              )}
            />
          </Section>

          <Section title="Channel">
            <FormField
              control={form.control}
              name="category"
              render={({ field }) => (
                <FormItem className="flex flex-col gap-1.5">
                  <FormLabel>Channel</FormLabel>
                  {field.value === CATEGORY_UNCHANGED || lockedCategory ? (
                    <>
                      <div className="bg-muted/50 flex h-10 items-center gap-2 rounded-md border px-3 text-sm">
                        <ChannelLogo
                          category={
                            field.value === CATEGORY_UNCHANGED
                              ? storedCategory
                              : lockedCategory === "Instagram"
                                ? "INSTAGRAM"
                                : "WHATSAPP"
                          }
                        />
                        {field.value === CATEGORY_UNCHANGED
                          ? contactCategoryLabel(storedCategory)
                          : lockedCategory}
                      </div>
                      <p className="text-muted-foreground text-xs">
                        {field.value === CATEGORY_UNCHANGED
                          ? "This channel can't be changed here, so it stays as is when you save."
                          : `Contacts added here are ${lockedCategory} contacts.`}
                      </p>
                    </>
                  ) : (
                    <Select value={field.value} onValueChange={field.onChange}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="Select a channel" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="WhatsApp">
                          <span className="inline-flex items-center gap-2">
                            <ChannelLogo category="WHATSAPP" />
                            WhatsApp
                          </span>
                        </SelectItem>
                        <SelectItem value="Instagram">
                          <span className="inline-flex items-center gap-2">
                            <ChannelLogo category="INSTAGRAM" />
                            Instagram
                          </span>
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  )}
                  <FormMessage className="text-xs" />
                </FormItem>
              )}
            />

            {category === "WhatsApp" ? (
              <FormField
                control={form.control}
                name="noWhatsapp"
                render={({ field }) => (
                  <FormItem className="flex flex-col gap-1.5">
                    <FormLabel>WhatsApp number</FormLabel>
                    <FormControl>
                      <Input
                        placeholder="6281234567890"
                        inputMode="tel"
                        autoComplete="off"
                        {...field}
                      />
                    </FormControl>
                    <FormDescription className="text-xs">
                      With country code, no leading +.
                    </FormDescription>
                    <FormMessage className="text-xs" />
                  </FormItem>
                )}
              />
            ) : null}

            {category === "Instagram" ? (
              <FormField
                control={form.control}
                name="instagramUsername"
                render={({ field }) => (
                  <FormItem className="flex flex-col gap-1.5">
                    <FormLabel>Instagram username</FormLabel>
                    <div className="relative">
                      <span
                        className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm"
                        aria-hidden
                      >
                        @
                      </span>
                      <FormControl>
                        <Input
                          placeholder="username"
                          autoComplete="off"
                          className="pl-7"
                          {...field}
                        />
                      </FormControl>
                    </div>
                    <FormMessage className="text-xs" />
                  </FormItem>
                )}
              />
            ) : null}
          </Section>

          <Section title="Organise">
            <FormField
              control={form.control}
              name="tags"
              render={({ field, fieldState }) => (
                <FormItem className="flex flex-col gap-1.5">
                  <FormLabel>
                    Tags{" "}
                    <span className="text-muted-foreground font-normal">
                      (optional)
                    </span>
                  </FormLabel>
                  <FormControl>
                    <TagInput
                      value={field.value || []}
                      onChange={field.onChange}
                      onBlur={field.onBlur}
                      invalid={!!fieldState.error}
                    />
                  </FormControl>
                  <FormDescription className="text-xs">
                    Press Enter or comma to add a tag.
                  </FormDescription>
                  <FormMessage className="text-xs" />
                </FormItem>
              )}
            />
          </Section>
        </fieldset>

        <div className="flex flex-col-reverse gap-2 border-t pt-4 sm:flex-row sm:justify-end">
          <Button
            type="button"
            variant="outline"
            onClick={onCancel}
            disabled={pending}
          >
            Cancel
          </Button>
          <Button type="submit" disabled={pending}>
            {pending ? (
              <Icon
                icon="lucide:loader-2"
                className="size-4 animate-spin"
                aria-hidden
              />
            ) : null}
            {pending ? pendingLabel : submitLabel}
          </Button>
        </div>
      </form>
    </Form>
  );
}

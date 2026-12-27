"use client";

import { getError } from "@/utils/api";
import { useState, type BaseSyntheticEvent } from "react";
import type { UseFormReturn } from "react-hook-form";
import { z } from "zod";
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
import { DialogFooter } from "@/components/ui/dialog";
import { Segmented } from "@/components/ui/segmented";
import { cn } from "@/utils/classname";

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
    category: z.enum(["WhatsApp", "Instagram", "Email", CATEGORY_UNCHANGED]),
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
    if (data.category === "Email" && !data.email) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["email"],
        message: "Enter an email address",
      });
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
/** The API's name for each channel. */
export const CATEGORY = {
  WhatsApp: "WHATSAPP",
  Instagram: "INSTAGRAM",
  Email: "EMAIL",
} as const;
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
  const { status, message } = getError(err);
  return status && status < 500 ? message : fallback;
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
        "border-input bg-background hover:border-subtle-foreground/45 flex min-h-9 flex-wrap items-center gap-1 rounded-md border px-2 py-1 transition-[border-color,box-shadow]",
        "focus-within:border-subtle-foreground focus-within:ring-ring/8 focus-within:ring-3",
        invalid && "border-destructive",
      )}
    >
      {(value || []).map((tag) => (
        <span
          key={tag}
          className="bg-accent inline-flex h-5 items-center gap-1 rounded-[5px] px-1.5 text-xs"
        >
          {tag}
          <button
            type="button"
            onClick={() => onChange(value.filter((t) => t !== tag))}
            className="text-muted-foreground hover:text-foreground focus-visible:ring-ring rounded focus-visible:ring-2 focus-visible:outline-none"
            aria-label={`Remove tag ${tag}`}
          >
            <Icon icon="solar:close-linear" className="size-3" aria-hidden />
          </button>
        </span>
      ))}
      <input
        id={id}
        className="placeholder:text-subtle-foreground min-w-24 flex-1 border-0 bg-transparent px-1 py-0.5 text-sm outline-none"
        placeholder={value?.length ? "" : "vip, reseller"}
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

/**
 * Fields shared by the add and edit dialogs.
 * `lockedCategory` pins the channel (channel-scoped pages).
 */
export function ContactForm({
  form,
  onSubmit,
  submitLabel,
  pending,
  error,
  onCancel,
  lockedCategory,
}: {
  form: UseFormReturn<ContactFormInput, unknown, ContactFormValues>;
  onSubmit: (e?: BaseSyntheticEvent) => Promise<void>;
  submitLabel: string;
  pending: boolean;
  error: string | null;
  onCancel: () => void;
  lockedCategory?: Exclude<FormCategory, typeof CATEGORY_UNCHANGED>;
}) {
  const category = form.watch("category");

  return (
    <Form {...form}>
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        <fieldset disabled={pending} className="flex flex-col gap-4">
          <FormField
            control={form.control}
            name="name"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Name</FormLabel>
                <FormControl>
                  <Input autoComplete="off" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          {lockedCategory ||
          form.getValues("category") === CATEGORY_UNCHANGED ? null : (
            <FormField
              control={form.control}
              name="category"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Channel</FormLabel>
                  <Segmented
                    label="Channel"
                    value={field.value}
                    onChange={field.onChange}
                    options={[
                      { value: "WhatsApp", label: "WhatsApp" },
                      { value: "Instagram", label: "Instagram" },
                      { value: "Email", label: "Email" },
                    ]}
                  />
                </FormItem>
              )}
            />
          )}
          {category === "WhatsApp" ? (
            <FormField
              control={form.control}
              name="noWhatsapp"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>WhatsApp number</FormLabel>
                  <FormControl>
                    <Input
                      placeholder="62 812 3456 7890"
                      inputMode="tel"
                      autoComplete="off"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          ) : null}
          {category === "Instagram" ? (
            <FormField
              control={form.control}
              name="instagramUsername"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Instagram username</FormLabel>
                  <FormControl>
                    <Input
                      placeholder="@username"
                      autoComplete="off"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          ) : null}
          <FormField
            control={form.control}
            name="email"
            render={({ field }) => (
              <FormItem>
                <FormLabel>
                  Email{" "}
                  {category === "Email" ? null : (
                    <span className="text-subtle-foreground font-normal">
                      optional
                    </span>
                  )}
                </FormLabel>
                <FormControl>
                  <Input type="email" autoComplete="off" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="tags"
            render={({ field, fieldState }) => (
              <FormItem>
                <FormLabel>
                  Tags{" "}
                  <span className="text-subtle-foreground font-normal">
                    optional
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
                <FormMessage />
              </FormItem>
            )}
          />
        </fieldset>
        {error ? (
          <p role="alert" className="text-destructive text-xs">
            {error}
          </p>
        ) : null}
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onCancel}
            disabled={pending}
          >
            Cancel
          </Button>
          <Button type="submit" size="sm" isLoading={pending}>
            {submitLabel}
          </Button>
        </DialogFooter>
      </form>
    </Form>
  );
}

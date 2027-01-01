"use client";

import { variableName } from "@palaloe/contracts";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import {
  SNIPPET_CHANNEL_META,
  SNIPPET_KEY,
} from "@/components/snippets/channel-meta";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogCancel,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { Textarea } from "@/components/ui/textarea";
import { VariableMenu } from "@/components/variables";
import { language, t } from "@/i18n";
import { useMetaChoice } from "@/services/channels";
import { createSnippet, updateSnippet } from "@/services/snippet";
import type { TSnippet, TSnippetAttachment } from "@/services/snippet/types";
import { AttachmentField } from "./attachment-field";

const schema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, "Give the snippet a name.")
      .max(100, "Keep the name under 100 characters."),
    shortcut: z
      .string()
      .trim()
      .transform((v) => v.replace(/^\/+/, "").toLowerCase())
      .pipe(
        z
          .string()
          .min(1, "Pick the word you'll type after /.")
          .max(32, "Keep the shortcut under 32 characters.")
          .regex(
            /^[a-z0-9_-]+$/,
            "Use only letters, numbers, - and _ (no spaces).",
          ),
      ),
    content: z.string().max(4096, "Messages can be up to 4,096 characters."),
    attachments: z.array(z.custom<TSnippetAttachment>()).max(10),
    channel: z.enum(["ALL", "WHATSAPP", "INSTAGRAM"]),
  })
  .refine((v) => v.content.trim().length > 0 || v.attachments.length > 0, {
    path: ["content"],
    message: "Write a message or attach at least one file.",
  });
type FormInput = z.input<typeof schema>;
type Values = z.output<typeof schema>;

function errorMessage(e: unknown, fallback: string) {
  const msg = (e as { message?: string } | null)?.message;
  return msg && msg !== t("Something went wrong") ? msg : fallback;
}

/** What a new snippet can start with. */
export type TSnippetStart = Pick<TSnippet, "title" | "shortcut" | "content">;

export function SnippetDialog({
  open,
  snippet,
  start,
  onOpenChange,
}: {
  open: boolean;
  snippet: TSnippet | null;
  start?: TSnippetStart;
  onOpenChange: (open: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const isEdit = !!snippet;
  const channels = useMetaChoice();
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const busy = saving || uploading;
  const message = useRef<HTMLTextAreaElement | null>(null);

  const form = useForm<FormInput, unknown, Values>({
    resolver: zodResolver(schema),
    mode: "onTouched",
    defaultValues: snippet
      ? {
          title: snippet.title,
          shortcut: snippet.shortcut,
          content: snippet.content,
          attachments: snippet.attachments,
          channel: snippet.channel,
        }
      : {
          title: start?.title ?? "",
          shortcut: start?.shortcut ?? "",
          content: start?.content ?? "",
          attachments: [],
          channel: "ALL",
        },
  });

  const onSubmit = form.handleSubmit(async (values) => {
    setSaving(true);
    try {
      const body = { ...values, title: values.title.trim() };
      if (snippet) await updateSnippet(snippet.id, body);
      else await createSnippet(body);
      if (!snippet)
        toast.success(
          t("Type /{shortcut} in a chat to use it", {
            shortcut: values.shortcut,
          }),
        );
      await queryClient.invalidateQueries({ queryKey: SNIPPET_KEY });
      onOpenChange(false);
    } catch (e) {
      const status = (e as { status?: number } | null)?.status;
      if (status === 409) {
        form.setError("shortcut", {
          message: t("Another snippet already uses this shortcut."),
        });
      } else {
        const errors =
          (e as { errors?: { field?: string; message: string }[] } | null)
            ?.errors ?? [];
        for (const err of errors) {
          if (err.field && err.field in values)
            form.setError(err.field as keyof FormInput, {
              message: err.message,
            });
        }
        toast.error(errorMessage(e, t("Couldn't save the snippet.")));
      }
    } finally {
      setSaving(false);
    }
  });

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent
        className="max-w-lg"
        aria-describedby={undefined}
        onInteractOutside={(e) => busy && e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>
            {isEdit ? t("Edit snippet") : t("New snippet")}
          </DialogTitle>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField
                control={form.control}
                name="title"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t("Name")}</FormLabel>
                    <FormControl>
                      <Input
                        placeholder={t("Greeting")}
                        disabled={saving}
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="shortcut"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t("Shortcut")}</FormLabel>
                    <FormControl>
                      <div className="relative">
                        <span className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm">
                          /
                        </span>
                        <Input
                          placeholder={t("hello|what a snippet is called by")}
                          className="pl-6"
                          autoCapitalize="none"
                          autoCorrect="off"
                          spellCheck={false}
                          disabled={saving}
                          {...field}
                          onChange={(e) =>
                            field.onChange(
                              e.target.value.replace(/\s/g, "-").toLowerCase(),
                            )
                          }
                        />
                      </div>
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            {channels.length > 0 ? (
              <FormField
                control={form.control}
                name="channel"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t("Channel")}</FormLabel>
                    <Segmented
                      wide
                      label={t("Channel")}
                      value={field.value ?? "ALL"}
                      onChange={field.onChange}
                      disabled={saving}
                      options={(["ALL", ...channels] as const).map((value) => ({
                        value,
                        label:
                          value === "ALL"
                            ? t("All")
                            : SNIPPET_CHANNEL_META()[value].label,
                      }))}
                    />
                    <FormMessage />
                  </FormItem>
                )}
              />
            ) : null}

            <FormField
              control={form.control}
              name="content"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t("Message")}</FormLabel>
                  <FormControl>
                    <Textarea
                      placeholder={t("Hi {name}! How can we help?", {
                        name: `{${variableName("name", language())}}`,
                      })}
                      className="max-h-[40vh] min-h-28"
                      disabled={saving}
                      {...field}
                      ref={(el) => {
                        field.ref(el);
                        message.current = el;
                      }}
                    />
                  </FormControl>
                  <VariableMenu
                    field={message}
                    value={field.value}
                    onChange={field.onChange}
                    disabled={saving}
                  />
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="attachments"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t("Attachments")}</FormLabel>
                  <AttachmentField
                    value={field.value}
                    onChange={(next) => {
                      field.onChange(next);
                      void form.trigger("content");
                    }}
                    onUploadingChange={setUploading}
                    disabled={saving}
                  />
                  <FormMessage />
                </FormItem>
              )}
            />

            <DialogFooter>
              <DialogCancel
                onClick={() => onOpenChange(false)}
                disabled={busy}
              />
              <Button type="submit" size="sm" disabled={busy} isLoading={busy}>
                {isEdit ? t("Save") : t("Add")}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

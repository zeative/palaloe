"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Icon } from "@iconify/react";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import {
  SNIPPET_CHANNEL_META,
  SNIPPET_CHANNELS,
  SNIPPET_KEY,
} from "@/components/snippets/channel-meta";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import { Textarea } from "@/components/ui/textarea";
import { createSnippet, updateSnippet } from "@/services/snippet";
import type {
  TSnippet,
  TSnippetAttachment,
  TSnippetChannel,
} from "@/services/snippet/types";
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
  return msg && msg !== "Something went wrong" ? msg : fallback;
}

export function SnippetDialog({
  open,
  snippet,
  onOpenChange,
}: {
  open: boolean;
  snippet: TSnippet | null;
  onOpenChange: (open: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const isEdit = !!snippet;
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const busy = saving || uploading;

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
          title: "",
          shortcut: "",
          content: "",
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
      toast.success(
        snippet
          ? "Snippet saved."
          : `Snippet added. Type /${values.shortcut} in a chat to use it.`,
      );
      await queryClient.invalidateQueries({ queryKey: SNIPPET_KEY });
      onOpenChange(false);
    } catch (e) {
      const status = (e as { status?: number } | null)?.status;
      if (status === 409) {
        form.setError("shortcut", {
          message: "Another snippet already uses this shortcut.",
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
        toast.error(errorMessage(e, "Couldn't save the snippet."));
      }
    } finally {
      setSaving(false);
    }
  });

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent
        className="max-h-[92vh] max-w-2xl overflow-y-auto"
        onInteractOutside={(e) => busy && e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>{isEdit ? "Edit snippet" : "New snippet"}</DialogTitle>
          <DialogDescription>
            A ready reply for chats. Type / and the shortcut in the reply box to
            drop it in, then edit before sending.
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={onSubmit} className="flex flex-col gap-5" noValidate>
            <div className="grid gap-5 sm:grid-cols-2">
              <FormField
                control={form.control}
                name="title"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Name</FormLabel>
                    <FormControl>
                      <Input
                        placeholder="e.g. Opening greeting"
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
                    <FormLabel>Shortcut</FormLabel>
                    <FormControl>
                      <div className="relative">
                        <span className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm">
                          /
                        </span>
                        <Input
                          placeholder="greeting"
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

            <FormField
              control={form.control}
              name="channel"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Channel</FormLabel>
                  <Select
                    value={field.value}
                    onValueChange={(v) => field.onChange(v as TSnippetChannel)}
                    disabled={saving}
                  >
                    <FormControl>
                      <SelectTrigger className="w-full sm:w-60">
                        <SelectValue />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {SNIPPET_CHANNELS.map((c) => (
                        <SelectItem key={c} value={c}>
                          <Icon
                            icon={SNIPPET_CHANNEL_META[c].icon}
                            className="size-4"
                            aria-hidden
                          />
                          {SNIPPET_CHANNEL_META[c].label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormDescription className="text-xs">
                    Where this snippet shows up when you type /.
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="content"
              render={({ field }) => (
                <FormItem>
                  <div className="flex items-baseline justify-between gap-3">
                    <FormLabel>Message</FormLabel>
                    <span className="text-muted-foreground text-xs tabular-nums">
                      {field.value.length.toLocaleString("en-US")}/4,096
                    </span>
                  </div>
                  <FormControl>
                    <Textarea
                      placeholder="Hi! Thanks for reaching out…"
                      className="max-h-[40vh] min-h-[160px] leading-relaxed"
                      disabled={saving}
                      {...field}
                    />
                  </FormControl>
                  <FormDescription className="text-xs">
                    WhatsApp formatting works: *bold*, _italic_, ~strike~.
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="attachments"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Attachments</FormLabel>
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

            <DialogFooter className="border-t pt-4">
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={busy}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                {saving ? (
                  <Icon
                    icon="lucide:loader-2"
                    className="size-4 animate-spin"
                    aria-hidden
                  />
                ) : null}
                {saving
                  ? "Saving…"
                  : uploading
                    ? "Uploading files…"
                    : isEdit
                      ? "Save changes"
                      : "Add snippet"}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

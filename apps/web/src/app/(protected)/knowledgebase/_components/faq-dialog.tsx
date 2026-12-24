"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Icon } from "@iconify/react";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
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
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  createKnowledgeDocument,
  updateKnowledgeDocument,
} from "@/services/knowledge-document";
import { KB_KEY, errorMessage, fieldErrors, type KnowledgeEntry } from "./api";

const schema = z.object({
  question: z
    .string()
    .trim()
    .min(1, "Write the question a customer would ask."),
  answer: z
    .string()
    .trim()
    .min(1, "Write the answer the AI agent should give."),
  isActive: z.boolean(),
});
type Values = z.infer<typeof schema>;

export function FaqDialog({
  open,
  entry,
  onOpenChange,
  onSaved,
}: {
  open: boolean;
  entry: KnowledgeEntry | null;
  onOpenChange: (open: boolean) => void;
  onSaved: (id: string) => void;
}) {
  const queryClient = useQueryClient();
  const isEdit = !!entry;
  const [saving, setSaving] = useState(false);

  const form = useForm<Values>({
    resolver: zodResolver(schema),
    mode: "onTouched",
    defaultValues: entry
      ? {
          question: entry.question,
          answer: entry.content,
          isActive: entry.isActive,
        }
      : { question: "", answer: "", isActive: true },
  });

  const { dirtyFields } = form.formState;
  const reindexes = isEdit && (!!dirtyFields.question || !!dirtyFields.answer);

  const onSubmit = form.handleSubmit(async (values) => {
    setSaving(true);
    try {
      const question = values.question.trim();
      let id = entry?.id ?? "";
      let reindexed = true;
      if (!entry) {
        const res = await createKnowledgeDocument({
          title: question,
          content: values.answer,
          type: "FAQ",
          question,
          isActive: values.isActive,
        });
        id = res.content?.id ?? "";
      } else {
        // Send only what changed: any question/answer write makes the server re-embed the FAQ.
        const patch: {
          title?: string;
          question?: string;
          content?: string;
          isActive?: boolean;
        } = {};
        if (dirtyFields.question) {
          patch.title = question;
          patch.question = question;
        }
        if (dirtyFields.answer) patch.content = values.answer;
        if (dirtyFields.isActive) patch.isActive = values.isActive;
        if (Object.keys(patch).length === 0) {
          onOpenChange(false);
          return;
        }
        reindexed = patch.question !== undefined || patch.content !== undefined;
        await updateKnowledgeDocument(entry.id, patch);
      }
      toast.success(
        !entry
          ? "FAQ added. Indexing it for the AI agent…"
          : reindexed
            ? "Changes saved. Re-indexing the FAQ…"
            : "Changes saved.",
      );
      await queryClient.invalidateQueries({ queryKey: KB_KEY });
      onOpenChange(false);
      if (id) onSaved(id);
    } catch (e) {
      for (const err of fieldErrors(e)) {
        if (err.field === "question" || err.field === "title")
          form.setError("question", { message: err.message });
        if (err.field === "content")
          form.setError("answer", { message: err.message });
      }
      toast.error(errorMessage(e, "Couldn't save the FAQ."));
    } finally {
      setSaving(false);
    }
  });

  return (
    <Dialog open={open} onOpenChange={(next) => !saving && onOpenChange(next)}>
      <DialogContent
        className="max-w-2xl"
        onInteractOutside={(e) => saving && e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>{isEdit ? "Edit FAQ" : "New FAQ"}</DialogTitle>
          <DialogDescription>
            When a customer asks something close to this question, the AI agent
            answers with this text.
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={onSubmit} className="flex flex-col gap-5" noValidate>
            <FormField
              control={form.control}
              name="question"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Question</FormLabel>
                  <FormControl>
                    <Input
                      placeholder="e.g. How much is the membership?"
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
              name="answer"
              render={({ field }) => (
                <FormItem>
                  <div className="flex items-baseline justify-between gap-3">
                    <FormLabel>Answer</FormLabel>
                    <span className="text-muted-foreground text-xs tabular-nums">
                      {field.value.length.toLocaleString("en-US")} characters
                    </span>
                  </div>
                  <FormControl>
                    <Textarea
                      placeholder="Write the full answer, including any links or steps…"
                      className="max-h-[45vh] min-h-[220px] leading-relaxed"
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
              name="isActive"
              render={({ field }) => (
                <FormItem className="flex flex-row items-center justify-between gap-4 rounded-lg border px-4 py-3">
                  <div className="flex flex-col gap-0.5">
                    <FormLabel className="text-sm font-medium">
                      Active
                    </FormLabel>
                    <FormDescription className="text-xs">
                      Inactive FAQs are removed from the AI&apos;s knowledge
                      until you switch them back on.
                    </FormDescription>
                  </div>
                  <FormControl>
                    <Switch
                      checked={field.value}
                      onCheckedChange={field.onChange}
                      disabled={saving}
                    />
                  </FormControl>
                </FormItem>
              )}
            />

            <DialogFooter className="flex-col gap-3 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-muted-foreground text-xs">
                {reindexes
                  ? "Saving re-indexes this FAQ. It's briefly unavailable to the AI agent."
                  : null}
              </p>
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => onOpenChange(false)}
                  disabled={saving}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={saving}>
                  {saving ? (
                    <Icon
                      icon="lucide:loader-2"
                      className="size-4 animate-spin"
                      aria-hidden
                    />
                  ) : null}
                  {saving ? "Saving…" : isEdit ? "Save changes" : "Add FAQ"}
                </Button>
              </div>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

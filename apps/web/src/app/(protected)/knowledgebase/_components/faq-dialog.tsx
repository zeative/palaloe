"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import {
  Dialog,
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
  question: startWith = "",
  onOpenChange,
  onSaved,
}: {
  open: boolean;
  entry: KnowledgeEntry | null;
  /** What a new one starts with. */
  question?: string;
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
      : { question: startWith, answer: "", isActive: true },
  });

  const { dirtyFields } = form.formState;

  const onSubmit = form.handleSubmit(async (values) => {
    setSaving(true);
    try {
      const question = values.question.trim();
      let id = entry?.id ?? "";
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
        await updateKnowledgeDocument(entry.id, patch);
      }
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
        className="max-w-xl"
        aria-describedby={undefined}
        onInteractOutside={(e) => saving && e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>{isEdit ? "Edit FAQ" : "New FAQ"}</DialogTitle>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
            <FormField
              control={form.control}
              name="question"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Question</FormLabel>
                  <FormControl>
                    <Input
                      placeholder="How long does delivery take?"
                      autoFocus={!startWith}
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
                  <FormLabel>Answer</FormLabel>
                  <FormControl>
                    <Textarea
                      placeholder="What you would reply"
                      className="max-h-[45vh] min-h-36"
                      autoFocus={!!startWith}
                      disabled={saving}
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <DialogFooter className="items-center">
              <FormField
                control={form.control}
                name="isActive"
                render={({ field }) => (
                  <FormItem className="mr-auto flex-row items-center gap-2">
                    <FormControl>
                      <Switch
                        checked={field.value}
                        onCheckedChange={field.onChange}
                        disabled={saving}
                      />
                    </FormControl>
                    <FormLabel className="font-normal">
                      The AI uses it
                    </FormLabel>
                  </FormItem>
                )}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onOpenChange(false)}
                disabled={saving}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={saving}
                isLoading={saving}
              >
                {isEdit ? "Save" : "Add"}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

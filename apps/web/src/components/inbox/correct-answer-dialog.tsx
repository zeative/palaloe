"use client";

import { crmCorrectionSchema } from "@palaloe/contracts";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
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
import { Textarea } from "@/components/ui/textarea";
import { type TChatMessage, useCorrectAnswer } from "@/services/inbox";
import type { TApiError } from "@/utils/api";

/**
 * Teaches the AI: what it should have said, filed as an FAQ. The message the
 * customer got is not changed, so the dialog says so.
 */
export function CorrectAnswerDialog({
  chatId,
  message,
  question,
  onClose,
}: {
  chatId: string;
  message: TChatMessage;
  /** What the customer asked, as a starting point. */
  question: string;
  onClose: () => void;
}) {
  const correct = useCorrectAnswer(chatId);
  const form = useForm({
    resolver: zodResolver(crmCorrectionSchema),
    defaultValues: {
      question: question.slice(0, 500),
      answer: message.content,
    },
  });

  const save = form.handleSubmit((data) =>
    correct.mutate(
      { messageId: message.id, ...data },
      {
        onSuccess: () => {
          toast.success(
            "Saved as an FAQ. The AI uses it from the next question on.",
          );
          onClose();
        },
        onError: (error) =>
          toast.error((error as unknown as TApiError).message),
      },
    ),
  );

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && !correct.isPending && onClose()}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {message.correctedFaqId
              ? "Change the correction"
              : "Correct this answer"}
          </DialogTitle>
          <DialogDescription>
            Write what the AI should say next time. The customer&apos;s chat
            stays as it is.
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form
            id="correct-answer"
            onSubmit={save}
            className="flex flex-col gap-4"
          >
            <FormField
              control={form.control}
              name="question"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>When a customer asks</FormLabel>
                  <FormControl>
                    <Input {...field} />
                  </FormControl>
                  <FormDescription>
                    Word it as a general question: the AI matches similar ones
                    too.
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="answer"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>The AI should answer</FormLabel>
                  <FormControl>
                    <Textarea rows={6} {...field} />
                  </FormControl>
                  <FormDescription>
                    Leave out names: any customer can get this answer.
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
          </form>
        </Form>
        <DialogFooter>
          <Button
            variant="outline"
            onClick={onClose}
            disabled={correct.isPending}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            form="correct-answer"
            disabled={correct.isPending}
          >
            {correct.isPending ? "Saving…" : "Save as FAQ"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

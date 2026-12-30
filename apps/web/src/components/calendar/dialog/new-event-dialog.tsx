import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { addHours, isSameDay, startOfHour } from "date-fns";
import { Icon } from "@/components/icon";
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
import { Form } from "@/components/ui/form";
import { errorMessage, useCreateCalendarEvent } from "../use-calendar-events";
import { nowWib } from "../wib";
import {
  EventFormFields,
  eventFormSchema,
  toFormValues,
  toInstants,
  type EventFormValues,
} from "./event-form";
import { t } from "@/i18n";

// Today starts at the next full hour; any other day at 09:00.
export function defaultStartFor(day: Date) {
  const now = nowWib();
  if (isSameDay(day, now)) return startOfHour(addHours(now, 1));
  const start = new Date(day);
  start.setHours(9, 0, 0, 0);
  return start;
}

function NewEventForm({ start, onDone }: { start: Date; onDone: () => void }) {
  const create = useCreateCalendarEvent();
  const form = useForm<EventFormValues>({
    resolver: zodResolver(eventFormSchema),
    mode: "onTouched",
    defaultValues: toFormValues({ start, end: addHours(start, 1) }),
  });

  const onSubmit = (values: EventFormValues) => {
    create.mutate(
      {
        title: values.title,
        link: values.link || undefined,
        color: values.color,
        ...toInstants(values),
      },
      {
        onSuccess: () => {
          toast.success(
            t('"{name}" added to the calendar', { name: values.title }),
          );
          onDone();
        },
        onError: (err) =>
          toast.error(errorMessage(err, t("Couldn't create the event")), {
            description: t("Your details are still in the form."),
          }),
      },
    );
  };

  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit(onSubmit)}
        noValidate
        className="flex flex-col gap-6"
      >
        <EventFormFields form={form} disabled={create.isPending} />
        <DialogFooter className="border-t">
          <Button
            type="button"
            variant="outline"
            onClick={onDone}
            disabled={create.isPending}
          >
            {t("Cancel")}
          </Button>
          <Button type="submit" disabled={create.isPending}>
            {create.isPending ? (
              <Icon
                icon="solar:loader-linear"
                className="size-4 animate-spin"
                aria-hidden
              />
            ) : null}
            {create.isPending ? t("Creating…") : t("Create event")}
          </Button>
        </DialogFooter>
      </form>
    </Form>
  );
}

export function NewEventDialog({
  start,
  onClose,
}: {
  start: Date | null;
  onClose: () => void;
}) {
  // Keeps the form on screen while the dialog animates out after `start` is cleared.
  const [shown, setShown] = useState(start);
  if (start && start !== shown) setShown(start);

  return (
    <Dialog open={!!start} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader className="pb-0">
          <DialogTitle>{t("New event")}</DialogTitle>
          <DialogDescription>
            {t(
              "Add a meeting to the team calendar. It isn't sent to Google Calendar.",
            )}
          </DialogDescription>
        </DialogHeader>
        {/* DialogContent unmounts on close, so every open starts from fresh defaults. */}
        {shown ? <NewEventForm start={shown} onDone={onClose} /> : null}
      </DialogContent>
    </Dialog>
  );
}

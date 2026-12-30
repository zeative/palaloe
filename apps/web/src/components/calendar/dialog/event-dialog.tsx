import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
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
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { MEETING_STATUS, MeetingLink, StatusBadge } from "../calendar-event";
import type { CalendarEvent } from "../calendar-types";
import {
  errorMessage,
  useDeleteCalendarEvent,
  useSetMeetingStatus,
  useUpdateCalendarEvent,
} from "../use-calendar-events";
import { formatRange } from "../wib";
import {
  EventFormFields,
  eventFormSchema,
  toFormValues,
  toInstants,
  type EventFormValues,
} from "./event-form";
import { inWords, t, tx } from "@/i18n";
import { format } from "@/i18n/dates";

type Confirm = "delete" | "cancel";

const CONFIRM = inWords(
  (): Record<Confirm, { title: string; button: string; pending: string }> => ({
    delete: {
      title: t("Delete this event?"),
      button: t("Delete event"),
      pending: t("Deleting…"),
    },
    cancel: {
      title: t("Cancel this meeting?"),
      button: t("Cancel meeting"),
      pending: t("Canceling…"),
    },
  }),
);

function confirmBody(action: Confirm, event: CalendarEvent) {
  return [
    action === "delete"
      ? t("It's removed from the calendar for everyone and can't be restored.")
      : t("It stays on the calendar marked as canceled."),
    event.onGoogleCalendar && t("Its Google Calendar invite is removed too."),
    action === "cancel" &&
      event.hasContact &&
      t("The contact's label is updated."),
  ]
    .filter(Boolean)
    .join(" ");
}

function EventContext({ event }: { event: CalendarEvent }) {
  const showLink = !!event.link && event.status === "SCHEDULED";
  if (!showLink && !event.onGoogleCalendar && !event.hasContact) return null;

  return (
    <div className="bg-muted/30 text-muted-foreground flex flex-col gap-2.5 rounded-lg border p-3 text-xs">
      {showLink && event.link ? (
        <MeetingLink link={event.link} className="text-sm" />
      ) : null}
      {event.onGoogleCalendar ? (
        <p className="flex items-start gap-2">
          <Icon
            icon="logos:google-calendar"
            className="mt-px size-4 shrink-0"
            aria-hidden
          />
          <span>
            {tx(
              "<b>On Google Calendar.</b> Canceling or deleting removes it there too. Edits made here aren't sent to Google Calendar.",
              {
                b: (text) => (
                  <span className="text-foreground font-medium">{text}</span>
                ),
              },
            )}
          </span>
        </p>
      ) : null}
      {event.hasContact ? (
        <p className="flex items-start gap-2">
          <Icon
            icon="solar:user-rounded-linear"
            className="mt-px size-4 shrink-0"
            aria-hidden
          />
          <span>
            {tx(
              "<b>Booked from a customer chat.</b> Completing or canceling updates that contact's label.",
              {
                b: (text) => (
                  <span className="text-foreground font-medium">{text}</span>
                ),
              },
            )}
          </span>
        </p>
      ) : null}
    </div>
  );
}

function EventDialogBody({
  event,
  onDone,
}: {
  event: CalendarEvent;
  onDone: () => void;
}) {
  const update = useUpdateCalendarEvent();
  const remove = useDeleteCalendarEvent();
  const setStatus = useSetMeetingStatus();
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [completing, setCompleting] = useState(false);

  const form = useForm<EventFormValues>({
    resolver: zodResolver(eventFormSchema),
    mode: "onTouched",
    defaultValues: toFormValues(event),
  });

  const busy = update.isPending || remove.isPending || setStatus.isPending;

  const onSubmit = (values: EventFormValues) => {
    update.mutate(
      {
        id: event.id,
        // Sent as-is: "" is an explicit clear, while an omitted key leaves the stored link alone on the server.
        data: {
          title: values.title,
          link: values.link,
          color: values.color,
          ...toInstants(values),
        },
      },
      {
        onSuccess: () => {
          toast.success(t("Event updated"));
          onDone();
        },
        onError: (err) =>
          toast.error(errorMessage(err, t("Couldn't save the event")), {
            description: t("Your changes are still in the form."),
          }),
      },
    );
  };

  const markCompleted = () => {
    setCompleting(true);
    setStatus.mutate(
      { id: event.id, status: "COMPLETED" },
      {
        onSuccess: () => {
          toast.success(t("Meeting marked as completed"));
          onDone();
        },
        onError: (err) =>
          toast.error(
            errorMessage(err, t("Couldn't mark the meeting as completed")),
          ),
        onSettled: () => setCompleting(false),
      },
    );
  };

  const runConfirm = () => {
    if (confirm === "delete") {
      remove.mutate(event.id, {
        onSuccess: () => {
          toast.success(t('"{name}" deleted', { name: event.title }));
          setConfirm(null);
          onDone();
        },
        onError: (err) =>
          toast.error(errorMessage(err, t("Couldn't delete the event"))),
      });
    } else if (confirm === "cancel") {
      setStatus.mutate(
        { id: event.id, status: "CANCELED" },
        {
          onSuccess: () => {
            toast.success(t("Meeting marked as canceled"));
            setConfirm(null);
            onDone();
          },
          onError: (err) =>
            toast.error(errorMessage(err, t("Couldn't cancel the meeting"))),
        },
      );
    }
  };

  const confirmPending =
    confirm === "delete"
      ? remove.isPending
      : setStatus.isPending && !completing;

  return (
    <>
      <EventContext event={event} />

      <Form {...form}>
        <form
          onSubmit={form.handleSubmit(onSubmit)}
          noValidate
          className="flex flex-col gap-6"
        >
          <EventFormFields form={form} disabled={busy} />

          <section className="flex flex-col gap-3 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-col gap-0.5">
              <h3 className="text-sm font-semibold">{t("Meeting status")}</h3>
              <p className="text-muted-foreground text-xs">
                {t("Now: {status}.", {
                  status: MEETING_STATUS()[event.status].label,
                })}
              </p>
            </div>
            <div className="flex gap-2">
              {event.status !== "COMPLETED" ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={markCompleted}
                  disabled={busy}
                >
                  <Icon
                    icon={
                      completing
                        ? "solar:loader-linear"
                        : "solar:check-circle-linear"
                    }
                    className={completing ? "size-4 animate-spin" : "size-4"}
                    aria-hidden
                  />
                  {completing ? t("Saving…") : t("Mark completed")}
                </Button>
              ) : null}
              {event.status !== "CANCELED" ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setConfirm("cancel")}
                  disabled={busy}
                >
                  <Icon
                    icon="solar:close-circle-linear"
                    className="size-4"
                    aria-hidden
                  />
                  {t("Cancel meeting")}
                </Button>
              ) : null}
            </div>
          </section>

          <DialogFooter className="border-t sm:justify-between">
            <Button
              type="button"
              variant="ghost"
              className="text-destructive hover:bg-destructive/10 hover:text-destructive"
              onClick={() => setConfirm("delete")}
              disabled={busy}
            >
              <Icon
                icon="solar:trash-bin-minimalistic-linear"
                className="size-4"
                aria-hidden
              />
              {t("Delete")}
            </Button>
            <div className="flex flex-col-reverse gap-2 sm:flex-row">
              <Button
                type="button"
                variant="outline"
                onClick={onDone}
                disabled={busy}
              >
                {t("Close")}
              </Button>
              <Button type="submit" disabled={busy || !form.formState.isDirty}>
                {update.isPending ? (
                  <Icon
                    icon="solar:loader-linear"
                    className="size-4 animate-spin"
                    aria-hidden
                  />
                ) : null}
                {update.isPending ? t("Saving…") : t("Save changes")}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </Form>

      <AlertDialog
        open={!!confirm}
        onOpenChange={(open) => !open && !confirmPending && setConfirm(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirm ? CONFIRM()[confirm].title : null}
            </AlertDialogTitle>
            <AlertDialogDescription>
              <span className="text-foreground font-medium">{event.title}</span>{" "}
              — {confirm ? confirmBody(confirm, event) : null}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={confirmPending}>
              {t("Keep it")}
            </AlertDialogCancel>
            <Button
              variant="destructive"
              onClick={runConfirm}
              disabled={confirmPending}
            >
              {confirmPending ? (
                <Icon
                  icon="solar:loader-linear"
                  className="size-4 animate-spin"
                  aria-hidden
                />
              ) : null}
              {confirm
                ? confirmPending
                  ? CONFIRM()[confirm].pending
                  : CONFIRM()[confirm].button
                : null}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

export function EventDialog({
  event,
  onClose,
}: {
  event: CalendarEvent | null;
  onClose: () => void;
}) {
  // Keeps the content on screen while the dialog animates out after `event` is cleared.
  const [shown, setShown] = useState(event);
  if (event && event !== shown) setShown(event);

  return (
    <Dialog open={!!event} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-lg">
        {shown ? (
          <>
            <DialogHeader className="pb-0">
              <div className="flex flex-wrap items-center gap-2 pr-8">
                <DialogTitle>{t("Edit event")}</DialogTitle>
                <StatusBadge status={shown.status} />
              </div>
              <DialogDescription className="tabular-nums">
                {format(shown.start, "EEEE, d MMMM yyyy")}{" "}
                {t("· {time} WIB", {
                  time: formatRange(shown.start, shown.end),
                })}
              </DialogDescription>
            </DialogHeader>
            <EventDialogBody key={shown.id} event={shown} onDone={onClose} />
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

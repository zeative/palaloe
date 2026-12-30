import { addDays, startOfDay, startOfWeek } from "date-fns";
import { Icon } from "@/components/icon";
import { Calendar } from "@/components/ui/calendar";
import { Button } from "@/components/ui/button";
import { t, tn } from "@/i18n";
import { format } from "@/i18n/dates";
import { cn } from "@/utils/classname";
import { useCalendarContext } from "../calendar-context";
import { MEETING_STATUS, MeetingLink } from "../calendar-event";
import { eventColor } from "../calendar-tailwind-classes";
import { formatRange } from "../wib";
import { TimeGrid } from "./time-grid";

function DayAgenda() {
  const { date, events, openEvent, openCreate } = useCalendarContext();
  const dayStart = startOfDay(date);
  const dayEnd = addDays(dayStart, 1);
  const dayEvents = events.filter((e) => e.start < dayEnd && e.end > dayStart);

  return (
    <div className="flex flex-col gap-3 p-4">
      <div className="flex flex-col gap-0.5">
        <h3 className="text-sm font-semibold">{format(date, "EEEE d MMMM")}</h3>
        <p className="text-muted-foreground text-xs">
          {dayEvents.length === 0
            ? t("Nothing scheduled")
            : tn(
                dayEvents.length,
                "{n} event|in the calendar",
                "{n} events|in the calendar",
              )}{" "}
          · WIB
        </p>
      </div>

      {dayEvents.length === 0 ? (
        <Button
          variant="outline"
          size="sm"
          className="w-fit"
          onClick={() => openCreate()}
        >
          <Icon icon="solar:add-linear" className="size-4" aria-hidden />
          {t("Add event this day")}
        </Button>
      ) : (
        <ul className="flex flex-col gap-2">
          {dayEvents.map((event) => {
            const status = MEETING_STATUS()[event.status];
            return (
              <li
                key={event.id}
                className="flex flex-col gap-1.5 rounded-lg border p-3"
              >
                <button
                  type="button"
                  onClick={() => openEvent(event)}
                  className="focus-visible:ring-ring flex min-w-0 items-start gap-2 rounded text-left focus-visible:ring-2 focus-visible:outline-none"
                >
                  <span
                    className={cn(
                      "mt-1.5 size-2 shrink-0 rounded-full",
                      eventColor(event.color).dot,
                    )}
                    aria-hidden
                  />
                  <span className="flex min-w-0 flex-col">
                    <span
                      className={cn(
                        "truncate text-sm font-medium",
                        event.status === "CANCELED" && "line-through",
                      )}
                    >
                      {event.title}
                    </span>
                    <span className="text-muted-foreground text-xs tabular-nums">
                      {t("{time} WIB", {
                        time: formatRange(event.start, event.end),
                      })}
                      {event.status !== "SCHEDULED" ? ` · ${status.label}` : ""}
                    </span>
                  </span>
                </button>
                {event.link && event.status === "SCHEDULED" ? (
                  <MeetingLink link={event.link} className="ml-4" />
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export function DayView() {
  const { date, setDate } = useCalendarContext();

  return (
    <div className="flex">
      <div className="min-w-0 flex-1">
        <TimeGrid days={[date]} />
      </div>
      <aside
        className="hidden w-72 shrink-0 flex-col divide-y border-l lg:flex"
        aria-label={t("Day overview")}
      >
        {/* Keyed by month so it follows the toolbar, while browsing it doesn't move the selected day. */}
        <Calendar
          key={format(date, "yyyy-MM")}
          mode="single"
          selected={date}
          defaultMonth={date}
          onSelect={(value) => value && setDate(value)}
          weekStartsOn={1}
          className="mx-auto"
        />
        <DayAgenda />
      </aside>
    </div>
  );
}

export function weekDays(date: Date) {
  const start = startOfWeek(date, { weekStartsOn: 1 });
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

export function WeekView() {
  const { date } = useCalendarContext();
  return <TimeGrid days={weekDays(date)} />;
}

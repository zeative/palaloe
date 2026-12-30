import {
  addDays,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  isSameDay,
  isSameMonth,
  startOfDay,
  startOfMonth,
  startOfWeek,
} from "date-fns";
import { inWords, t, tn } from "@/i18n";
import { format } from "@/i18n/dates";
import { cn } from "@/utils/classname";
import { useCalendarContext } from "../calendar-context";
import { EventChip } from "../calendar-event";
import { useNowWib } from "./time-grid";

const WEEKDAYS = inWords(() => [
  t("Mon"),
  t("Tue"),
  t("Wed"),
  t("Thu"),
  t("Fri"),
  t("Sat"),
  t("Sun"),
]);
const MAX_CHIPS = 3;

export function monthGridDays(date: Date) {
  return eachDayOfInterval({
    start: startOfWeek(startOfMonth(date), { weekStartsOn: 1 }),
    end: endOfWeek(endOfMonth(date), { weekStartsOn: 1 }),
  });
}

export function MonthView() {
  const { date, events, setDate, setMode } = useCalendarContext();
  const now = useNowWib();
  const days = monthGridDays(date);

  const openDay = (day: Date) => {
    setDate(day);
    setMode("day");
  };

  return (
    <div className="overflow-x-auto">
      <div className="min-w-[720px]">
        <div className="grid grid-cols-7 border-b">
          {WEEKDAYS().map((day) => (
            <div
              key={day}
              className="text-muted-foreground py-2 text-center text-xs font-medium tracking-wide uppercase"
            >
              {day}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7">
          {days.map((day) => {
            const dayStart = startOfDay(day);
            const dayEnd = addDays(dayStart, 1);
            // Starts that day, or a multi-day event still running into it.
            const dayEvents = events.filter(
              (e) => e.start < dayEnd && e.end > dayStart,
            );
            const inMonth = isSameMonth(day, date);
            const isToday = isSameDay(day, now);
            const hidden = dayEvents.length - MAX_CHIPS;

            return (
              <div
                key={day.toISOString()}
                onClick={() => openDay(day)}
                className={cn(
                  "group hover:bg-muted/40 flex min-h-28 cursor-pointer flex-col gap-1 border-r border-b p-1.5 transition-colors [&:nth-child(7n)]:border-r-0",
                  !inMonth && "bg-muted/30",
                )}
              >
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    openDay(day);
                  }}
                  aria-label={[
                    format(day, "EEEE d MMMM"),
                    isToday && t("Today"),
                    tn(
                      dayEvents.length,
                      "{n} event|in the calendar",
                      "{n} events|in the calendar",
                    ),
                  ]
                    .filter(Boolean)
                    .join(", ")}
                  className={cn(
                    "hover:bg-muted focus-visible:ring-ring inline-flex size-7 items-center justify-center rounded-full text-sm tabular-nums transition-colors focus-visible:ring-2 focus-visible:outline-none",
                    inMonth
                      ? "text-foreground font-medium"
                      : "text-muted-foreground",
                    isToday &&
                      "bg-primary text-primary-foreground hover:bg-primary font-semibold",
                  )}
                >
                  {format(day, "d")}
                </button>
                <div className="flex min-w-0 flex-col gap-0.5">
                  {dayEvents.slice(0, MAX_CHIPS).map((event) => (
                    <EventChip key={event.id} event={event} />
                  ))}
                  {hidden > 0 ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openDay(day);
                      }}
                      className="text-muted-foreground hover:text-foreground focus-visible:ring-ring w-fit rounded px-1.5 text-left text-xs font-medium focus-visible:ring-2 focus-visible:outline-none"
                    >
                      {t("+{n} more", { n: hidden })}
                    </button>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

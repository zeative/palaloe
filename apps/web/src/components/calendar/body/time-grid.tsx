import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  addDays,
  isSameDay,
  max as maxDate,
  min as minDate,
  startOfDay,
} from "date-fns";
import { t } from "@/i18n";
import { format } from "@/i18n/dates";
import { cn } from "@/utils/classname";
import { useCalendarContext } from "../calendar-context";
import { EventBlock } from "../calendar-event";
import type { CalendarEvent } from "../calendar-types";
import { nowWib } from "../wib";

export const HOUR_PX = 48;
const HOURS = Array.from({ length: 24 }, (_, h) => h);
// Opens scrolled to the working day; earlier and later hours stay one scroll away.
const SCROLL_TO_HOUR = 8;

export function useNowWib(intervalMs = 60_000) {
  const [now, setNow] = useState(nowWib);
  useEffect(() => {
    const timer = setInterval(() => setNow(nowWib()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}

type Placed = {
  event: CalendarEvent;
  start: Date;
  end: Date;
  column: number;
  columns: number;
};

// Overlapping events share the width: each cluster of overlaps gets as many columns as it needs.
function layoutDay(events: CalendarEvent[], day: Date): Placed[] {
  const dayStart = startOfDay(day);
  const dayEnd = addDays(dayStart, 1);
  const items = events
    .filter((e) => e.start < dayEnd && e.end > dayStart)
    .map((e) => ({
      event: e,
      start: maxDate([e.start, dayStart]),
      end: minDate([e.end, dayEnd]),
    }))
    .sort(
      (a, b) =>
        a.start.getTime() - b.start.getTime() ||
        b.end.getTime() - a.end.getTime(),
    );

  const placed: Placed[] = [];
  let cluster: Placed[] = [];
  let clusterEnd = 0;
  const flush = () => {
    const columns = Math.max(1, ...cluster.map((p) => p.column + 1));
    cluster.forEach((p) => (p.columns = columns));
    placed.push(...cluster);
    cluster = [];
  };

  for (const item of items) {
    if (cluster.length && item.start.getTime() >= clusterEnd) flush();
    const taken = new Set(
      cluster.filter((p) => p.end > item.start).map((p) => p.column),
    );
    let column = 0;
    while (taken.has(column)) column++;
    cluster.push({ ...item, column, columns: 1 });
    clusterEnd = Math.max(clusterEnd, item.end.getTime());
  }
  if (cluster.length) flush();
  return placed;
}

function minutesIntoDay(date: Date, day: Date) {
  return (date.getTime() - startOfDay(day).getTime()) / 60_000;
}

function DayColumn({
  day,
  events,
  now,
}: {
  day: Date;
  events: CalendarEvent[];
  now: Date;
}) {
  const { openCreate } = useCalendarContext();
  const placed = layoutDay(events, day);
  const isToday = isSameDay(day, now);

  return (
    <div
      className={cn(
        "relative min-w-0 flex-1 border-l",
        isToday && "bg-primary/[0.03]",
      )}
    >
      {HOURS.map((hour) => (
        <div
          key={hour}
          style={{ height: HOUR_PX }}
          className="border-border/60 hover:bg-muted/50 cursor-pointer border-b transition-colors"
          onClick={() => {
            const start = new Date(day);
            start.setHours(hour, 0, 0, 0);
            openCreate(start);
          }}
          aria-hidden
        />
      ))}

      {placed.map(({ event, start, end, column, columns }) => {
        const top = (minutesIntoDay(start, day) / 60) * HOUR_PX;
        const height = Math.max(
          (minutesIntoDay(end, day) / 60) * HOUR_PX - top,
          22,
        );
        return (
          <EventBlock
            key={event.id}
            event={event}
            style={{
              top,
              height,
              left: `calc(${(column / columns) * 100}% + 2px)`,
              width: `calc(${100 / columns}% - 4px)`,
            }}
          />
        );
      })}

      {isToday ? (
        <div
          className="pointer-events-none absolute inset-x-0 z-10 flex items-center"
          style={{ top: (minutesIntoDay(now, day) / 60) * HOUR_PX }}
          aria-hidden
        >
          <span className="bg-primary -ml-1 size-2 rounded-full" />
          <span className="bg-primary h-px flex-1" />
        </div>
      ) : null}
    </div>
  );
}

export function TimeGrid({ days }: { days: Date[] }) {
  const { events, setDate, setMode } = useCalendarContext();
  const now = useNowWib();
  const scrollRef = useRef<HTMLDivElement>(null);
  const multi = days.length > 1;

  useLayoutEffect(() => {
    if (scrollRef.current)
      scrollRef.current.scrollTop = SCROLL_TO_HOUR * HOUR_PX;
  }, []);

  return (
    <div
      ref={scrollRef}
      className="h-[min(68svh,720px)] min-h-[420px] overflow-auto"
    >
      <div className={cn("flex flex-col", multi && "min-w-[760px]")}>
        <div className="bg-card sticky top-0 z-20 flex border-b">
          <div className="bg-card sticky left-0 z-10 w-14 shrink-0" />
          {days.map((day) => {
            const isToday = isSameDay(day, now);
            const label = (
              <>
                <span className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
                  {format(day, "EEE")}
                </span>
                <span
                  className={cn(
                    "inline-flex size-7 items-center justify-center rounded-full text-sm font-semibold tabular-nums",
                    isToday && "bg-primary text-primary-foreground",
                  )}
                >
                  {format(day, "d")}
                </span>
                {isToday ? (
                  <span className="sr-only">{t("(today)")}</span>
                ) : null}
              </>
            );
            return multi ? (
              <button
                key={day.toISOString()}
                type="button"
                onClick={() => {
                  setDate(day);
                  setMode("day");
                }}
                aria-label={[format(day, "EEEE d MMMM"), isToday && t("Today")]
                  .filter(Boolean)
                  .join(", ")}
                className="hover:bg-muted/50 focus-visible:ring-ring flex flex-1 items-center justify-center gap-1.5 border-l py-2 transition-colors focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset"
              >
                {label}
              </button>
            ) : (
              <div
                key={day.toISOString()}
                className="flex flex-1 items-center justify-center gap-1.5 border-l py-2"
              >
                {label}
              </div>
            );
          })}
        </div>

        <div className="flex">
          <div className="bg-card sticky left-0 z-10 w-14 shrink-0" aria-hidden>
            {HOURS.map((hour) => (
              <div key={hour} style={{ height: HOUR_PX }} className="relative">
                {hour > 0 ? (
                  <span className="text-muted-foreground absolute -top-2 right-2 text-[11px] tabular-nums">
                    {String(hour).padStart(2, "0")}:00
                  </span>
                ) : null}
              </div>
            ))}
          </div>
          {days.map((day) => (
            <DayColumn
              key={day.toISOString()}
              day={day}
              events={events}
              now={now}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

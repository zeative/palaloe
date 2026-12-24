"use client";

import { useMemo, useState } from "react";
import {
  addDays,
  endOfMonth,
  format,
  startOfDay,
  startOfMonth,
} from "date-fns";
import { Icon } from "@iconify/react";
import { PageHeader } from "@/components/page-header";
import { ErrorState } from "@/components/error-state";
import { Button } from "@/components/ui/button";
import { CalendarContext } from "./calendar-context";
import type {
  CalendarContextType,
  CalendarEvent,
  Mode,
} from "./calendar-types";
import { CalendarToolbar } from "./header/calendar-toolbar";
import { CalendarSkeleton } from "./body/calendar-skeleton";
import { MonthView } from "./body/month-view";
import { DayView, WeekView, weekDays } from "./body/day-view";
import { NewEventDialog, defaultStartFor } from "./dialog/new-event-dialog";
import { EventDialog } from "./dialog/event-dialog";
import { useCalendarEvents } from "./use-calendar-events";
import { nowWib } from "./wib";

function periodRange(mode: Mode, date: Date) {
  if (mode === "day")
    return { start: startOfDay(date), end: addDays(startOfDay(date), 1) };
  if (mode === "week") {
    const days = weekDays(date);
    return { start: days[0], end: addDays(days[6], 1) };
  }
  return { start: startOfMonth(date), end: addDays(endOfMonth(date), 1) };
}

export default function FullCalendar() {
  const [mode, setMode] = useState<Mode>("month");
  const [date, setDate] = useState(nowWib);
  const [createStart, setCreateStart] = useState<Date | null>(null);
  const [selected, setSelected] = useState<CalendarEvent | null>(null);

  const { data, isLoading, isError, isFetching, refetch } = useCalendarEvents();
  const events = useMemo(() => data ?? [], [data]);

  const context = useMemo<CalendarContextType>(
    () => ({
      mode,
      setMode,
      date,
      setDate,
      events,
      openCreate: (start) => setCreateStart(start ?? defaultStartFor(date)),
      openEvent: setSelected,
    }),
    [mode, date, events],
  );

  const { start, end } = periodRange(mode, date);
  const inPeriod = events.filter((e) => e.start < end && e.end > start).length;
  const hasData = !!data;
  const periodName =
    mode === "day"
      ? format(date, "EEEE d MMMM")
      : mode === "week"
        ? "this week"
        : format(date, "MMMM");

  return (
    <CalendarContext.Provider value={context}>
      <section className="flex w-full flex-col gap-6">
        <PageHeader
          title="Calendar"
          description="Meetings booked by your team and the AI assistant."
          actions={
            <Button onClick={() => context.openCreate()}>
              <Icon icon="lucide:plus" className="size-4" aria-hidden />
              New event
            </Button>
          }
          className="pb-0"
        />

        {isError && !hasData ? (
          <div className="bg-card rounded-xl border shadow-sm">
            <ErrorState
              title="Couldn't load the calendar"
              description="Events didn't load. Nothing was changed."
              onRetry={() => refetch()}
            />
          </div>
        ) : (
          <>
            {isError && hasData ? (
              <div
                className="border-destructive/30 bg-destructive/5 flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm"
                role="alert"
              >
                <span className="inline-flex items-center gap-2">
                  <Icon
                    icon="lucide:alert-circle"
                    className="text-destructive size-4 shrink-0"
                    aria-hidden
                  />
                  Couldn&apos;t refresh events. Showing the last loaded
                  calendar.
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => refetch()}
                  disabled={isFetching}
                >
                  {isFetching ? "Retrying…" : "Retry"}
                </Button>
              </div>
            ) : null}

            <div
              className="bg-card overflow-hidden rounded-xl border shadow-sm"
              aria-busy={isFetching}
            >
              <CalendarToolbar
                eventCount={isLoading ? null : inPeriod}
                refreshing={isFetching && !isLoading}
              />

              {!isLoading && inPeriod === 0 ? (
                <div className="bg-muted/30 text-muted-foreground flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5 text-sm">
                  <span className="inline-flex items-center gap-2">
                    <Icon
                      icon="lucide:calendar-x-2"
                      className="size-4"
                      aria-hidden
                    />
                    Nothing scheduled{" "}
                    {mode === "day"
                      ? `on ${periodName}`
                      : mode === "week"
                        ? periodName
                        : `in ${periodName}`}
                    .
                  </span>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => context.openCreate()}
                  >
                    <Icon icon="lucide:plus" className="size-4" aria-hidden />
                    Add an event
                  </Button>
                </div>
              ) : null}

              {isLoading ? (
                <CalendarSkeleton mode={mode} />
              ) : mode === "month" ? (
                <MonthView />
              ) : mode === "week" ? (
                <WeekView />
              ) : (
                <DayView />
              )}
            </div>
          </>
        )}
      </section>

      <NewEventDialog
        start={createStart}
        onClose={() => setCreateStart(null)}
      />
      <EventDialog event={selected} onClose={() => setSelected(null)} />
    </CalendarContext.Provider>
  );
}

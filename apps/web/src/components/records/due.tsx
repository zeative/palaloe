"use client";

import { useState } from "react";
import { Icon } from "@/components/icon";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { useNow } from "@/hooks/use-now";
import { datesIn, inWords, t } from "@/i18n";
import { cn } from "@/utils/classname";
import {
  NO_DUE,
  type TDue,
  atTime,
  clockOf,
  dueText,
  groupOf,
  onDay,
  startOfDay,
} from "@/utils/due";
import { PRESS, VALUE } from "./fact";

/** When it is due: red once it is late, and in ink on the day itself. */
export function DueText({
  due,
  isDone,
  className,
}: {
  due: TDue;
  /** Nothing is late any more. */
  isDone?: boolean;
  className?: string;
}) {
  const now = new Date(useNow());
  if (!due.dueAt) return null;
  const group = groupOf(due, now);
  return (
    <time
      dateTime={due.dueAt}
      suppressHydrationWarning
      className={cn(
        "text-xs whitespace-nowrap tabular-nums",
        isDone
          ? "text-subtle-foreground"
          : group === "late"
            ? "text-destructive font-medium"
            : group === "today"
              ? "text-foreground font-medium"
              : "text-muted-foreground",
        className,
      )}
    >
      {dueText(due, now)}
    </time>
  );
}

const QUICK = inWords(
  () =>
    [
      [t("Today"), 0],
      [t("Tomorrow"), 1],
      [t("In 3 days"), 3],
      [t("In a week"), 7],
    ] as const,
);

export function DuePicker({
  value,
  onChange,
  label = t("Due"),
  disabled,
  underDay,
  className,
}: {
  value: TDue;
  onChange: (due: TDue) => void;
  label?: string;
  disabled?: boolean;
  /** It is listed under its day: only the time is news. */
  underDay?: boolean;
  className?: string;
}) {
  const [isOpen, setIsOpen] = useState(false);
  if (disabled) return <DueText due={value} className="px-2" />;
  const pick = (due: TDue) => {
    onChange(due);
    setIsOpen(false);
  };
  /** Another day, at the time it had. */
  const onOther = (day: Date) =>
    value.dueAt && !value.isAllDay
      ? atTime(
          { dueAt: day.toISOString(), isAllDay: false },
          clockOf(value.dueAt),
        )
      : onDay(day);
  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={value.dueAt ? `${label}: ${dueText(value)}` : label}
          className={cn(
            VALUE,
            PRESS,
            "flex shrink-0 items-center gap-1.5",
            className,
          )}
        >
          {value.dueAt && underDay && !value.isAllDay ? (
            <span className="text-muted-foreground text-xs tabular-nums">
              {clockOf(value.dueAt)}
            </span>
          ) : value.dueAt && !underDay ? (
            <DueText due={value} />
          ) : (
            <Icon
              icon="solar:calendar-linear"
              className="text-subtle-foreground size-4"
              aria-hidden
            />
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-auto p-0">
        <div className="flex flex-wrap gap-1 border-b p-2 max-md:justify-center">
          {QUICK().map(([name, days]) => (
            <button
              key={name}
              type="button"
              onClick={() => pick(onDay(startOfDay(days)))}
              className="hover:bg-accent focus-visible:ring-ring/50 touch:h-10 touch:px-3 h-7 rounded-md px-2 text-xs font-medium whitespace-nowrap focus-visible:ring-2 focus-visible:outline-none"
            >
              {name}
            </button>
          ))}
        </div>
        <Calendar
          mode="single"
          weekStartsOn={1}
          defaultMonth={value.dueAt ? new Date(value.dueAt) : undefined}
          selected={value.dueAt ? new Date(value.dueAt) : undefined}
          onSelect={(day) => day && onChange(onOther(day))}
          className="flex justify-center"
        />
        <div className="flex h-11 items-center gap-2 border-t px-3">
          <Icon
            icon="solar:clock-circle-linear"
            className="text-subtle-foreground size-4"
            aria-hidden
          />
          <input
            type="time"
            aria-label={t("Time")}
            value={value.dueAt && !value.isAllDay ? clockOf(value.dueAt) : ""}
            onChange={(event) =>
              onChange(
                event.target.value
                  ? atTime(value, event.target.value)
                  : value.dueAt
                    ? onDay(startOfDay(0, new Date(value.dueAt)))
                    : NO_DUE,
              )
            }
            className="touch:text-base h-8 bg-transparent text-sm tabular-nums outline-none"
          />
          {value.dueAt ? (
            <button
              type="button"
              onClick={() => pick(NO_DUE)}
              className="text-muted-foreground hover:text-foreground ml-auto text-xs font-medium"
            >
              {t("Clear")}
            </button>
          ) : null}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** A day on its own: "2026-12-24", for whoever looks at it. */
export function DayPicker({
  value,
  onChange,
  label,
  disabled,
  boxed,
}: {
  value: string | null;
  onChange: (day: string | null) => void;
  label: string;
  disabled?: boolean;
  /** In a form, where it is a field like the others. */
  boxed?: boolean;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const day = value ? new Date(`${value}T00:00:00`) : undefined;
  const text = day?.toLocaleDateString(datesIn(), {
    day: "numeric",
    month: "short",
    ...(day.getFullYear() === new Date().getFullYear()
      ? {}
      : { year: "numeric" }),
  });
  if (disabled)
    return (
      <span className="px-2 text-sm tabular-nums">
        {text ?? <span className="text-subtle-foreground">—</span>}
      </span>
    );
  const pick = (next: Date | null) => {
    onChange(next ? next.toLocaleDateString("en-CA") : null);
    setIsOpen(false);
  };
  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={label}
          className={cn(
            "flex items-center text-left tabular-nums",
            boxed
              ? "border-input hover:border-subtle-foreground/45 focus-visible:ring-ring/50 touch:h-11 h-9 w-full rounded-md border px-3 text-sm focus-visible:ring-2 focus-visible:outline-none"
              : cn(VALUE, PRESS),
          )}
        >
          {text ?? (
            <span className="text-subtle-foreground">
              {boxed ? t("Pick a day") : t("Add")}
            </span>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto p-0">
        <Calendar
          mode="single"
          weekStartsOn={1}
          defaultMonth={day}
          selected={day}
          onSelect={(next) => next && pick(next)}
          className="flex justify-center"
        />
        {value ? (
          <div className="border-t p-1">
            <button
              type="button"
              onClick={() => pick(null)}
              className="text-muted-foreground hover:bg-accent hover:text-foreground touch:h-11 h-8 w-full rounded-md text-xs font-medium"
            >
              {t("Clear")}
            </button>
          </div>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}

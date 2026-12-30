/**
 * When something is due, in the time of whoever reads it: they pick it from their own
 * calendar. One for a whole day is stored as the hour its reminder comes.
 */

import { datesIn, t } from "@/i18n";

export type TDue = { dueAt: string | null; isAllDay: boolean };
export const NO_DUE: TDue = { dueAt: null, isAllDay: false };

/** Midnight, that many days from today. */
export function startOfDay(days: number, now = new Date()): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + days);
}

/** Some time that day. Today it is at five, or right now when that has passed. */
export function onDay(day: Date, now = new Date()): TDue {
  const isToday = day.toDateString() === now.toDateString();
  const at = new Date(day);
  at.setHours(isToday ? 17 : 9, 0, 0, 0);
  if (isToday && at < now) at.setTime(now.getTime());
  return { dueAt: at.toISOString(), isAllDay: true };
}

/** "14:30" on the day it is due. */
export function atTime(due: TDue, time: string): TDue {
  const at = due.dueAt ? new Date(due.dueAt) : new Date();
  const [hours = 0, minutes = 0] = time.split(":").map(Number);
  at.setHours(hours, minutes, 0, 0);
  return { dueAt: at.toISOString(), isAllDay: false };
}

const DAY_MS = 24 * 60 * 60_000;
const daysFrom = (at: Date, now: Date) =>
  Math.round(
    (startOfDay(0, at).getTime() - startOfDay(0, now).getTime()) / DAY_MS,
  );

export type TDueGroup =
  "late" | "today" | "tomorrow" | "week" | "later" | "none";
/** How near it is. Late: past its time, or past its day. */
export function groupOf(
  { dueAt, isAllDay }: TDue,
  now = new Date(),
): TDueGroup {
  if (!dueAt) return "none";
  const at = new Date(dueAt);
  const days = daysFrom(at, now);
  if (days < 0 || (!isAllDay && at < now)) return "late";
  if (days === 0) return "today";
  if (days === 1) return "tomorrow";
  return days < 7 ? "week" : "later";
}

export const clockOf = (dueAt: string) =>
  new Date(dueAt).toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
  });

/** "Today 14:00", "Tomorrow", "Thu", "24 Dec". */
export function dueText({ dueAt, isAllDay }: TDue, now = new Date()): string {
  if (!dueAt) return "";
  const at = new Date(dueAt);
  const days = daysFrom(at, now);
  const day =
    days === 0
      ? t("Today")
      : days === 1
        ? t("Tomorrow")
        : days === -1
          ? t("Yesterday")
          : days > 1 && days < 7
            ? at.toLocaleDateString(datesIn(), { weekday: "short" })
            : at.toLocaleDateString(datesIn(), {
                day: "numeric",
                month: "short",
                ...(at.getFullYear() === now.getFullYear()
                  ? {}
                  : { year: "numeric" }),
              });
  return isAllDay ? day : `${day} ${clockOf(dueAt)}`;
}

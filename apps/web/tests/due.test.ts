import { describe, expect, test } from "bun:test";
import { atTime, dueText, groupOf, onDay, startOfDay } from "@/utils/due";

// A Monday at half past ten, wherever the tests run.
const now = new Date(2026, 11, 28, 10, 30);
const at = (days: number, hours = 9, minutes = 0) =>
  new Date(2026, 11, 28 + days, hours, minutes).toISOString();

describe("when something is due", () => {
  test.each([
    [{ dueAt: null, isAllDay: false }, "none", ""],
    [{ dueAt: at(0, 9), isAllDay: false }, "late", "Today 09:00"],
    // The day is not over yet.
    [{ dueAt: at(0, 9), isAllDay: true }, "today", "Today"],
    [{ dueAt: at(-1), isAllDay: true }, "late", "Yesterday"],
    [{ dueAt: at(1, 14, 5), isAllDay: false }, "tomorrow", "Tomorrow 14:05"],
    [{ dueAt: at(3), isAllDay: true }, "week", "Thu"],
    [{ dueAt: at(40), isAllDay: true }, "later", "6 Feb 2027"],
  ] as const)("%p", (due, group, text) => {
    expect(groupOf(due, now)).toBe(group);
    expect(dueText(due, now)).toBe(text);
  });

  test("a day has its reminder in the morning, and today in time", () => {
    expect(onDay(startOfDay(1, now), now)).toEqual({
      dueAt: at(1, 9),
      isAllDay: true,
    });
    expect(onDay(now, now).dueAt).toBe(at(0, 17));
    const late = new Date(2026, 11, 28, 20);
    expect(onDay(late, late).dueAt).toBe(late.toISOString());
  });

  test("a time makes it one for that hour", () =>
    expect(atTime({ dueAt: at(2), isAllDay: true }, "16:45")).toEqual({
      dueAt: at(2, 16, 45),
      isAllDay: false,
    }));
});

import { format } from "date-fns";

// WIB is a fixed UTC+7 with no DST, so a constant offset is exact.
const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;

/**
 * The calendar grid works in "WIB wall-clock" Dates: their local fields (year…minute) read as the
 * time in Jakarta, so date-fns math and the grid agree with WIB whatever the browser's zone is.
 */
export function toWib(instant: Date | string): Date {
  const shifted = new Date(new Date(instant).getTime() + WIB_OFFSET_MS);
  return new Date(
    shifted.getUTCFullYear(),
    shifted.getUTCMonth(),
    shifted.getUTCDate(),
    shifted.getUTCHours(),
    shifted.getUTCMinutes(),
    shifted.getUTCSeconds(),
  );
}

/** Back from a WIB wall-clock Date to the real instant sent to the API. */
export function fromWib(wall: Date): Date {
  return new Date(
    Date.UTC(
      wall.getFullYear(),
      wall.getMonth(),
      wall.getDate(),
      wall.getHours(),
      wall.getMinutes(),
      wall.getSeconds(),
    ) - WIB_OFFSET_MS,
  );
}

export const nowWib = () => toWib(new Date());

export const formatClock = (wall: Date) => format(wall, "HH:mm");

export function formatRange(start: Date, end: Date) {
  const sameDay = format(start, "yyyy-MM-dd") === format(end, "yyyy-MM-dd");
  return sameDay
    ? `${formatClock(start)}–${formatClock(end)}`
    : `${format(start, "d MMM HH:mm")} – ${format(end, "d MMM HH:mm")}`;
}

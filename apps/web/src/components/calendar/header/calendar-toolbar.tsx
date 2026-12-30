import {
  addDays,
  addMonths,
  addWeeks,
  isSameMonth,
  isSameYear,
} from "date-fns";
import { Icon } from "@/components/icon";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useCalendarContext } from "../calendar-context";
import { calendarModes, type Mode } from "../calendar-types";
import { weekDays } from "../body/day-view";
import { nowWib } from "../wib";
import { inWords, t, tn } from "@/i18n";
import { format } from "@/i18n/dates";

const MODE_LABEL = inWords((): Record<Mode, string> => ({
  day: t("Day"),
  week: t("Week"),
  month: t("Month"),
}));
const STEP: Record<Mode, (date: Date, amount: number) => Date> = {
  day: addDays,
  week: addWeeks,
  month: addMonths,
};

export function periodTitle(mode: Mode, date: Date) {
  if (mode === "day") return format(date, "EEEE, d MMMM yyyy");
  if (mode === "month") return format(date, "MMMM yyyy");
  const days = weekDays(date);
  const first = days[0];
  const last = days[6];
  if (isSameMonth(first, last))
    return `${format(first, "d")} – ${format(last, "d MMMM yyyy")}`;
  if (isSameYear(first, last))
    return `${format(first, "d MMM")} – ${format(last, "d MMM yyyy")}`;
  return `${format(first, "d MMM yyyy")} – ${format(last, "d MMM yyyy")}`;
}

export function CalendarToolbar({
  eventCount,
  refreshing,
}: {
  eventCount: number | null;
  refreshing: boolean;
}) {
  const { mode, setMode, date, setDate } = useCalendarContext();

  return (
    <div className="flex flex-col gap-3 border-b px-4 py-3 lg:flex-row lg:items-center lg:justify-between">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1">
          <Button variant="outline" size="sm" onClick={() => setDate(nowWib())}>
            {t("Today")}
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => setDate(STEP[mode](date, -1))}
            aria-label={t("Back")}
          >
            <Icon
              icon="solar:alt-arrow-left-linear"
              className="size-4"
              aria-hidden
            />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => setDate(STEP[mode](date, 1))}
            aria-label={t("Next")}
          >
            <Icon
              icon="solar:alt-arrow-right-linear"
              className="size-4"
              aria-hidden
            />
          </Button>
        </div>
        <div className="flex min-w-0 flex-col">
          <h2
            className="text-base font-semibold tracking-tight"
            aria-live="polite"
          >
            {periodTitle(mode, date)}
          </h2>
          <span className="text-muted-foreground text-xs tabular-nums">
            {eventCount === null
              ? t("Loading events…")
              : tn(
                  eventCount,
                  "{n} event|in the calendar",
                  "{n} events|in the calendar",
                )}
          </span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        {refreshing ? (
          <span
            className="text-muted-foreground inline-flex items-center gap-1.5 text-xs"
            role="status"
          >
            <Icon
              icon="solar:loader-linear"
              className="size-3.5 animate-spin"
              aria-hidden
            />
            {t("Updating…")}
          </span>
        ) : null}
        <span className="text-muted-foreground inline-flex items-center gap-1.5 text-xs">
          <Icon icon="solar:global-linear" className="size-3.5" aria-hidden />
          {t("Times in WIB (UTC+7)")}
        </span>
        <ToggleGroup
          type="single"
          variant="outline"
          size="sm"
          value={mode}
          onValueChange={(value) => value && setMode(value as Mode)}
          aria-label={t("Calendar view")}
          className="gap-0 -space-x-px"
        >
          {calendarModes.map((m) => (
            <ToggleGroupItem
              key={m}
              value={m}
              className="rounded-none px-3 shadow-none first:rounded-l-md last:rounded-r-md focus-visible:z-10 data-[state=on]:font-semibold"
            >
              {MODE_LABEL()[m]}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
    </div>
  );
}

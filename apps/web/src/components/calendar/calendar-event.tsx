import type { CSSProperties } from "react";
import { Icon } from "@/components/icon";
import { inWords, t } from "@/i18n";
import { cn } from "@/utils/classname";
import { useCalendarContext } from "./calendar-context";
import { eventColor } from "./calendar-tailwind-classes";
import type { CalendarEvent, MeetingStatus } from "./calendar-types";
import { formatClock, formatRange } from "./wib";

export const MEETING_STATUS = inWords(
  (): Record<
    MeetingStatus,
    { label: string; icon: string; className: string }
  > => ({
    SCHEDULED: {
      label: t("Scheduled"),
      icon: "solar:calendar-mark-linear",
      className: "border-border bg-background text-foreground",
    },
    COMPLETED: {
      label: t("Completed"),
      icon: "solar:check-circle-linear",
      className: "border-success/30 bg-success/10 text-success",
    },
    CANCELED: {
      label: t("Canceled"),
      icon: "solar:close-circle-linear",
      className: "border-border bg-muted text-muted-foreground",
    },
  }),
);

export function StatusBadge({ status }: { status: MeetingStatus }) {
  const meta = MEETING_STATUS()[status];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium",
        meta.className,
      )}
    >
      <Icon icon={meta.icon} className="size-3.5" aria-hidden />
      {meta.label}
    </span>
  );
}

function meetingProvider(link: string) {
  if (/meet\.google\.com/i.test(link))
    return { label: t("Join Google Meet"), icon: "logos:google-meet" };
  if (/zoom\.us/i.test(link))
    return { label: t("Join Zoom"), icon: "logos:zoom-icon" };
  if (/teams\.(microsoft|live)\.com/i.test(link))
    return { label: t("Join Teams"), icon: "logos:microsoft-teams" };
  return {
    label: t("Open meeting link"),
    icon: "solar:square-share-line-linear",
  };
}

export function MeetingLink({
  link,
  className,
}: {
  link: string;
  className?: string;
}) {
  const provider = meetingProvider(link);
  return (
    <a
      href={link}
      target="_blank"
      rel="noreferrer"
      onClick={(e) => e.stopPropagation()}
      className={cn(
        "text-primary focus-visible:ring-ring inline-flex w-fit items-center gap-1.5 rounded text-xs font-medium hover:underline focus-visible:ring-2 focus-visible:outline-none",
        className,
      )}
    >
      <Icon icon={provider.icon} className="size-3.5 shrink-0" aria-hidden />
      {provider.label}
    </a>
  );
}

const describe = (event: CalendarEvent) =>
  [
    event.title,
    `${formatRange(event.start, event.end)} WIB`,
    event.status !== "SCHEDULED" && MEETING_STATUS()[event.status].label,
  ]
    .filter(Boolean)
    .join(", ");

function StatusGlyph({ status }: { status: MeetingStatus }) {
  if (status === "SCHEDULED") return null;
  return (
    <Icon
      icon={MEETING_STATUS()[status].icon}
      className="size-3 shrink-0"
      aria-hidden
    />
  );
}

/** Single-line chip for the month grid. */
export function EventChip({ event }: { event: CalendarEvent }) {
  const { openEvent } = useCalendarContext();
  const color = eventColor(event.color);
  const canceled = event.status === "CANCELED";

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        openEvent(event);
      }}
      aria-label={describe(event)}
      className={cn(
        "focus-visible:ring-ring flex w-full min-w-0 items-center gap-1.5 rounded-sm border-l-2 px-1.5 py-0.5 text-left text-xs transition-colors focus-visible:ring-2 focus-visible:outline-none",
        color.chip,
        color.text,
        canceled && "opacity-60",
      )}
    >
      <span className="shrink-0 font-medium tabular-nums">
        {formatClock(event.start)}
      </span>
      <span className={cn("truncate", canceled && "line-through")}>
        {event.title}
      </span>
      <StatusGlyph status={event.status} />
    </button>
  );
}

/** Positioned block for the day and week time grids. */
export function EventBlock({
  event,
  style,
}: {
  event: CalendarEvent;
  style: CSSProperties;
}) {
  const { openEvent } = useCalendarContext();
  const color = eventColor(event.color);
  const canceled = event.status === "CANCELED";

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        openEvent(event);
      }}
      aria-label={describe(event)}
      style={style}
      className={cn(
        "ring-background focus-visible:ring-ring absolute flex flex-col overflow-hidden rounded-md border-l-2 px-2 py-1 text-left text-xs shadow-sm ring-1 transition-colors focus-visible:z-20 focus-visible:ring-2 focus-visible:outline-none",
        color.chip,
        color.text,
        canceled && "opacity-60",
      )}
    >
      <span className="flex min-w-0 items-center gap-1">
        <span
          className={cn("truncate font-semibold", canceled && "line-through")}
        >
          {event.title}
        </span>
        <StatusGlyph status={event.status} />
      </span>
      <span className="truncate tabular-nums opacity-90">
        {formatRange(event.start, event.end)}
      </span>
    </button>
  );
}

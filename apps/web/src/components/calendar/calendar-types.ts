import type { TCalendarEventResponse } from "@/services/calendar-event/types";

// The list endpoint returns the full row; these two columns aren't in the shared response type.
export type TCalendarEventRow = TCalendarEventResponse & {
  googleEventId?: string | null;
  contactId?: string | null;
};

export type MeetingStatus = "SCHEDULED" | "COMPLETED" | "CANCELED";

export type CalendarEvent = {
  id: string;
  title: string;
  link?: string | null;
  color: string;
  /** WIB wall-clock, see `toWib`. */
  start: Date;
  /** WIB wall-clock, see `toWib`. */
  end: Date;
  status: MeetingStatus;
  onGoogleCalendar: boolean;
  hasContact: boolean;
};

export const calendarModes = ["day", "week", "month"] as const;
export type Mode = (typeof calendarModes)[number];

export type CalendarContextType = {
  mode: Mode;
  setMode: (mode: Mode) => void;
  /** WIB wall-clock cursor for the visible period. */
  date: Date;
  setDate: (date: Date) => void;
  events: CalendarEvent[];
  openCreate: (start?: Date) => void;
  openEvent: (event: CalendarEvent) => void;
};

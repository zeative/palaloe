import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  cancelCalendarEvent,
  completeCalendarEvent,
  createCalendarEvent,
  deleteCalendarEvent,
  getAllCalendarEvent,
  updateCalendarEvent,
} from "@/services/calendar-event";
import type {
  TCreateCalendarEventRequest,
  TUpdateCalendarEventRequest,
} from "@/services/calendar-event/types";
import type {
  CalendarEvent,
  MeetingStatus,
  TCalendarEventRow,
} from "./calendar-types";
import { toWib } from "./wib";

const CALENDAR_EVENTS_KEY = ["calendar-events"] as const;

function toCalendarEvents(rows: TCalendarEventRow[]): CalendarEvent[] {
  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    link: row.link,
    color: row.color,
    start: toWib(row.start),
    end: toWib(row.end),
    status:
      (row.meetingStatus as MeetingStatus | null | undefined) ?? "SCHEDULED",
    onGoogleCalendar: !!row.googleEventId,
    hasContact: !!row.contactId,
  }));
}

export function useCalendarEvents() {
  return useQuery({
    queryKey: CALENDAR_EVENTS_KEY,
    queryFn: async () => {
      const res = await getAllCalendarEvent({ rows: 1000 });
      return Array.isArray(res.content)
        ? (res.content as TCalendarEventRow[])
        : [];
    },
    select: toCalendarEvents,
  });
}

// Every calendar write also refreshes the meetings card in the WhatsApp/Instagram inbox sidebars.
function useInvalidateCalendar() {
  const queryClient = useQueryClient();
  return () => {
    queryClient.invalidateQueries({ queryKey: CALENDAR_EVENTS_KEY });
    queryClient.invalidateQueries({ queryKey: ["contact-meetings"] });
  };
}

export function useCreateCalendarEvent() {
  const invalidate = useInvalidateCalendar();
  return useMutation({
    mutationFn: (data: TCreateCalendarEventRequest) =>
      createCalendarEvent(data),
    onSuccess: invalidate,
  });
}

export function useUpdateCalendarEvent() {
  const invalidate = useInvalidateCalendar();
  return useMutation({
    mutationFn: ({
      id,
      data,
    }: {
      id: string;
      data: TUpdateCalendarEventRequest;
    }) => updateCalendarEvent(id, data),
    onSuccess: invalidate,
  });
}

export function useDeleteCalendarEvent() {
  const invalidate = useInvalidateCalendar();
  return useMutation({
    mutationFn: (id: string) => deleteCalendarEvent(id),
    onSuccess: invalidate,
  });
}

export function useSetMeetingStatus() {
  const invalidate = useInvalidateCalendar();
  return useMutation({
    mutationFn: ({
      id,
      status,
    }: {
      id: string;
      status: "COMPLETED" | "CANCELED";
    }) =>
      status === "COMPLETED"
        ? completeCalendarEvent(id)
        : cancelCalendarEvent(id),
    onSuccess: invalidate,
  });
}

export const errorMessage = (err: unknown, fallback: string) =>
  (err as { message?: string } | null)?.message || fallback;

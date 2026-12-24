export type TCalendarEventResponse = {
  id: string;
  title: string;
  link?: string | null;
  color: string;
  start: string; // ISO DateTime from backend
  end: string; // ISO DateTime from backend
  meetingStatus?: string | null;
  createdAt: string;
  updatedAt: string;
};

export type TGetAllCalendarEventRequest = {
  page?: number;
  rows?: number;
  searchFilters?: Record<string, string>;
  filters?: Record<string, string>;
  orderKey?: string;
  orderRule?: "asc" | "desc";
};

export type TCreateCalendarEventRequest = {
  title: string;
  link?: string | null;
  color: string;
  start: Date | string;
  end: Date | string;
};

export type TUpdateCalendarEventRequest = Partial<TCreateCalendarEventRequest>;

export type TContactMeetings = {
  upcoming: TCalendarEventResponse[];
  recent: TCalendarEventResponse[];
};

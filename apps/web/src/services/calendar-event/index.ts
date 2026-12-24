import type { TResponse } from "@palaloe/contracts";
import { api, getError, getParams } from "@/utils/api";
import type {
  TCalendarEventResponse,
  TCreateCalendarEventRequest,
  TGetAllCalendarEventRequest,
  TContactMeetings,
  TUpdateCalendarEventRequest,
} from "./types";

export const getAllCalendarEvent = async (
  data?: TGetAllCalendarEventRequest,
) => {
  try {
    const response = await api.get<TResponse<TCalendarEventResponse[]>>(
      `/crm/calendar-events?${getParams(data || {})}`,
    );
    return response.data;
  } catch (error) {
    throw getError(error);
  }
};

export const getCalendarEvent = async (id: string) => {
  try {
    const response = await api.get<TResponse<TCalendarEventResponse>>(
      `/crm/calendar-events/${id}`,
    );
    return response.data;
  } catch (error) {
    throw getError(error);
  }
};

export const createCalendarEvent = async (
  data: TCreateCalendarEventRequest,
) => {
  try {
    const response = await api.post<TResponse<TCalendarEventResponse>>(
      `/crm/calendar-events`,
      data,
    );
    return response.data;
  } catch (error) {
    throw getError(error);
  }
};

export const updateCalendarEvent = async (
  id: string,
  data: TUpdateCalendarEventRequest,
) => {
  try {
    const response = await api.put<TResponse<TCalendarEventResponse>>(
      `/crm/calendar-events/${id}`,
      data,
    );
    return response.data;
  } catch (error) {
    throw getError(error);
  }
};

export const deleteCalendarEvent = async (id: string) => {
  try {
    const response = await api.delete<TResponse<null>>(
      `/crm/calendar-events/${id}`,
    );
    return response.data;
  } catch (error) {
    throw getError(error);
  }
};

export const completeCalendarEvent = async (id: string) => {
  try {
    const response = await api.post<TResponse<null>>(
      `/crm/calendar-events/${id}/complete`,
    );
    return response.data;
  } catch (error) {
    throw getError(error);
  }
};

export const cancelCalendarEvent = async (id: string) => {
  try {
    const response = await api.post<TResponse<null>>(
      `/crm/calendar-events/${id}/cancel`,
    );
    return response.data;
  } catch (error) {
    throw getError(error);
  }
};

export const getContactCalendarEvents = async (contactId: string) => {
  try {
    const response = await api.get<TResponse<TContactMeetings>>(
      `/crm/contacts/${contactId}/calendar-events`,
    );
    return response.data;
  } catch (error) {
    throw getError(error);
  }
};

import type { TFieldError, TResponse } from "@palaloe/contracts";
import axios from "axios";

/** The API as the browser reaches it: this app's own server adds the session. */
export const PROXY_PREFIX = "/api/proxy";

export const api = axios.create({ baseURL: PROXY_PREFIX });

let leaving = false;

/**
 * Leaves with a full page load instead of the router. When who is signed in
 * changes, nothing the page still holds may be carried over.
 */
export function leaveTo(path: string) {
  if (leaving) return;
  leaving = true;
  window.location.assign(path);
}

/** The session is over. */
export const goToLogin = () => leaveTo("/login");

api.interceptors.response.use(undefined, (error) => {
  if (axios.isAxiosError(error) && error.response?.status === 401) goToLogin();
  return Promise.reject(error);
});

export type TApiError = {
  message: string;
  errors: TFieldError[];
  /** Unset when the server could not be reached at all. */
  status?: number;
};

/** What went wrong, in words the person can read. */
export function getError(error: unknown): TApiError {
  if (!axios.isAxiosError<TResponse<unknown>>(error)) {
    return { message: "Something went wrong", errors: [] };
  }
  if (!error.response) {
    return {
      message: "Can't reach the server. Check your connection.",
      errors: [],
    };
  }
  const { data, status } = error.response;
  const errors = data?.errors ?? [];
  return {
    message: errors[0]?.message ?? data?.message ?? "Something went wrong",
    errors,
    status,
  };
}

/** `api.get` and friends, unwrapped: the content, or a thrown TApiError. */
export async function request<T>(
  method: "get" | "post" | "put" | "patch" | "delete",
  url: string,
  data?: unknown,
): Promise<T> {
  try {
    const response = await api.request<TResponse<T>>({ method, url, data });
    return response.data.content as T;
  } catch (error) {
    throw getError(error);
  }
}

/** How the list endpoints take a page, filters and an order. */
export type TListParams = {
  page?: number;
  rows?: number;
  searchFilters?: Record<string, string>;
  filters?: Record<string, string>;
  orderKey?: string;
  orderRule?: "asc" | "desc";
};

export function getParams(params: TListParams): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === "") continue;
    query.set(
      key,
      typeof value === "object" ? JSON.stringify(value) : String(value),
    );
  }
  return query.toString();
}

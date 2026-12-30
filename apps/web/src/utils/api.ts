import {
  PROOF_NEEDED,
  type TFieldError,
  type TResponse,
} from "@palaloe/contracts";
import { forgetCached } from "@/components/analytics/cached-query";
import { said, t } from "@/i18n";
import { confirmItsYou } from "@/stores/proof";

/** The API as the browser reaches it: this app's own server adds the session. */
export const PROXY_PREFIX = "/api/proxy";

let leaving = false;

/**
 * Leaves with a full page load instead of the router. When who is signed in
 * changes, nothing the page still holds may be carried over.
 */
export function leaveTo(path: string) {
  if (leaving) return;
  leaving = true;
  if (path === "/login") forgetCached();
  window.location.assign(path);
}

/** The session is over. */
export const goToLogin = () => leaveTo("/login");

export type TApiError = {
  message: string;
  errors: TFieldError[];
  /** Unset when the server could not be reached at all. */
  status?: number;
};

type TMethod = "get" | "post" | "put" | "patch" | "delete";

/** An answer that is not 2xx, or none at all. */
class ApiFailure extends Error implements TApiError {
  constructor(
    message: string,
    readonly errors: TFieldError[] = [],
    readonly status?: number,
  ) {
    super(message);
  }
}

async function ask(
  method: TMethod,
  path: string,
  data?: unknown,
): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(path, {
      method: method.toUpperCase(),
      ...(data === undefined
        ? {}
        : {
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(data),
          }),
    });
  } catch {
    throw new ApiFailure(t("Can't reach the server. Check your connection."));
  }
  if (response.ok) return response;
  const body = (await response.json().catch(() => null)) as unknown;
  const { errors = [], message } = (body ?? {}) as Partial<TResponse<unknown>>;
  // The API speaks English to everyone; from here on it is theirs.
  throw new ApiFailure(
    said(errors[0]?.message ?? message ?? t("Something went wrong")),
    errors.map((error) => ({ ...error, message: said(error.message) })),
    response.status,
  );
}

/** One request to this app's own server. Throws an ApiFailure. */
export async function call<T>(
  method: TMethod,
  path: string,
  data?: unknown,
): Promise<T> {
  const response = await ask(method, path, data);
  return (await response.json().catch(() => null)) as T;
}

/**
 * A session that is over leads to the sign-in page. Where the API first wants to
 * know that it is still them, they are asked, and it is tried once more.
 */
async function signedIn<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run().catch(async (error) => {
      if (getError(error).status !== PROOF_NEEDED) throw error;
      if (await confirmItsYou()) return run();
      throw new ApiFailure(t("Nothing was changed"), [], PROOF_NEEDED);
    });
  } catch (error) {
    if (getError(error).status === 401) goToLogin();
    throw error;
  }
}

/** A request to the API. */
const send = async <T>(method: TMethod, url: string, data?: unknown) => ({
  data: await signedIn(() => call<T>(method, `${PROXY_PREFIX}${url}`, data)),
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- each caller says what it gets
type TAny = any;
export const api = {
  get: <T = TAny>(url: string) => send<T>("get", url),
  post: <T = TAny>(url: string, data?: unknown) => send<T>("post", url, data),
  put: <T = TAny>(url: string, data?: unknown) => send<T>("put", url, data),
  patch: <T = TAny>(url: string, data?: unknown) => send<T>("patch", url, data),
  delete: <T = TAny>(url: string) => send<T>("delete", url),
};

/** What went wrong, in words the person can read. */
export const getError = (error: unknown): TApiError =>
  error instanceof ApiFailure
    ? error
    : { message: t("Something went wrong"), errors: [] };

/** `api.get` and friends, unwrapped: the content, or a thrown TApiError. */
export async function request<T>(
  method: TMethod,
  url: string,
  data?: unknown,
): Promise<T> {
  try {
    const response = await send<TResponse<T>>(method, url, data);
    return response.data.content as T;
  } catch (error) {
    throw getError(error);
  }
}

/** The same, where what comes back is a file. */
export async function requestFile(
  method: TMethod,
  url: string,
  data?: unknown,
): Promise<Blob> {
  try {
    const path = `${PROXY_PREFIX}${url}`;
    return await (await signedIn(() => ask(method, path, data))).blob();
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

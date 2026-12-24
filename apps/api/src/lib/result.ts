import type { TFieldError } from "@palaloe/contracts";

/** Statuses a service may fail with; the HTTP layer sends them as they are. */
export type FailureStatus = 400 | 401 | 403 | 404 | 409 | 422 | 429 | 500 | 503;

export type Failure = {
  ok: false;
  status: FailureStatus;
  /** Shown to the person using the app, so it says what to do. */
  message: string;
  fields: TFieldError[];
};

/** What a service answers: its data, or why there is none. */
export type Result<T> = { ok: true; data: T } | Failure;

export const ok = <T>(data: T): Result<T> => ({ ok: true, data });

export const fail = (
  message: string,
  status: FailureStatus,
  fields: TFieldError[] = []
): Failure => ({ ok: false, status, message, fields });

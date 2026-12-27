import "server-only";
import type { TResponse } from "@palaloe/contracts";
import { NextResponse } from "next/server";

/** An answer from this server in the API's shape, so callers read one thing. */
export const answer = <T>(
  status: number,
  message: string,
  content: T | null = null,
) =>
  NextResponse.json({ content, message, errors: [] } satisfies TResponse<T>, {
    status,
    headers: { "Cache-Control": "no-store" },
  });

export const unreachable = () =>
  answer(502, "The server cannot be reached. Try again in a moment.");

/** Its own limit comes too late: by then all of it is in this one's memory. */
const MAX_BODY_BYTES = 1024 * 1024;

/**
 * Refuses a body before reading it; files go straight to the bucket. One that
 * does not say its length arrives in pieces, which no page of ours does.
 */
export function tooLarge(request: Request) {
  const length = request.headers.get("content-length");
  const isTooLarge = length
    ? !(Number(length) <= MAX_BODY_BYTES)
    : request.headers.has("transfer-encoding");
  return isTooLarge ? answer(413, "The request is too large") : null;
}

export const foreign = () =>
  answer(403, "Refused: this came from another site");

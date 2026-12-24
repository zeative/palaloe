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
export const foreign = () =>
  answer(403, "Refused: this came from another site");

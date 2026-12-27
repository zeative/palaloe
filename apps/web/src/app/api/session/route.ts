import { answer, foreign, unreachable } from "@/server/answers";
import {
  callApi,
  dropSession,
  isForeign,
  keepSession,
  tokenOf,
} from "@/server/session";
import { startSession } from "@/server/start-session";
import { type TResponse, type TUser, apiUrl } from "@palaloe/contracts";
import type { NextRequest } from "next/server";

export const dynamic = "force-dynamic";

/** Signs in with a password. */
export const POST = (request: NextRequest) =>
  startSession(request, apiUrl.auth.session);

/**
 * Is this browser still signed in? Asked by open tabs. 401 means the session
 * is over; anything else says nothing about it.
 */
export async function GET(request: NextRequest) {
  const token = tokenOf(request);
  if (!token) return answer(401, "Signed out");
  let response: Response;
  try {
    response = await callApi(apiUrl.auth.session, { token });
  } catch {
    return unreachable();
  }
  if (response.status === 401) {
    const over = answer(401, "Signed out");
    dropSession(over);
    return over;
  }
  if (!response.ok) return unreachable();
  // Whoever they are by now: their role may be another one.
  const { content } = (await response.json()) as TResponse<{ user: TUser }>;
  const alive = answer(200, "Signed in", content);
  // A session in use is extended, and the cookie with it.
  keepSession(request, alive, token);
  return alive;
}

/** Signs out. The cookie goes even when the API cannot be told. */
export async function DELETE(request: NextRequest) {
  if (isForeign(request)) return foreign();
  const token = tokenOf(request);
  if (token) {
    await callApi(apiUrl.auth.session, { method: "DELETE", token }).catch(
      () => undefined,
    );
  }
  const signedOut = answer(200, "Signed out");
  dropSession(signedOut);
  return signedOut;
}

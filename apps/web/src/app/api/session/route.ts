import { answer, foreign, tooLarge, unreachable } from "@/server/answers";
import {
  callApi,
  dropSession,
  isForeign,
  keepSession,
  tokenOf,
} from "@/server/session";
import {
  type TResponse,
  type TSession,
  type TUser,
  apiUrl,
} from "@palaloe/contracts";
import type { NextRequest } from "next/server";

export const dynamic = "force-dynamic";

/** Signs in: the token goes into the cookie, the person back to the page. */
export async function POST(request: NextRequest) {
  if (isForeign(request)) return foreign();
  const refused = tooLarge(request);
  if (refused) return refused;
  let response: Response;
  let body: TResponse<TSession>;
  try {
    response = await callApi(apiUrl.auth.session, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": request.headers.get("user-agent") ?? "",
        // The API slows down guessing per address: pass on whose it is.
        ...forwardedFor(request),
      },
      body: await request.text(),
    });
    body = await response.json();
  } catch {
    return unreachable();
  }
  if (!response.ok || !body.content) {
    return answer(response.status, body.message);
  }
  const { user, token } = body.content;
  const signedIn = answer<{ user: TUser }>(200, body.message, { user });
  keepSession(request, signedIn, token);
  return signedIn;
}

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

function forwardedFor(request: NextRequest): Record<string, string> {
  const chain = request.headers.get("x-forwarded-for");
  return chain ? { "X-Forwarded-For": chain } : {};
}

import "server-only";
import type {
  TResponse,
  TSecondStep,
  TSession,
  TUser,
} from "@palaloe/contracts";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { answer, foreign, tooLarge, unreachable } from "./answers";
import { callApi, isForeign, keepSession } from "./session";

/**
 * Signs in, whichever way: the token goes into the cookie, the person back to the
 * page. Where there is a second step first, the page gets its ticket.
 */
export async function startSession(request: NextRequest, path: string) {
  if (isForeign(request)) return foreign();
  const refused = tooLarge(request);
  if (refused) return refused;
  let response: Response;
  let body: TResponse<TSession | TSecondStep>;
  try {
    response = await callApi(path, {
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
    // The field with it, for the page to say it there.
    return NextResponse.json(body, {
      status: response.status,
      headers: { "Cache-Control": "no-store" },
    });
  }
  if (!("token" in body.content)) {
    return answer<TSecondStep>(200, body.message, body.content);
  }
  const { user, token } = body.content;
  const signedIn = answer<{ user: TUser }>(200, body.message, { user });
  keepSession(request, signedIn, token);
  return signedIn;
}

function forwardedFor(request: NextRequest): Record<string, string> {
  const chain = request.headers.get("x-forwarded-for");
  return chain ? { "X-Forwarded-For": chain } : {};
}

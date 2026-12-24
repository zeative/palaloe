import { answer, foreign, unreachable } from "@/server/answers";
import { callApi, dropSession, isForeign, tokenOf } from "@/server/session";
import { apiUrl } from "@palaloe/contracts";
import { type NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const PREFIX = "/api/proxy";
const REQUEST_HEADERS = [
  "accept",
  "content-type",
  "x-forwarded-for",
  "user-agent",
];
const RESPONSE_HEADERS = [
  "cache-control",
  "content-disposition",
  "content-type",
  "retry-after",
  "x-content-type-options",
  "x-request-id",
];

const pick = (from: Headers, names: string[]) =>
  Object.fromEntries(
    names.flatMap((name) => {
      const value = from.get(name);
      return value ? [[name, value]] : [];
    }),
  );

/**
 * The browser's way to the API: adds the session from the cookie and passes
 * the answer on as it is.
 */
async function forward(request: NextRequest) {
  if (isForeign(request)) return foreign();
  const path = request.nextUrl.pathname.slice(PREFIX.length);
  // Its answer carries the token, which must not reach the page: signing in
  // goes through /api/session.
  if (path === apiUrl.auth.session) return answer(404, "Not found");

  let response: Response;
  try {
    response = await callApi(`${path}${request.nextUrl.search}`, {
      method: request.method,
      token: tokenOf(request),
      headers: pick(request.headers, REQUEST_HEADERS),
      body: ["GET", "HEAD"].includes(request.method)
        ? undefined
        : await request.arrayBuffer(),
    });
  } catch {
    return unreachable();
  }

  const passedOn = new NextResponse(response.body, {
    status: response.status,
    headers: pick(response.headers, RESPONSE_HEADERS),
  });
  if (response.status === 401) dropSession(passedOn);
  return passedOn;
}

export {
  forward as GET,
  forward as POST,
  forward as PUT,
  forward as PATCH,
  forward as DELETE,
};

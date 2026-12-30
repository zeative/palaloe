import { answer, foreign, tooLarge, unreachable } from "@/server/answers";
import {
  callApi,
  chosenHere,
  dropSession,
  isForeign,
  tokenOf,
} from "@/server/session";
import { apiUrl } from "@palaloe/contracts";
import { type NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const PREFIX = "/api/proxy";
const REQUEST_HEADERS = [
  "accept",
  "content-type",
  // A video is asked for a stretch at a time.
  "range",
  // Where the page is, which a passkey is tied to.
  "origin",
  "x-forwarded-for",
  "user-agent",
  "accept-language",
];
const RESPONSE_HEADERS = [
  "accept-ranges",
  "content-length",
  "content-range",
  "cache-control",
  "content-disposition",
  "content-type",
  "retry-after",
  "x-content-type-options",
  "x-request-id",
];

/** As the API reads it: "/auth/%73ession" is "/auth/session" there. */
const spelledOut = (path: string) => {
  try {
    return decodeURIComponent(path);
  } catch {
    return null;
  }
};

/**
 * Data and files, never a page: opened by itself, nothing in it runs. The browser's own
 * viewer draws a PDF, a video and a sound, which this would stop.
 */
const ALONE = "frame-ancestors 'none'";
const NOTHING_RUNS = `default-src 'none'; style-src 'unsafe-inline'; sandbox; ${ALONE}`;
const DRAWN = /^(application\/pdf|video\/|audio\/)/;

const pick = (from: Headers, names: string[]) =>
  Object.fromEntries(
    names.flatMap((name) => {
      const value = from.get(name);
      return value ? [[name, value]] : [];
    }),
  );

/**
 * Their answer carries the token, which must not reach the page: signing in goes
 * through /api/session.
 */
const WITH_TOKEN: string[] = [
  apiUrl.auth.session,
  apiUrl.auth.sessionCode,
  apiUrl.auth.sessionPasskey,
];

/**
 * The browser's way to the API: adds the session from the cookie and passes
 * the answer on as it is.
 */
async function forward(request: NextRequest) {
  if (isForeign(request)) return foreign();
  const path = request.nextUrl.pathname.slice(PREFIX.length);
  // The API holds a file to the size it was announced with.
  const isFile =
    request.method === "PUT" && path.startsWith(apiUrl.crm.file(""));
  const refused = isFile ? null : tooLarge(request);
  if (refused) return refused;
  const plain = spelledOut(path);
  if (plain === null || WITH_TOKEN.includes(plain))
    return answer(404, "Not found");

  let response: Response;
  try {
    response = await callApi(`${path}${request.nextUrl.search}`, {
      method: request.method,
      token: tokenOf(request),
      headers: {
        ...pick(request.headers, REQUEST_HEADERS),
        ...(await chosenHere()),
      },
      // A file goes through as it comes in, and is never held here whole.
      ...(isFile
        ? { body: request.body, duplex: "half" }
        : ["GET", "HEAD"].includes(request.method)
          ? {}
          : { body: await request.arrayBuffer() }),
    });
  } catch {
    return unreachable();
  }

  const passedOn = new NextResponse(response.body, {
    status: response.status,
    headers: {
      ...pick(response.headers, RESPONSE_HEADERS),
      "Content-Security-Policy": DRAWN.test(
        response.headers.get("content-type") ?? "",
      )
        ? ALONE
        : NOTHING_RUNS,
    },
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

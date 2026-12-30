import "server-only";
import {
  LANGUAGE_HEADER,
  type TResponse,
  type TUser,
  apiUrl,
  isLanguage,
} from "@palaloe/contracts";
import { cookies, headers as headersNow } from "next/headers";
import { redirect } from "next/navigation";
import type { NextRequest, NextResponse } from "next/server";
import { cache } from "react";
import { LANGUAGE_COOKIE } from "@/constants/brand";
import { serverEnv } from "./env";
import { originOf } from "./origin";

/**
 * The session lives in one httpOnly cookie. Only this server reads it: the
 * browser calls the API through /api/proxy, so no script on the page can ever
 * hold the token.
 */
const COOKIE = "palaloe_session";

/** Outlives the API's own limit, which decides when a session is over. */
const COOKIE_MAX_AGE_S = 60 * 24 * 60 * 60;

export const tokenOf = (request: NextRequest) =>
  request.cookies.get(COOKIE)?.value;

export function keepSession(
  request: NextRequest,
  response: NextResponse,
  token: string,
) {
  response.cookies.set(COOKIE, token, {
    httpOnly: true,
    // Localhost is plain HTTP in development, and a new install is opened by
    // its server's number before it has a name.
    secure:
      originOf(request.headers).isSafe ||
      (process.env.NODE_ENV === "production" && !allowsPlainHttp()),
    sameSite: "lax",
    path: "/",
    maxAge: COOKIE_MAX_AGE_S,
  });
}

/** Set by compose.yaml, whose proxy only offers plain HTTP to an install without a name. */
const allowsPlainHttp = () => process.env.INSECURE_COOKIES === "true";

export const dropSession = (response: NextResponse) =>
  response.cookies.delete(COOKIE);

/** The token of whoever asks, for a call the layout makes on their behalf. */
export const sessionToken = async () => (await cookies()).get(COOKIE)?.value;

/** Whose request this is: the API keeps where a session is used from. */
const CALLER_HEADERS = ["x-forwarded-for", "user-agent", "accept-language"];

/** What they chose to read on this browser, for what the API writes them. */
export async function chosenHere(): Promise<Record<string, string>> {
  const chosen = (await cookies()).get(LANGUAGE_COOKIE)?.value;
  return isLanguage(chosen) ? { [LANGUAGE_HEADER]: chosen } : {};
}

/** Calls the API from this server, as whoever holds `token`. */
export async function callApi(
  path: string,
  { token, ...init }: RequestInit & { token?: string; duplex?: "half" } = {},
) {
  const headers = new Headers(init.headers);
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
    const theirs = await headersNow();
    for (const name of CALLER_HEADERS) {
      const value = theirs.get(name);
      if (value && !headers.has(name)) headers.set(name, value);
    }
  }
  return fetch(`${serverEnv().API_URL}${path}`, {
    cache: "no-store",
    redirect: "manual",
    ...init,
    headers,
  });
}

/**
 * Who is signed in, or null. Asked once per render however many layouts want
 * to know. An API that cannot be reached throws, and the error page says so:
 * sending someone to sign in would not help them.
 */
export const currentUser = cache(async (): Promise<TUser | null> => {
  const token = await sessionToken();
  if (!token) return null;
  const response = await callApi(apiUrl.auth.session, { token });
  if (response.status === 401) return null;
  if (!response.ok) throw new Error(`The API answered ${response.status}`);
  const body = (await response.json()) as TResponse<{ user: TUser }>;
  return body.content?.user ?? null;
});

/** For layouts: the signed-in person, or off to /login. */
export async function requireUser(): Promise<TUser> {
  const user = await currentUser();
  if (!user) redirect("/login");
  return user;
}

/**
 * Whether another website made the browser send this. The cookie travels with
 * such a request, so nothing that changes anything may act on it.
 */
export function isForeign(request: NextRequest): boolean {
  if (["GET", "HEAD"].includes(request.method)) return false;
  const site = request.headers.get("sec-fetch-site");
  if (site) return site !== "same-origin";
  const origin = request.headers.get("origin");
  if (!origin) return false;
  const { host } = originOf(request.headers);
  return !URL.canParse(origin) || new URL(origin).host !== host;
}

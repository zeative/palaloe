import { answer, unreachable } from "@/server/answers";
import { serverEnv } from "@/server/env";
import { callApi, tokenOf } from "@/server/session";
import { type TResponse, apiUrl } from "@palaloe/contracts";
import type { NextRequest } from "next/server";

export const dynamic = "force-dynamic";

/**
 * Where to open the live inbox socket. A browser cannot send a header with a
 * socket, so the API issues a ticket for the URL: it works once, for thirty
 * seconds, which makes a copy in an access log worthless.
 */
export async function GET(request: NextRequest) {
  const token = tokenOf(request);
  if (!token) return answer(401, "Signed out");
  try {
    const response = await callApi(apiUrl.site.realtime, { token });
    if (!response.ok) return answer(response.status, "No ticket");
    const { content } = (await response.json()) as TResponse<{
      ticket: string;
    }>;
    if (!content) return unreachable();

    const { API_PUBLIC_URL, API_URL } = serverEnv();
    const url = new URL(apiUrl.site.realtime, API_PUBLIC_URL ?? API_URL);
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    url.searchParams.set("ticket", content.ticket);
    return answer(200, "OK", { url: url.href });
  } catch {
    return unreachable();
  }
}

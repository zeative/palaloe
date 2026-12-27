import "server-only";
import { type TAuthStatus, type TResponse, apiUrl } from "@palaloe/contracts";
import { cache } from "react";
import { callApi } from "./session";

/**
 * What the pages before signing in need to know. Null when the API cannot be
 * reached: those pages still render, and their form says what is wrong.
 */
export const authStatus = cache(async (): Promise<TAuthStatus | null> => {
  try {
    const response = await callApi(apiUrl.auth.setup);
    const body = (await response.json()) as TResponse<TAuthStatus>;
    return response.ok ? body.content : null;
  } catch {
    return null;
  }
});

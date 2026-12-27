import "server-only";
import {
  type TAppearance,
  type TResponse,
  DEFAULT_APPEARANCE,
  apiUrl,
} from "@palaloe/contracts";
import { cache } from "react";
import { REPOSITORY } from "@/constants/brand";
import { callApi } from "./session";

/** How this install looks. Palaloe's own look while the API cannot be asked. */
export const appearance = cache(async (): Promise<TAppearance> => {
  try {
    const response = await callApi(apiUrl.appearance.root, {
      signal: AbortSignal.timeout(3_000),
    });
    if (!response.ok) return DEFAULT_APPEARANCE;
    const body = (await response.json()) as TResponse<TAppearance>;
    return body.content ?? DEFAULT_APPEARANCE;
  } catch {
    return DEFAULT_APPEARANCE;
  }
});

const HOUR_MS = 60 * 60 * 1000;
let stars: { count: number | null; askedAt: number } = {
  count: null,
  askedAt: 0,
};

/**
 * Stars on GitHub, as last heard. Asked for by this server every few hours,
 * behind whoever is waiting for a page and never in their way: an install
 * without internet, or a repository that is not public yet, shows no number.
 */
export function repositoryStars(): number | null {
  const wait = stars.count === null ? HOUR_MS / 2 : 6 * HOUR_MS;
  if (Date.now() - stars.askedAt > wait) {
    stars = { ...stars, askedAt: Date.now() };
    void ask();
  }
  return stars.count;
}

async function ask() {
  try {
    const { pathname } = new URL(REPOSITORY);
    const response = await fetch(`https://api.github.com/repos${pathname}`, {
      headers: { Accept: "application/vnd.github+json", "User-Agent": "inbox" },
      signal: AbortSignal.timeout(8_000),
      cache: "no-store",
    });
    if (!response.ok) return;
    const { stargazers_count: count } = (await response.json()) as {
      stargazers_count?: unknown;
    };
    if (typeof count === "number") stars = { count, askedAt: Date.now() };
  } catch {
    // Tried again in a while.
  }
}

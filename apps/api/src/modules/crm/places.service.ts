import { placeIn, type TPlace } from "@palaloe/contracts";
import { fail, ok, type Result } from "$lib/result";

/**
 * "Share" in Google Maps gives a short link, which only says where it is of
 * once it is followed. Nothing but Google's own addresses is asked.
 */
const GOOGLE =
  /^(maps\.app\.goo\.gl|goo\.gl|(www\.|maps\.)?google\.(com|co\.id))$/;
const MAX_HOPS = 5;

export async function find(link: string): Promise<Result<TPlace>> {
  let text = link;
  for (let hop = 0; hop < MAX_HOPS; hop++) {
    const place = placeIn(text);
    if (place) return ok(place);
    if (!URL.canParse(text)) break;
    const url = new URL(text);
    if (url.protocol !== "https:" || !GOOGLE.test(url.hostname)) break;
    try {
      const response = await fetch(url, {
        redirect: "manual",
        signal: AbortSignal.timeout(8_000),
      });
      const next = response.headers.get("location");
      if (!next) break;
      text = new URL(next, url).href;
    } catch {
      return fail("Google Maps did not answer. Try again.", 422);
    }
  }
  return fail("There is no place in that link. Copy it from Google Maps.", 422);
}

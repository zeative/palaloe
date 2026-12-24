import { PROXY_PREFIX } from "./api";

/**
 * A received WhatsApp attachment comes back as an API path
 * (`/crm/messages/:id/media`): its bytes need the session, so the browser
 * loads it through the proxy like every other API call. Absolute URLs
 * (Instagram's CDN, uploads) pass through untouched.
 */
export function mediaSrc(
  url: string | null | undefined,
): string | null | undefined {
  if (!url || !url.startsWith("/crm/")) return url;
  return `${PROXY_PREFIX}${url}`;
}

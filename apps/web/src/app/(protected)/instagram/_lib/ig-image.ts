import { PROXY_PREFIX } from "@/utils/api";

// Instagram's CDN (and the imginn.com mirror ZPI serves avatars from) sets a
// Cross-Origin-Resource-Policy header that blocks direct <img src> hotlinking, so every
// scraped image URL has to be routed through our own backend proxy first. It goes via
// the same-origin API proxy so the request carries the session cookie.
export function proxiedImageUrl(url: string | undefined): string | undefined {
  if (!url) return undefined;
  return `${PROXY_PREFIX}/crm/channels/instagram/image?url=${encodeURIComponent(url)}`;
}

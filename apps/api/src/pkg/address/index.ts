import { env } from "$pkg/config";

/**
 * Where this install is reached from outside. Emails link to the web app,
 * platforms deliver messages to the API, and both have to be told. In order:
 * the name set in the app (modules/domain), the server's settings, and the
 * address the owner was seen to open it at.
 */

const trimmed = (url: string | undefined) => url?.replace(/\/+$/, "") || null;

let own: string | null = null;
export function setOwnHost(host: string | null) {
  own = host && `https://${host}`;
}

type TFound = {
  origin: string;
  /** What platforms send there gets to the API, not only to the web app. */
  isWhole: boolean;
};
let found: TFound | null = null;
export function setFound(address: TFound | null) {
  found = address;
}

/** The web app's public address, without a slash at the end; null if unknown. */
export const webAddress = (): string | null =>
  own ?? trimmed(env.WEB_URL) ?? found?.origin ?? null;

/** The API's, for webhooks and links to files. */
export const apiAddress = (): string | null =>
  own ?? trimmed(env.API_PUBLIC_URL) ?? (found?.isWhole ? found.origin : null);

/** Who said so. */
export const addressFrom = (): "app" | "server" | "found" | null =>
  own ? "app" : trimmed(env.WEB_URL) ? "server" : found ? "found" : null;

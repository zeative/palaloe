import type { TBrandPicture, TLanguage } from "@palaloe/contracts";

/** The product. Who runs this deployment is set on the server: OPERATOR_NAME. */
export const APP_NAME = "Palaloe";

/** One sentence for metadata, the web manifest and link previews. */
const TAGLINE: Record<TLanguage, string> = {
  en: "One inbox and CRM for WhatsApp, Instagram, Facebook, Threads, TikTok, Discord, email and marketplace chats, with an AI you can see and correct.",
  id: "Satu inbox dan CRM untuk WhatsApp, Instagram, Facebook, Threads, TikTok, Discord, email, dan chat marketplace, dengan AI yang bisa Anda lihat dan koreksi.",
};
/** In the install's own language: whoever is sent a link has not chosen one. */
export const taglineIn = (language: TLanguage | null) =>
  TAGLINE[language ?? "en"];

/** What someone chose to read it in before signing in, on this browser. */
export const LANGUAGE_COOKIE = "palaloe_language";

/** Where the source code of this install is, as the AGPL asks. */
export const REPOSITORY = "https://github.com/zeative/palaloe";

/**
 * Where the browser finds a picture of the install's own (Appearance). One that
 * was only just picked is its own address.
 */
export const pictureUrl = (picture: TBrandPicture, version: string) =>
  version.startsWith("data:") ? version : `/brand/${picture}?v=${version}`;

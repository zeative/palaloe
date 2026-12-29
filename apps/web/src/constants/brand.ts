import type { TBrandPicture } from "@palaloe/contracts";

/** The product. Who runs this deployment is set on the server: OPERATOR_NAME. */
export const APP_NAME = "Palaloe";

/** One sentence for metadata, the web manifest and link previews. */
export const APP_TAGLINE =
  "One inbox and CRM for WhatsApp, Instagram, TikTok, Discord, email and marketplace chats, with an AI you can see and correct.";

/** Where the source code of this install is, as the AGPL asks. */
export const REPOSITORY = "https://github.com/zeative/palaloe";

/**
 * Where the browser finds a picture of the install's own (Appearance). One that
 * was only just picked is its own address.
 */
export const pictureUrl = (picture: TBrandPicture, version: string) =>
  version.startsWith("data:") ? version : `/brand/${picture}?v=${version}`;

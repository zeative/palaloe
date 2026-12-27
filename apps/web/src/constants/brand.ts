/** The product. Who runs this deployment is set on the server: OPERATOR_NAME. */
export const APP_NAME = "Palaloe";

/** One sentence for metadata, the web manifest and link previews. */
export const APP_TAGLINE =
  "One inbox and CRM for WhatsApp, Instagram, TikTok, email and marketplace chats, with an AI you can see and correct.";

/** Where the source code of this install is, as the AGPL asks. */
export const REPOSITORY = "https://github.com/zeative/palaloe";

/** Where the browser finds the install's own logo (Appearance). */
export const logoUrl = (version: string) => `/brand/logo?v=${version}`;

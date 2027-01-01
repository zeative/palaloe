/**
 * Mirrors the backend Prisma `PLATFORM_TYPE` enum, which types both
 * `Contact.category` and `Channel.type`.
 *
 * Keep this list in sync with the backend, but do NOT treat it as exhaustive at
 * runtime: the server can ship a new platform before this client is redeployed,
 * and nothing in the backend's HTTP layer validates `category` — the only guard
 * is the Postgres enum itself.
 */
export const CONTACT_CATEGORIES = [
  "WHATSAPP",
  "INSTAGRAM",
  "FACEBOOK",
  "THREADS",
  "TIKTOK",
  "DISCORD",
  "EMAIL",
  "WEB",
] as const;

/** A category this client knows how to talk about. Safe to use in allow-lists. */
export type TKnownContactCategory = (typeof CONTACT_CATEGORIES)[number];

/**
 * A contact category as it arrives from the server.
 *
 * Known categories autocomplete; any other string still type-checks. The server
 * owns this value, so a display client must neither hard-fail on a platform it
 * has not heard of nor silently relabel it as some other platform.
 */
export type TContactCategory = TKnownContactCategory | (string & {});

/** Human-readable label per known category. The wire values are SCREAMING_CASE. */
const CONTACT_CATEGORY_LABELS: Record<TKnownContactCategory, string> = {
  WHATSAPP: "WhatsApp",
  INSTAGRAM: "Instagram",
  FACEBOOK: "Facebook",
  THREADS: "Threads",
  TIKTOK: "TikTok",
  DISCORD: "Discord",
  EMAIL: "Email",
  WEB: "Web",
};

/** Narrowing guard for the categories this client has explicit handling for. */
export function isKnownContactCategory(
  category: unknown,
): category is TKnownContactCategory {
  return (
    typeof category === "string" &&
    (CONTACT_CATEGORIES as readonly string[]).includes(category)
  );
}

/**
 * Display label for a category of unknown provenance.
 *
 * Never throws and never rewrites one platform as another. A category this
 * client has not heard of is shown **verbatim** rather than blank or coerced,
 * so an operator can see what the record actually says. Only a missing or
 * non-string value falls back to the table's em-dash placeholder.
 */
export function contactCategoryLabel(
  category: unknown,
  fallback = "—",
): string {
  if (isKnownContactCategory(category))
    return CONTACT_CATEGORY_LABELS[category];
  if (typeof category === "string" && category.trim()) return category;
  return fallback;
}

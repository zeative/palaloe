import { z } from "zod";

/**
 * How an install looks: its own name and logo, a colour, and the mood around
 * it. The layout is Palaloe's and stays as it is.
 */

/** The tint of everything around the page. */
export const APPEARANCE_TONES = [
  "paper",
  "plain",
  "sand",
  "sage",
  "mist",
  "lilac",
  "rose",
] as const;
export type TAppearanceTone = (typeof APPEARANCE_TONES)[number];

export const APPEARANCE_CORNERS = ["sharp", "soft", "round"] as const;
export type TAppearanceCorners = (typeof APPEARANCE_CORNERS)[number];

/** What someone sees until they choose for themselves. */
export const APPEARANCE_THEMES = ["light", "dark", "system"] as const;
export type TAppearanceTheme = (typeof APPEARANCE_THEMES)[number];

export const DEFAULT_ACCENT = "#f5be2e";

export const updateAppearanceSchema = z
  .strictObject({
    /** Null or empty goes back to Palaloe. */
    name: z
      .string()
      .trim()
      .max(40)
      .nullable()
      .transform((value) => value || null),
    accent: z
      .string()
      .regex(/^#[0-9a-f]{6}$/i, "A colour such as #f5be2e")
      .toLowerCase(),
    tone: z.enum(APPEARANCE_TONES),
    corners: z.enum(APPEARANCE_CORNERS),
    theme: z.enum(APPEARANCE_THEMES),
    /** Who answers for the customers' data: both, or there is no policy page. */
    operatorName: z
      .string()
      .trim()
      .max(120)
      .nullable()
      .transform((value) => value || null),
    operatorEmail: z
      .union([z.literal(""), z.email("Enter a valid email")])
      .nullable()
      .transform((value) => value || null),
  })
  .partial();
export type TUpdateAppearanceRequest = z.input<typeof updateAppearanceSchema>;

/** Base64 of a logo, after the browser made it a small PNG. */
export const LOGO_MAX_BYTES = 300 * 1024;
export const setLogoSchema = z.strictObject({
  png: z
    .string()
    .min(1)
    .max(Math.ceil(LOGO_MAX_BYTES / 3) * 4, "The logo is too large"),
});
export type TSetLogoRequest = z.input<typeof setLogoSchema>;

/** Public: the sign-in page wears it too. */
export type TAppearance = {
  name: string | null;
  accent: string;
  tone: TAppearanceTone;
  corners: TAppearanceCorners;
  theme: TAppearanceTheme;
  /** Who runs this install, as its privacy policy names them. */
  operatorName: string | null;
  operatorEmail: string | null;
  /** Changes with every new logo, so it can be cached for good; null: none. */
  logo: string | null;
};

export const DEFAULT_APPEARANCE: TAppearance = {
  name: null,
  accent: DEFAULT_ACCENT,
  tone: "paper",
  corners: "soft",
  theme: "light",
  operatorName: null,
  operatorEmail: null,
  logo: null,
};

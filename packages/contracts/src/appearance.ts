import { z } from "zod";
import { LANGUAGE_CODES, type TLanguage } from "./language";

/**
 * How an install looks: its own name, pictures and colours, and what its link
 * shows when someone shares it. The layout is Palaloe's and stays as it is.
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

const colour = z
  .string()
  .regex(/^#[0-9a-f]{6}$/i, "A colour such as #f5be2e")
  .toLowerCase();

export const LINK_TITLE_MAX = 70;
export const LINK_TEXT_MAX = 200;

export const updateAppearanceSchema = z
  .strictObject({
    /** Null or empty goes back to Palaloe. */
    name: z
      .string()
      .trim()
      .max(40)
      .nullable()
      .transform((value) => value || null),
    accent: colour,
    tone: z.enum(APPEARANCE_TONES),
    /** A mood of their own, made from this colour, instead of `tone`. */
    tint: colour.nullable(),
    corners: z.enum(APPEARANCE_CORNERS),
    theme: z.enum(APPEARANCE_THEMES),
    /** For whoever has not chosen one. Null: what their browser asks for. */
    language: z.enum(LANGUAGE_CODES).nullable(),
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
    /** What a shared link says. Null or empty: the name, and what the app is. */
    linkTitle: z
      .string()
      .trim()
      .max(LINK_TITLE_MAX)
      .nullable()
      .transform((value) => value || null),
    linkText: z
      .string()
      .trim()
      .max(LINK_TEXT_MAX)
      .nullable()
      .transform((value) => value || null),
    /** The button to Palaloe on GitHub. */
    showGithub: z.boolean(),
  })
  .partial();
export type TUpdateAppearanceRequest = z.input<typeof updateAppearanceSchema>;

/**
 * The pictures an install can bring, and what each may weigh. The browser makes
 * them small enough before it sends one.
 */
export const BRAND_PICTURE_MAX_BYTES = {
  logo: 300 * 1024,
  /** Instead of the logo, where the theme is dark. */
  logoDark: 300 * 1024,
  /** Square: the browser's tab, and a phone's home screen. */
  icon: 600 * 1024,
  /** With a shared link. WhatsApp leaves out what is much heavier. */
  preview: 300 * 1024,
  /** Behind the sign-in form. */
  signIn: 700 * 1024,
} as const;
export type TBrandPicture = keyof typeof BRAND_PICTURE_MAX_BYTES;
export const BRAND_PICTURES = Object.keys(
  BRAND_PICTURE_MAX_BYTES
) as TBrandPicture[];
export const isBrandPicture = (value: string): value is TBrandPicture =>
  Object.hasOwn(BRAND_PICTURE_MAX_BYTES, value);

/** Base64 of a PNG or a JPEG. */
export const setBrandPictureSchema = z.strictObject({
  picture: z
    .string()
    .min(1)
    .max(
      Math.ceil(Math.max(...Object.values(BRAND_PICTURE_MAX_BYTES)) / 3) * 4,
      "The picture is too large"
    ),
});
export type TSetBrandPictureRequest = z.input<typeof setBrandPictureSchema>;

/** Public: the sign-in page wears it too. */
export type TAppearance = {
  name: string | null;
  accent: string;
  tone: TAppearanceTone;
  tint: string | null;
  corners: TAppearanceCorners;
  theme: TAppearanceTheme;
  language: TLanguage | null;
  /** Who runs this install, as its privacy policy names them. */
  operatorName: string | null;
  operatorEmail: string | null;
  linkTitle: string | null;
  linkText: string | null;
  showGithub: boolean;
  /** Each changes with every new picture, so it can be cached for good; null: none. */
} & Record<TBrandPicture, string | null>;

export const DEFAULT_APPEARANCE: TAppearance = {
  name: null,
  accent: DEFAULT_ACCENT,
  tone: "paper",
  tint: null,
  corners: "soft",
  theme: "light",
  language: null,
  operatorName: null,
  operatorEmail: null,
  linkTitle: null,
  linkText: null,
  showGithub: true,
  logo: null,
  logoDark: null,
  icon: null,
  preview: null,
  signIn: null,
};

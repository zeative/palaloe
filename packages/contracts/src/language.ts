/**
 * The languages the app is in, each by its own name. Another one is a line here and a
 * folder of words in apps/web/src/i18n (CONTRIBUTING.md says how).
 */
export const LANGUAGES = {
  en: "English",
  id: "Bahasa Indonesia",
} as const;
export type TLanguage = keyof typeof LANGUAGES;

export const LANGUAGE_CODES = Object.keys(LANGUAGES) as [
  TLanguage,
  ...TLanguage[],
];
export const isLanguage = (value: unknown): value is TLanguage =>
  typeof value === "string" && Object.hasOwn(LANGUAGES, value);

/** Beside `Accept-Language`: what someone chose on their browser before signing in. */
export const LANGUAGE_HEADER = "x-language";

/** The first of what a browser asks for that there is: "id-ID,id;q=0.9,en;q=0.8". */
export function languageAsked(accepts: string | null): TLanguage | null {
  const asked = (accepts ?? "")
    .split(",")
    .map((one) => {
      const [tag = "", quality] = one
        .trim()
        .toLowerCase()
        .split(/;\s*q=/);
      return { code: tag.split("-")[0], quality: Number(quality ?? 1) };
    })
    .filter(({ quality }) => quality > 0)
    .sort((a, b) => b.quality - a.quality);
  for (const { code } of asked) if (isLanguage(code)) return code;
  return null;
}

import "server-only";
import { type TLanguage, isLanguage, languageAsked } from "@palaloe/contracts";
import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { cache } from "react";
import { LANGUAGE_COOKIE } from "@/constants/brand";
import { currentUser } from "@/server/session";
import { appearance } from "@/server/site";
import indonesian from "./id";
import { type TSay, english, sayer } from "./say";

const SAYERS: Record<TLanguage, TSay> = {
  en: english,
  id: sayer(indonesian),
};

/**
 * What this page is read in: what they chose, on their account or on this browser, else
 * what the owner did, else what their browser asks for.
 */
export const readersLanguage = cache(async (): Promise<TLanguage> => {
  // Without the API, the page that says so is still in their language.
  const user = await currentUser().catch(() => null);
  if (user?.language) return user.language;
  const here = (await cookies()).get(LANGUAGE_COOKIE)?.value;
  if (isLanguage(here)) return here;
  return (
    (await appearance()).language ??
    languageAsked((await headers()).get("accept-language")) ??
    "en"
  );
});

/** For what is drawn on the server: `const { t } = await saying()`. */
export const saying = async (): Promise<TSay> =>
  SAYERS[await readersLanguage()];

/** `export const generateMetadata = titled("Contacts")` */
export const titled = (title: string) => async (): Promise<Metadata> => ({
  title: (await saying()).t(title),
});

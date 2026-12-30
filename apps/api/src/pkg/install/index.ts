import { isLanguage, languageAsked, type TLanguage } from "@palaloe/contracts";
import { requestContext } from "$pkg/logger";
import { prisma } from "$pkg/prisma";

/** The one row that says how this install looks (modules/appearance). */
export const APPEARANCE_ID = "default";

/**
 * What this install is called: in its emails, in an app for codes, and where a
 * phone lists what is linked to it.
 */
export const installName = async (): Promise<string> =>
  (
    await prisma.appearance.findUnique({
      where: { id: APPEARANCE_ID },
      select: { name: true },
    })
  )?.name || "Palaloe";

/**
 * What to say something to someone in, as the web app decides it (i18n/server.ts): what is
 * on their account or on the browser they are at, else what the owner chose for everyone,
 * else what that browser asks for.
 */
export async function languageOf({
  language,
}: {
  language: string | null;
}): Promise<TLanguage> {
  if (isLanguage(language)) return language;
  const here = requestContext.getStore()?.language;
  if (isLanguage(here?.chosen)) return here.chosen;
  const look = await prisma.appearance.findUnique({
    where: { id: APPEARANCE_ID },
    select: { language: true },
  });
  if (isLanguage(look?.language)) return look.language;
  return languageAsked(here?.accepts ?? null) ?? "en";
}

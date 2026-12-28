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

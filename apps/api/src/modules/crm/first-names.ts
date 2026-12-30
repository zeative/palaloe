import type { TLanguage } from "@palaloe/contracts";
import { prisma } from "$pkg/prisma";

/**
 * An install starts with stages and roles that have English names (prisma/migrations), to
 * rename or throw away. An owner who reads another language finds them in that one.
 */

type TNames = Record<string, readonly [english: string, theirs: string]>;

const STAGES: Partial<Record<TLanguage, TNames>> = {
  id: {
    NEW_LEAD: ["New lead", "Prospek baru"],
    IN_CONTACT: ["In contact", "Sedang dihubungi"],
    CALL_BOOKED: ["Call booked", "Telepon dijadwalkan"],
    CALL_FINISHED: ["Call finished", "Sudah ditelepon"],
    CALL_CANCELED: ["Call canceled", "Telepon batal"],
    WON: ["Won", "Menang"],
    LOST: ["Lost", "Kalah"],
  },
};
const DEAL_STAGES: Partial<Record<TLanguage, TNames>> = {
  id: {
    DEAL_NEW: ["New", "Baru"],
    DEAL_TALKING: ["Talking", "Dibicarakan"],
    DEAL_OFFER: ["Offer sent", "Penawaran dikirim"],
    DEAL_AGREED: ["Agreed", "Sepakat"],
  },
};
/** The owner's has no name to change: the app calls it what it is. */
const ROLES: Partial<Record<TLanguage, TNames>> = {
  id: {
    MANAGER: ["Manager", "Manajer"],
    AGENT: ["Agent", "Agen"],
    TRAINER: ["AI trainer", "Pelatih AI"],
    VIEWER: ["Viewer", "Pengamat"],
  },
};

/** Only what still has the name it came with. */
const renames = (names: TNames | undefined) =>
  Object.entries(names ?? {}).map(([id, [name, theirs]]) => ({
    where: { id, name },
    data: { name: theirs },
  }));

export const nameIn = (language: TLanguage) =>
  prisma.$transaction([
    ...renames(STAGES[language]).map((one) => prisma.crmStage.updateMany(one)),
    ...renames(DEAL_STAGES[language]).map((one) =>
      prisma.crmDealStage.updateMany(one)
    ),
    ...renames(ROLES[language]).map((one) => prisma.teamRole.updateMany(one)),
  ]);

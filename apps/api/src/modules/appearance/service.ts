import {
  APPEARANCE_CORNERS,
  APPEARANCE_THEMES,
  APPEARANCE_TONES,
  DEFAULT_APPEARANCE,
  LOGO_MAX_BYTES,
  type TAppearance,
  type updateAppearanceSchema,
} from "@palaloe/contracts";
import type { z } from "zod";
import { fail, ok, type Result } from "$lib/result";
import { prisma } from "$pkg/prisma";

/** How this install looks: one row, made when someone first changes it. */

const ID = "default";

/** What it is called: what an app for codes or a passkey is listed under. */
export const installName = async (): Promise<string> =>
  (
    await prisma.appearance.findUnique({
      where: { id: ID },
      select: { name: true },
    })
  )?.name || "Palaloe";

const COLUMNS = {
  name: true,
  accent: true,
  tone: true,
  corners: true,
  theme: true,
  operatorName: true,
  operatorEmail: true,
  logoAt: true,
} as const;

type TRow = {
  name: string | null;
  accent: string;
  tone: string;
  corners: string;
  theme: string;
  operatorName: string | null;
  operatorEmail: string | null;
  logoAt: Date | null;
};

/** A stored word, or the default when a later version dropped it. */
const one = <T extends string>(options: readonly T[], value: string, or: T) =>
  options.includes(value as T) ? (value as T) : or;

function view(row: TRow | null): TAppearance {
  if (!row) return DEFAULT_APPEARANCE;
  return {
    name: row.name,
    accent: row.accent,
    tone: one(APPEARANCE_TONES, row.tone, DEFAULT_APPEARANCE.tone),
    corners: one(APPEARANCE_CORNERS, row.corners, DEFAULT_APPEARANCE.corners),
    theme: one(APPEARANCE_THEMES, row.theme, DEFAULT_APPEARANCE.theme),
    operatorName: row.operatorName,
    operatorEmail: row.operatorEmail,
    logo: row.logoAt ? row.logoAt.getTime().toString(36) : null,
  };
}

async function save(
  data: Partial<Omit<TRow, "logoAt">> & {
    logo?: Uint8Array<ArrayBuffer> | null;
    logoAt?: Date | null;
  }
): Promise<Result<TAppearance>> {
  const row = await prisma.appearance.upsert({
    where: { id: ID },
    create: { id: ID, ...data },
    update: data,
    select: COLUMNS,
  });
  return ok(view(row));
}

export async function get(): Promise<Result<TAppearance>> {
  return ok(
    view(
      await prisma.appearance.findUnique({ where: { id: ID }, select: COLUMNS })
    )
  );
}

export const update = (data: z.output<typeof updateAppearanceSchema>) =>
  save(data);

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** The browser sends a small PNG whatever was chosen; anything else is refused. */
export async function setLogo(base64: string): Promise<Result<TAppearance>> {
  const bytes = new Uint8Array(Buffer.from(base64, "base64"));
  if (!PNG.every((byte, i) => bytes[i] === byte)) {
    return fail("The logo has to be a PNG", 422);
  }
  if (bytes.length > LOGO_MAX_BYTES) return fail("The logo is too large", 422);
  return save({ logo: bytes, logoAt: new Date() });
}

export const removeLogo = () => save({ logo: null, logoAt: null });

export async function logo(): Promise<Uint8Array<ArrayBuffer> | null> {
  const row = await prisma.appearance.findUnique({
    where: { id: ID },
    select: { logo: true },
  });
  return row?.logo ?? null;
}

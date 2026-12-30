import {
  APPEARANCE_CORNERS,
  APPEARANCE_THEMES,
  APPEARANCE_TONES,
  BRAND_PICTURE_MAX_BYTES,
  DEFAULT_APPEARANCE,
  isLanguage,
  type TAppearance,
  type TBrandPicture,
  type updateAppearanceSchema,
} from "@palaloe/contracts";
import type { z } from "zod";
import { fail, ok, type Result } from "$lib/result";
import { APPEARANCE_ID as ID } from "$pkg/install";
import { prisma } from "$pkg/prisma";

/** How this install looks: one row, made when someone first changes it. */

const COLUMNS = {
  name: true,
  accent: true,
  tone: true,
  tint: true,
  corners: true,
  theme: true,
  language: true,
  operatorName: true,
  operatorEmail: true,
  linkTitle: true,
  linkText: true,
  showGithub: true,
  logoAt: true,
  logoDarkAt: true,
  iconAt: true,
  previewAt: true,
  signInAt: true,
} as const;

type TRow = NonNullable<Awaited<ReturnType<typeof read>>>;

const read = () =>
  prisma.appearance.findUnique({ where: { id: ID }, select: COLUMNS });

/** A stored word, or the default when a later version dropped it. */
const one = <T extends string>(options: readonly T[], value: string, or: T) =>
  options.includes(value as T) ? (value as T) : or;

const versionOf = (at: Date | null) => at?.getTime().toString(36) ?? null;

function view(row: TRow | null): TAppearance {
  if (!row) return DEFAULT_APPEARANCE;
  const { logoAt, logoDarkAt, iconAt, previewAt, signInAt, ...look } = row;
  return {
    ...look,
    tone: one(APPEARANCE_TONES, row.tone, DEFAULT_APPEARANCE.tone),
    corners: one(APPEARANCE_CORNERS, row.corners, DEFAULT_APPEARANCE.corners),
    theme: one(APPEARANCE_THEMES, row.theme, DEFAULT_APPEARANCE.theme),
    language: isLanguage(row.language) ? row.language : null,
    logo: versionOf(logoAt),
    logoDark: versionOf(logoDarkAt),
    icon: versionOf(iconAt),
    preview: versionOf(previewAt),
    signIn: versionOf(signInAt),
  };
}

type TChange = z.output<typeof updateAppearanceSchema> &
  Partial<
    Record<TBrandPicture, Uint8Array<ArrayBuffer> | null> &
      Record<`${TBrandPicture}At`, Date | null>
  >;

const save = async (data: TChange): Promise<Result<TAppearance>> =>
  ok(
    view(
      await prisma.appearance.upsert({
        where: { id: ID },
        create: { id: ID, ...data },
        update: data,
        select: COLUMNS,
      })
    )
  );

export const get = async (): Promise<Result<TAppearance>> =>
  ok(view(await read()));

export const update = (data: z.output<typeof updateAppearanceSchema>) =>
  save(data);

/** By how they start: what is sent as a picture is served as one. */
const KINDS = [
  {
    type: "image/png",
    start: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  },
  { type: "image/jpeg", start: [0xff, 0xd8, 0xff] },
] as const;
const kindOf = (bytes: Uint8Array) =>
  KINDS.find(({ start }) => start.every((byte, i) => bytes[i] === byte))?.type;

/** The browser sends a small one whatever was chosen; anything else is refused. */
export async function setPicture(
  which: TBrandPicture,
  base64: string
): Promise<Result<TAppearance>> {
  const bytes = new Uint8Array(Buffer.from(base64, "base64"));
  if (!kindOf(bytes)) return fail("The picture has to be a PNG or a JPEG", 422);
  if (bytes.length > BRAND_PICTURE_MAX_BYTES[which]) {
    return fail("The picture is too large", 422);
  }
  return save({ [which]: bytes, [`${which}At`]: new Date() });
}

export const removePicture = (which: TBrandPicture) =>
  save({ [which]: null, [`${which}At`]: null });

export async function picture(
  which: TBrandPicture
): Promise<{ type: string; bytes: Uint8Array<ArrayBuffer> } | null> {
  const row = (await prisma.appearance.findUnique({
    where: { id: ID },
    select: { [which]: true },
  })) as Partial<Record<TBrandPicture, Uint8Array<ArrayBuffer> | null>> | null;
  const bytes = row?.[which];
  const type = bytes && kindOf(bytes);
  return type ? { type, bytes } : null;
}

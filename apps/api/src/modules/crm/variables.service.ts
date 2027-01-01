import {
  fillIn,
  firstName,
  formatWhatsappNumber,
  isLanguage,
  momentValues,
  OWNER,
  type ownVariablesSchema,
  type TFieldValue,
  type TLanguage,
  type TOwnVariable,
  type TVariableValues,
  variableKey,
} from "@palaloe/contracts";
import type { z } from "zod";
import { ok, type Result } from "$lib/result";
import { APPEARANCE_ID, installName, languageOf } from "$pkg/install";
import { prisma } from "$pkg/prisma";
import * as Stages from "./deal-stages.service";
import * as Fields from "./fields.service";

/** What "{name}" and the like stand for, where the server writes the message itself. */

/** The store works on Jakarta time, as the dashboard does. */
const jakarta = "Asia/Jakarta";

export async function list(): Promise<Result<TOwnVariable[]>> {
  const rows = await prisma.crmVariable.findMany({
    orderBy: { position: "asc" },
    select: { name: true, text: true },
  });
  return ok(rows);
}

/** All of them at once: what is not in there is gone. */
export async function save({
  variables,
}: z.output<typeof ownVariablesSchema>): Promise<Result<TOwnVariable[]>> {
  await prisma.$transaction([
    prisma.crmVariable.deleteMany(),
    prisma.crmVariable.createMany({
      data: variables.map((one, position) => ({ ...one, position })),
    }),
  ]);
  return list();
}

/** What the shop writes to its customers in, whoever is at the app right now. */
async function shopLanguage(): Promise<TLanguage> {
  const look = await prisma.appearance.findUnique({
    where: { id: APPEARANCE_ID },
    select: { language: true },
  });
  if (isLanguage(look?.language)) return look.language;
  const owner = await prisma.user.findFirst({
    where: { role: OWNER, language: { not: null } },
    orderBy: { createdAt: "asc" },
    select: { language: true },
  });
  return languageOf({ language: owner?.language ?? null });
}

const said = (value: TFieldValue | undefined, isIndonesian: boolean) =>
  value === undefined
    ? ""
    : typeof value === "boolean"
      ? isIndonesian
        ? value
          ? "Ya"
          : "Tidak"
        : value
          ? "Yes"
          : "No"
      : String(value);

export type TAboutWhom = {
  contactId?: string | null;
  dealId?: string | null;
  channelId?: string | null;
  /** Of someone who is no contact yet. */
  name?: string | null;
};

async function valuesOf({
  contactId,
  dealId,
  channelId,
  name,
}: TAboutWhom): Promise<TVariableValues> {
  const language = await shopLanguage();
  const [contact, deal, account, fields, own, currency, shop] =
    await Promise.all([
      contactId
        ? prisma.crmContact.findUnique({
            where: { id: contactId },
            include: { company: { select: { name: true } }, stage: true },
          })
        : null,
      dealId
        ? prisma.crmDeal.findUnique({
            where: { id: dealId },
            include: { stage: { select: { name: true } } },
          })
        : null,
      channelId
        ? prisma.crmChannel.findUnique({ where: { id: channelId } })
        : null,
      Fields.of(),
      prisma.crmVariable.findMany(),
      Stages.currency(),
      installName(),
    ]);
  const ownerId = deal?.ownerId ?? contact?.ownerId;
  const owner = ownerId
    ? await prisma.user.findUnique({
        where: { id: ownerId },
        select: { fullName: true },
      })
    : null;
  const amount =
    deal?.amount == null
      ? ""
      : new Intl.NumberFormat(language === "id" ? "id-ID" : "en-GB", {
          style: "currency",
          currency,
          currencyDisplay: "narrowSymbol",
          maximumFractionDigits: 0,
        })
          .format(Number(deal.amount))
          .replace(/\s/g, " ");
  const full = contact?.name ?? name ?? "";
  const known: TVariableValues = {
    name: firstName(full),
    full_name: full,
    phone: contact?.noWhatsapp ? formatWhatsappNumber(contact.noWhatsapp) : "",
    email: contact?.email,
    username:
      contact?.instagramUsername ??
      contact?.tiktokUsername ??
      contact?.discordUsername ??
      contact?.threadsUsername,
    company: contact?.company?.name,
    stage: contact?.stage?.name,
    owner: owner?.fullName,
    deal: deal?.name,
    deal_amount: amount,
    deal_stage: deal?.stage?.name,
    ...momentValues(new Date(), jakarta, language),
    // Nobody writes it: the shop does.
    me: shop,
    shop,
    account: account?.name,
  };
  for (const field of fields) {
    const row = field.subject === "deal" ? deal : contact;
    if (field.subject === "company" || !row) continue;
    const values = row.fields as Record<string, TFieldValue>;
    const key = variableKey(field.name);
    if (!Object.hasOwn(known, key)) {
      known[key] = said(values[field.id], language === "id");
    }
  }
  const base = { ...known };
  for (const { name: key, text } of own) {
    known[variableKey(key)] = fillIn(text, base);
  }
  return known;
}

/** The text as it is sent. Without anything to fill in nothing is asked. */
export const fillFor = async (
  text: string,
  about: TAboutWhom
): Promise<string> =>
  text.includes("{") ? fillIn(text, await valuesOf(about)) : text;

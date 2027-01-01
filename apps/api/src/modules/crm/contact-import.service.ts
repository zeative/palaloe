import {
  CRM_INSTAGRAM_USERNAME_PATTERN,
  CRM_WHATSAPP_DIGITS_PATTERN,
  type crmImportContactsSchema,
  fieldValueOf,
  formatWhatsappNumber,
  isViaPhone,
  normalizeWhatsappNumber,
  type TCrmImportResult,
  type TCrmPhoneBook,
  type TField,
  type TFieldValues,
} from "@palaloe/contracts";
import { ulid } from "ulid";
import { z } from "zod";
import { fail, ok, type Result } from "$lib/result";
import * as Activity from "$modules/activity/service";
import { whyNot } from "$pkg/connections";
import { log } from "$pkg/logger";
import { prisma } from "$pkg/prisma";
import * as Web from "$pkg/whatsapp-web";
import * as AiSettingsRepository from "./ai-settings.repository";
import * as Companies from "./companies.service";
import * as ContactRepository from "./contact.repository";
import type { TContactListQuery } from "./crm.validation";
import * as Fields from "./fields.service";
import { firstStage } from "./labels.service";
import * as Sight from "./sight";

/** Contacts by the hundreds: in from a file or a phone, and out as a file. */

type TImport = z.output<typeof crmImportContactsSchema>;
type TPerson = {
  name: string;
  phone: string | null;
  instagram: string | null;
  email: string | null;
  tags: string[];
  company: string | null;
  fields: TFieldValues;
};

const EMPTY: TCrmImportResult = { added: 0, updated: 0, kept: 0, invalid: 0 };
const isEmail = (value: string) => z.email().max(254).safeParse(value).success;

/** What tells one person from another. */
const handleOf = ({ phone, instagram, email }: TPerson) =>
  phone ?? (instagram ? `@${instagram.toLowerCase()}` : (email as string));

/** What of it fits: one odd value does not hold up a whole person. */
function valuesIn(
  row: TImport["rows"][number],
  fields: TField[]
): TFieldValues {
  const values: TFieldValues = {};
  for (const field of fields) {
    const value = fieldValueOf(field, row.fields?.[field.id]);
    if (value !== null && value !== undefined) values[field.id] = value;
  }
  return values;
}

/** A row as it can be kept, or null when nobody could be reached with it. */
function read(row: TImport["rows"][number], fields: TField[]): TPerson | null {
  const digits = normalizeWhatsappNumber(row.phone ?? "");
  const phone = CRM_WHATSAPP_DIGITS_PATTERN.test(digits) ? digits : null;
  const username = row.instagram?.trim().replace(/^@/, "") ?? "";
  const instagram = CRM_INSTAGRAM_USERNAME_PATTERN.test(username)
    ? username
    : null;
  const address = row.email?.trim().toLowerCase() ?? "";
  const email = isEmail(address) ? address : null;
  if (!phone && !instagram && !email) return null;
  const tags = (row.tags ?? [])
    .map((tag) => tag.trim().slice(0, 40))
    .filter(Boolean);
  return {
    name:
      row.name.trim().slice(0, 120) ||
      (phone
        ? formatWhatsappNumber(phone)
        : instagram
          ? `@${instagram}`
          : (email as string)),
    phone,
    instagram,
    email,
    tags: [...new Set(tags)].slice(0, 20),
    company: row.company?.trim().slice(0, 120) || null,
    fields: valuesIn(row, fields),
  };
}

export async function importRows({
  rows,
  known,
}: TImport): Promise<Result<TCrmImportResult>> {
  const result = { ...EMPTY };
  // One person once, whatever the file says; their last row counts.
  const people = new Map<string, TPerson>();
  const fields = await Fields.of("contact");
  for (const row of rows) {
    const person = read(row, fields);
    if (person) people.set(handleOf(person), person);
    else result.invalid++;
  }

  const all = [...people.values()];
  const existing = await prisma.crmContact.findMany({
    where: {
      OR: [
        { noWhatsapp: { in: all.flatMap(({ phone }) => phone ?? []) } },
        {
          instagramUsername: {
            in: all.flatMap(({ instagram }) => instagram ?? []),
            mode: "insensitive",
          },
        },
        {
          email: {
            in: all.flatMap(({ email }) => email ?? []),
            mode: "insensitive",
          },
        },
      ],
    },
    select: {
      id: true,
      noWhatsapp: true,
      instagramUsername: true,
      email: true,
      tags: true,
      fields: true,
    },
  });
  // Someone of an account they do not work in is left as they are.
  const ids = existing.map(({ id }) => id);
  const seen = new Set(
    Sight.isLimited()
      ? (
          await prisma.crmContact.findMany({
            where: { AND: [{ id: { in: ids } }, Sight.people()] },
            select: { id: true },
          })
        ).map(({ id }) => id)
      : ids
  );
  const byPhone = new Map(existing.map((one) => [one.noWhatsapp, one]));
  const byUsername = new Map(
    existing.map((one) => [one.instagramUsername?.toLowerCase(), one])
  );
  const byEmail = new Map(
    existing.map((one) => [one.email?.toLowerCase(), one])
  );

  // Each company once, however many people of it are in the file.
  const companies = new Map<string, string>();
  const companyOf = async ({ company }: TPerson) => {
    if (!company) return undefined;
    const key = company.toLowerCase();
    const id = companies.get(key) ?? (await Companies.meet(company)).id;
    companies.set(key, id);
    return id;
  };

  const fresh: (TPerson & { companyId?: string })[] = [];
  for (const person of all) {
    const here =
      (person.phone && byPhone.get(person.phone)) ||
      (person.instagram && byUsername.get(person.instagram.toLowerCase())) ||
      (person.email && byEmail.get(person.email));
    if (!here) fresh.push({ ...person, companyId: await companyOf(person) });
    else if (known === "keep" || !seen.has(here.id)) result.kept++;
    else {
      await ContactRepository.update(here.id, {
        name: person.name,
        ...(person.email ? { email: person.email } : {}),
        tags: [...new Set([...here.tags, ...person.tags])].slice(0, 20),
        companyId: await companyOf(person),
        fields: { ...(here.fields as TFieldValues), ...person.fields },
      });
      result.updated++;
    }
  }
  const stageId = await firstStage();
  const made = fresh.map(
    ({ name, phone, instagram, email, tags, ...more }) => ({
      id: ulid(),
      name,
      category: phone
        ? ("WHATSAPP" as const)
        : instagram
          ? ("INSTAGRAM" as const)
          : ("EMAIL" as const),
      stageId,
      noWhatsapp: phone,
      instagramUsername: instagram,
      email,
      tags,
      companyId: more.companyId,
      ownerId: Sight.ownerOfNew(undefined),
      fields: more.fields,
    })
  );
  const { count } = await prisma.crmContact.createMany({
    data: made,
    skipDuplicates: true,
  });
  // One that someone else added meanwhile is not there under this id.
  ContactRepository.tellNew(made.map(({ id }) => id));
  result.added = count;
  result.kept += fresh.length - count;
  return ok(result);
}

// --- From a linked phone --------------------------------------------------------

/** The phones linked now, and how many of their people are not here yet. */
export async function phoneBooks(): Promise<Result<TCrmPhoneBook[]>> {
  const channels = (await AiSettingsRepository.listChannels()).filter(
    (channel) =>
      isViaPhone(channel) && !whyNot(channel) && Sight.seesAccount(channel.id)
  );
  const books: TCrmPhoneBook[] = [];
  for (const { id, name, phone, externalChannelId } of channels) {
    try {
      const saved = await Web.phoneBook(externalChannelId);
      const here = await prisma.crmContact.count({
        where: { noWhatsapp: { in: saved.map((one) => one.phone) } },
      });
      const isNew = Math.max(0, saved.length - here);
      books.push({ channelId: id, name, phone, saved: saved.length, isNew });
    } catch (error) {
      log.warn("A phone's address book was not read", { error });
    }
  }
  return ok(books);
}

export async function importPhone(
  channelId: string
): Promise<Result<TCrmImportResult>> {
  const channel = await AiSettingsRepository.findChannel(channelId);
  if (!channel || !isViaPhone(channel) || !Sight.seesAccount(channelId)) {
    return fail("Number not found", 404);
  }
  const trouble = whyNot(channel);
  if (trouble) return fail(trouble, 422);
  let saved: { phone: string; name: string }[];
  try {
    saved = await Web.phoneBook(channel.externalChannelId);
  } catch (error) {
    log.warn("A phone's address book was not read", { error });
    return fail("The phone did not answer. Try again in a moment.", 422);
  }
  const total = { ...EMPTY };
  for (let i = 0; i < saved.length; i += 1000) {
    const part = await importRows({
      rows: saved.slice(i, i + 1000),
      known: "keep",
    });
    if (!part.ok) return part;
    for (const key of Object.keys(total) as (keyof TCrmImportResult)[]) {
      total[key] += part.data[key];
    }
  }
  return ok(total);
}

// --- Out as a file ----------------------------------------------------------------

/** The names an import reads back. */
const COLUMNS = [
  "Name",
  "WhatsApp",
  "Instagram",
  "Email",
  "Tags",
  "Stage",
  "Company",
  "Added",
];
/** After the shop's own fields: an import has no use for these. */
const MORE = ["TikTok", "Discord", "Threads"];
const PAGE = 1000;

/** Quoted where it has to be, and never a formula: a customer picks their name. */
function cell(value: string | null): string {
  const text = /^[=+\-@\t\r]/.test(value ?? "") ? `'${value}` : (value ?? "");
  return /[",\n\r;]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** A value of one of the shop's own fields, as an import reads it back. */
const said = (value: TFieldValues[string] | undefined) =>
  value === undefined
    ? ""
    : typeof value === "boolean"
      ? value
        ? "Yes"
        : "No"
      : // A number below zero is one, and no formula.
        typeof value === "number"
        ? String(value)
        : cell(value);

/** A CSV with everyone the filters match, a page at a time. */
export async function exportFile(
  query: TContactListQuery
): Promise<ReadableStream<Uint8Array>> {
  // Before the first line leaves: whoever breaks it off has most of it.
  const total = await ContactRepository.exportSize(query);
  await Activity.note("contacts_exported", { note: String(total) });
  const encoder = new TextEncoder();
  const fields = await Fields.of("contact");
  const header = [...COLUMNS, ...fields.map(({ name }) => cell(name)), ...MORE];
  const stages = new Map<string, string>();
  let page = 0;
  return new ReadableStream({
    async start(controller) {
      for (const { id, name } of await prisma.crmStage.findMany()) {
        stages.set(id, name);
      }
      // The mark makes Excel read it as UTF-8.
      controller.enqueue(encoder.encode(`\uFEFF${header.join(",")}\r\n`));
    },
    async pull(controller) {
      page++;
      const rows = await ContactRepository.exportPage(query, page, PAGE);
      const lines = rows.map((one) =>
        [
          cell(one.name),
          // With its spaces, so Excel does not take it for a number.
          one.noWhatsapp ? formatWhatsappNumber(one.noWhatsapp) : "",
          cell(one.instagramUsername),
          cell(one.email),
          cell(one.tags.join(", ")),
          cell(stages.get(one.stageId ?? "") ?? ""),
          cell(one.company?.name ?? null),
          one.createdAt.toISOString().slice(0, 10),
          ...fields.map(({ id }) => said((one.fields as TFieldValues)[id])),
          cell(one.tiktokUsername),
          cell(one.discordUsername),
          cell(one.threadsUsername),
        ].join(",")
      );
      if (lines.length > 0) {
        controller.enqueue(encoder.encode(`${lines.join("\r\n")}\r\n`));
      }
      if (rows.length < PAGE) controller.close();
    },
  });
}

import {
  formatWhatsappNumber,
  type openChangeContactSchema,
  type openContactsQuerySchema,
  openSaveContactSchema,
  type openSaveContactsSchema,
  type TOpenContact,
  type TOpenList,
  type TOpenSavedContacts,
} from "@palaloe/contracts";
import type { z } from "zod";
import type { CrmContact, Prisma } from "$generated/prisma/client/client";
import { fail, ok, type Result } from "$lib/result";
import * as Companies from "$modules/crm/companies.service";
import * as Contacts from "$modules/crm/contact.service";
import { log } from "$pkg/logger";
import { isUniqueViolation } from "$pkg/prisma";
import * as Shapes from "./shapes";
import * as Who from "./who";

/** Contacts, for the company's own systems: found, saved by what is known of them. */

const TAGS_MAX = 20;
const NOT_FOUND = () => fail("There is no such contact", 404);

/** One more than fits says that there is a page after this one. */
export function paged<T extends { id: string }>(
  rows: T[],
  limit: number
): TOpenList<T> {
  const entries = rows.slice(0, limit);
  return {
    entries,
    next: rows.length > limit ? (entries.at(-1)?.id ?? null) : null,
  };
}

export async function list({
  externalId,
  phone,
  email,
  instagram,
  discord,
  tag,
  stage,
  updatedSince,
  after,
  limit,
}: z.output<typeof openContactsQuerySchema>): Promise<
  Result<TOpenList<TOpenContact>>
> {
  const like = (value: string) =>
    ({ equals: value, mode: "insensitive" }) as const;
  const at = stage ? await Who.stage(stage) : null;
  if (at && !at.ok) return at;
  const where: Prisma.CrmContactWhereInput = {
    isGroup: false,
    ...(after ? { id: { gt: after } } : {}),
    externalId,
    noWhatsapp: phone,
    ...(email ? { email: like(email) } : {}),
    ...(instagram ? { instagramUsername: like(instagram) } : {}),
    ...(discord ? { discordUsername: like(discord) } : {}),
    ...(tag ? { tags: { has: tag } } : {}),
    ...(at ? { stageId: at.data } : {}),
    ...(updatedSince ? { updatedAt: { gte: new Date(updatedSince) } } : {}),
  };
  const rows = await Shapes.contacts({
    where,
    orderBy: { id: "asc" },
    take: limit + 1,
  });
  return ok(paged(rows, limit));
}

export async function get(id: string): Promise<Result<TOpenContact>> {
  const contact = await Shapes.contact(id);
  return contact ? ok(contact) : NOT_FOUND();
}

type TChange = z.output<typeof openChangeContactSchema>;

/** Names and handles, as they are kept here. */
async function changesOf(input: TChange, tags: string[]) {
  const { stage, company, owner, fields, phone, instagram, email, ...rest } =
    input;
  const stageId = stage
    ? await Who.stage(stage)
    : ok(stage as null | undefined);
  if (!stageId.ok) return stageId;
  const ownerId = owner
    ? await Who.member(owner, "owner")
    : ok(owner as null | undefined);
  if (!ownerId.ok) return ownerId;
  const values = fields ? await Who.fields("contact", fields) : ok(undefined);
  if (!values.ok) return values;
  const isRetagged = rest.tags || rest.addTags || rest.removeTags;
  const kept = [...(rest.tags ?? tags), ...(rest.addTags ?? [])].filter(
    (tag) => !rest.removeTags?.includes(tag)
  );
  return ok({
    externalId: rest.externalId,
    name: rest.name,
    noWhatsapp: phone,
    instagramUsername: instagram,
    email,
    stageId: stageId.data,
    ownerId: ownerId.data,
    fields: values.data,
    companyId: company
      ? (await Companies.meet(company)).id
      : (company as null | undefined),
    ...(isRetagged ? { tags: [...new Set(kept)].slice(0, TAGS_MAX) } : {}),
  });
}

export async function change(
  id: string,
  input: TChange
): Promise<Result<TOpenContact>> {
  const existing = await Who.byHandle({ id });
  return existing ? changeRow(existing, input) : NOT_FOUND();
}

async function changeRow(
  { id, tags }: CrmContact,
  input: TChange
): Promise<Result<TOpenContact>> {
  const changes = await changesOf(input, tags);
  if (!changes.ok) return changes;
  const saved = await Contacts.update(id, changes.data);
  return saved.ok ? get(id) : saved;
}

type TSaved = { contact: TOpenContact; isNew: boolean };

/** Whoever it is by what is given of them, or someone new. */
export async function save(input: TChange): Promise<Result<TSaved>> {
  const { externalId, phone, instagram, email } = input;
  // Their own ID first: a number or an address may have changed since.
  for (const who of [
    { externalId: externalId ?? undefined },
    { phone: phone ?? undefined },
    { instagram: instagram ?? undefined },
    { email: email ?? undefined },
  ]) {
    if (!Object.values(who)[0]) continue;
    const existing = await Who.byHandle(who);
    if (!existing) continue;
    if (
      externalId &&
      existing.externalId &&
      existing.externalId !== externalId
    ) {
      const message = `${existing.name} is ${existing.externalId}, not ${externalId}`;
      return fail(message, 409, [{ field: "externalId", message }]);
    }
    const contact = await changeRow(existing, input);
    return contact.ok ? ok({ contact: contact.data, isNew: false }) : contact;
  }

  if (!phone && !instagram && !email) {
    return fail(
      "Nobody has this externalId yet. Give a phone, email or instagram too",
      422
    );
  }
  const changes = await changesOf(input, []);
  if (!changes.ok) return changes;
  const { name, stageId, ...data } = changes.data;
  try {
    const made = await Contacts.create(
      {
        ...data,
        ...(stageId ? { stageId } : {}),
        name:
          name ??
          (phone
            ? formatWhatsappNumber(phone)
            : instagram
              ? `@${instagram}`
              : (email as string)),
        category: phone ? "WHATSAPP" : instagram ? "INSTAGRAM" : "EMAIL",
      },
      { keepsAll: true }
    );
    if (!made.ok) return made;
    const contact = await get(made.data.id);
    return contact.ok ? ok({ contact: contact.data, isNew: true }) : contact;
  } catch (error) {
    // They wrote to us, or were saved, at this very moment.
    if (isUniqueViolation(error)) {
      return fail("Someone else is saving them right now. Try again", 409);
    }
    throw error;
  }
}

/** Many at once, each on its own: one that does not fit holds up nobody else. */
export async function saveAll({
  contacts,
}: z.output<typeof openSaveContactsSchema>): Promise<
  Result<TOpenSavedContacts>
> {
  const results: TOpenSavedContacts["results"] = [];
  for (const one of contacts) {
    const read = openSaveContactSchema.safeParse(one);
    if (!read.success) {
      const [issue] = read.error.issues;
      const at = issue?.path.join(".");
      results.push({ error: `${at ? `${at}: ` : ""}${issue?.message}` });
      continue;
    }
    try {
      const saved = await save(read.data);
      results.push(
        saved.ok
          ? { id: saved.data.contact.id, isNew: saved.data.isNew }
          : { error: saved.message }
      );
    } catch (error) {
      log.error("One contact of many was not saved", { error });
      results.push({ error: "Something went wrong on our side. Try again." });
    }
  }
  return ok({ results });
}

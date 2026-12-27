import {
  type addFieldSchema,
  type changeFieldSchema,
  FIELDS_MAX,
  type fieldOrderSchema,
  fieldValueOf,
  type TField,
  type TFieldKind,
  type TFieldSubject,
  type TFieldValues,
  type TFieldValuesRequest,
} from "@palaloe/contracts";
import { ulid } from "ulid";
import type { z } from "zod";
import { fail, ok, type Result } from "$lib/result";
import { prisma } from "$pkg/prisma";

/** The shop's own fields, and the values that fit them. */

const NOT_FOUND = () => fail("This is gone already", 404);

const view = (row: {
  id: string;
  subject: string;
  name: string;
  kind: string;
  options: string[];
}): TField => ({
  id: row.id,
  subject: row.subject as TFieldSubject,
  name: row.name,
  kind: row.kind as TFieldKind,
  options: row.options,
});

export async function of(subject?: TFieldSubject): Promise<TField[]> {
  const rows = await prisma.crmField.findMany({
    where: { subject },
    orderBy: [{ subject: "asc" }, { position: "asc" }],
  });
  return rows.map(view);
}

export const list = async (): Promise<Result<TField[]>> => ok(await of());

export async function add(
  data: z.output<typeof addFieldSchema>
): Promise<Result<TField>> {
  const { _max, _count } = await prisma.crmField.aggregate({
    where: { subject: data.subject },
    _max: { position: true },
    _count: true,
  });
  if (_count >= FIELDS_MAX) {
    return fail(`${FIELDS_MAX} fields is the most there can be`, 422);
  }
  const row = await prisma.crmField.create({
    data: {
      id: ulid(),
      ...data,
      options: data.kind === "choice" ? data.options : [],
      position: (_max.position ?? -1) + 1,
    },
  });
  return ok(view(row));
}

export async function change(
  id: string,
  data: z.output<typeof changeFieldSchema>
): Promise<Result<null>> {
  const field = await prisma.crmField.findUnique({ where: { id } });
  if (!field) return NOT_FOUND();
  if (field.kind === "choice" && data.options?.length === 0) {
    return fail("Add something to choose from", 422);
  }
  await prisma.crmField.updateMany({
    where: { id },
    data: {
      name: data.name,
      ...(field.kind === "choice" ? { options: data.options } : {}),
    },
  });
  return ok(null);
}

/** One that was added or taken out meanwhile keeps its place at the end. */
export async function order({
  subject,
  ids,
}: z.output<typeof fieldOrderSchema>): Promise<Result<null>> {
  const now = await of(subject);
  const rank = (id: string) =>
    ids.includes(id) ? ids.indexOf(id) : ids.length;
  await prisma.$transaction(
    now
      .toSorted((a, b) => rank(a.id) - rank(b.id))
      .map(({ id }, position) =>
        prisma.crmField.update({ where: { id }, data: { position } })
      )
  );
  return ok(null);
}

/** With everything that was filled in there. */
export async function remove(id: string): Promise<Result<null>> {
  const field = await prisma.crmField.findUnique({ where: { id } });
  if (!field) return NOT_FOUND();
  await prisma.$transaction([
    prisma.crmField.deleteMany({ where: { id } }),
    field.subject === "contact"
      ? prisma.$executeRaw`
          UPDATE "CrmContact" SET "fields" = "fields" - ${id}
          WHERE jsonb_exists("fields", ${id})`
      : field.subject === "company"
        ? prisma.$executeRaw`
            UPDATE "CrmCompany" SET "fields" = "fields" - ${id}
            WHERE jsonb_exists("fields", ${id})`
        : prisma.$executeRaw`
            UPDATE "CrmDeal" SET "fields" = "fields" - ${id}
            WHERE jsonb_exists("fields", ${id})`,
  ]);
  return ok(null);
}

const ASKS: Record<TFieldKind, string> = {
  text: "Enter a text",
  number: "Enter a number",
  date: "Enter a date",
  choice: "Pick one of the choices",
  check: "Yes or no",
};

/** What is there with the changes in it, or why one of them does not fit. */
export async function filled(
  subject: TFieldSubject,
  stored: unknown,
  changes: TFieldValuesRequest | undefined
): Promise<Result<TFieldValues>> {
  const values = { ...(stored as TFieldValues) };
  if (!changes || Object.keys(changes).length === 0) return ok(values);
  const fields = await of(subject);
  for (const [id, raw] of Object.entries(changes)) {
    const field = fields.find((one) => one.id === id);
    // Taken out meanwhile: there is nowhere to put it.
    if (!field) continue;
    const value = fieldValueOf(field, raw);
    if (value === undefined) {
      const message = ASKS[field.kind];
      return fail(`${field.name}: ${message}`, 422, [
        { field: `fields.${id}`, message: `${field.name}: ${message}` },
      ]);
    }
    if (value === null) delete values[id];
    else values[id] = value;
  }
  return ok(values);
}

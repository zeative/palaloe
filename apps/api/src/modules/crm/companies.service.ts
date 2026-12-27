import type {
  addCompanySchema,
  changeCompanySchema,
  TCompany,
  TCompanyRef,
  TFieldValues,
  TPage,
} from "@palaloe/contracts";
import { ulid } from "ulid";
import type { z } from "zod";
import type { Prisma } from "$generated/prisma/client/client";
import { fail, ok, type Result } from "$lib/result";
import * as Activity from "$modules/activity/service";
import { prisma } from "$pkg/prisma";
import type { TCompanyListQuery } from "./crm.validation";
import * as Events from "./events.service";
import * as Fields from "./fields.service";

/** Who contacts work for or buy for. */

const NOT_FOUND = () => fail("Company not found", 404);
const include = {
  _count: { select: { contacts: { where: { isGroup: false } } } },
} satisfies Prisma.CrmCompanyInclude;

const view = (
  row: Prisma.CrmCompanyGetPayload<{ include: typeof include }>
): TCompany => ({
  id: row.id,
  name: row.name,
  website: row.website,
  phone: row.phone,
  address: row.address,
  fields: row.fields as TFieldValues,
  contacts: row._count.contacts,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
});

export async function list({
  search,
  page,
  rows,
}: TCompanyListQuery): Promise<Result<TPage<TCompany>>> {
  const where: Prisma.CrmCompanyWhereInput = search
    ? {
        OR: [
          { name: { contains: search, mode: "insensitive" } },
          { website: { contains: search, mode: "insensitive" } },
        ],
      }
    : {};
  const [found, totalData] = await Promise.all([
    prisma.crmCompany.findMany({
      where,
      include,
      orderBy: [{ name: "asc" }, { id: "asc" }],
      skip: (page - 1) * rows,
      take: rows,
    }),
    prisma.crmCompany.count({ where }),
  ]);
  return ok({
    entries: found.map(view),
    totalData,
    totalPage: Math.max(1, Math.ceil(totalData / rows)),
  });
}

export async function getById(id: string): Promise<Result<TCompany>> {
  const row = await prisma.crmCompany.findUnique({ where: { id }, include });
  return row ? ok(view(row)) : NOT_FOUND();
}

const named = (name: string) =>
  prisma.crmCompany.findFirst({
    where: { name: { equals: name, mode: "insensitive" } },
    orderBy: { createdAt: "asc" },
    select: { id: true, name: true },
  });

/** By its name, made when there is none yet. */
export async function meet(name: string): Promise<TCompanyRef> {
  const clean = name.trim().slice(0, 120);
  return (
    (await named(clean)) ??
    (await prisma.crmCompany.create({
      data: { id: ulid(), name: clean },
      select: { id: true, name: true },
    }))
  );
}

export async function add({
  fields,
  ...data
}: z.output<typeof addCompanySchema>): Promise<Result<TCompany>> {
  if (await named(data.name)) {
    return fail(`${data.name} is here already`, 409, [
      { field: "name", message: "There is one with this name" },
    ]);
  }
  const values = await Fields.filled("company", {}, fields);
  if (!values.ok) return values;
  const row = await prisma.crmCompany.create({
    data: { id: ulid(), ...data, fields: values.data },
    include,
  });
  return ok(view(row));
}

export async function change(
  id: string,
  { fields, ...data }: z.output<typeof changeCompanySchema>
): Promise<Result<TCompany>> {
  const before = await prisma.crmCompany.findUnique({ where: { id } });
  if (!before) return NOT_FOUND();
  const other = data.name ? await named(data.name) : null;
  if (other && other.id !== id && data.name !== before.name) {
    return fail(`${other.name} is here already`, 409, [
      { field: "name", message: "There is one with this name" },
    ]);
  }
  const values = await Fields.filled("company", before.fields, fields);
  if (!values.ok) return values;
  const row = await prisma.crmCompany.update({
    where: { id },
    data: { ...data, fields: values.data },
    include,
  });
  Events.changed({ companyId: id });
  return ok(view(row));
}

/** Its people and its deals stay, without it. */
export async function remove(id: string): Promise<Result<null>> {
  const row = await prisma.crmCompany.findUnique({ where: { id } });
  if (!row) return NOT_FOUND();
  await prisma.crmCompany.deleteMany({ where: { id } });
  await Activity.note("company_deleted", { about: row.name });
  Events.changed({ companyId: id });
  return ok(null);
}

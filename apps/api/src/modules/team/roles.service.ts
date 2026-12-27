import {
  accessOf,
  type addRoleSchema,
  DEFAULT_ROLES,
  OWNER,
  type TTeamRoleInUse,
  type updateRoleSchema,
} from "@palaloe/contracts";
import { ulid } from "ulid";
import type { z } from "zod";
import { fail, ok, type Result } from "$lib/result";
import { isUniqueViolation, prisma } from "$pkg/prisma";

/** The roles there are. The owner makes and changes them (routes.ts). */

const NOT_FOUND = () => fail("That role is not there any more", 404);
const TAKEN = () =>
  fail("There is a role with this name", 409, [
    { field: "name", message: "There is a role with this name" },
  ]);

const view = ({
  id,
  name,
  access,
  _count,
}: {
  id: string;
  name: string;
  access: unknown;
  _count: { users: number };
}): TTeamRoleInUse => ({
  id,
  name,
  access: accessOf(id, access),
  people: _count.users,
});
const include = { _count: { select: { users: true } } } as const;

export async function list(): Promise<Result<TTeamRoleInUse[]>> {
  const roles = await prisma.teamRole.findMany({
    include,
    orderBy: { createdAt: "asc" },
  });
  return ok(roles.map(view));
}

export const find = (id: string) =>
  prisma.teamRole.findUnique({ where: { id } });

export async function add({
  name,
  access,
}: z.output<typeof addRoleSchema>): Promise<Result<TTeamRoleInUse>> {
  const id = ulid();
  try {
    return ok(
      view(
        await prisma.teamRole.create({
          data: { id, name, access: accessOf(id, access) },
          include,
        })
      )
    );
  } catch (error) {
    if (isUniqueViolation(error)) return TAKEN();
    throw error;
  }
}

export async function update(
  id: string,
  { name, access }: z.output<typeof updateRoleSchema>
): Promise<Result<TTeamRoleInUse>> {
  // There is always someone who may do everything.
  if (id === OWNER) return fail("The owner's role stays as it is", 422);
  const role = await find(id);
  if (!role) return NOT_FOUND();
  const levels = { ...accessOf(id, role.access), ...access };
  try {
    return ok(
      view(
        await prisma.teamRole.update({
          where: { id },
          data: { name, access: accessOf(id, levels) },
          include,
        })
      )
    );
  } catch (error) {
    if (isUniqueViolation(error)) return TAKEN();
    throw error;
  }
}

export async function remove(id: string): Promise<Result<null>> {
  if (id === OWNER) return fail("The owner's role stays as it is", 422);
  const people = await prisma.user.count({ where: { role: id } });
  if (people > 0) {
    return fail("Give the people who have it another role first", 409);
  }
  const { count } = await prisma.teamRole.deleteMany({ where: { id } });
  return count > 0 ? ok(null) : NOT_FOUND();
}

/** For a database that was emptied: the ones an install starts with. */
export async function ensureDefaults(): Promise<void> {
  if ((await prisma.teamRole.count()) > 0) return;
  const now = Date.now();
  await prisma.teamRole.createMany({
    data: DEFAULT_ROLES.map(({ id, name, access }, i) => ({
      id,
      name,
      access: id === OWNER ? {} : access,
      createdAt: new Date(now + i),
    })),
    skipDuplicates: true,
  });
}

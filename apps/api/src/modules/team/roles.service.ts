import {
  accessOf,
  type addRoleSchema,
  DEFAULT_ROLES,
  EVERYWHERE,
  FEATURES,
  OWNER,
  type TRolePlaces,
  type TTeamRoleInUse,
  type updateRoleSchema,
} from "@palaloe/contracts";
import { ulid } from "ulid";
import type { z } from "zod";
import { fail, ok, type Result } from "$lib/result";
import * as Activity from "$modules/activity/service";
import { channelsOf, closedOf } from "$modules/auth/sessions";
import * as Sight from "$modules/crm/sight";
import { isUniqueViolation, prisma } from "$pkg/prisma";

/** The roles there are. The owner makes and changes them (routes.ts). */

const NOT_FOUND = () => fail("That role is not there any more", 404);
const TAKEN = () =>
  fail("There is a role with this name", 409, [
    { field: "name", message: "There is a role with this name" },
  ]);

type TStored = {
  id: string;
  allChannels: boolean;
  channelIds: string[];
  closed: string[];
};
/** Where someone with it works; the owner works everywhere. */
export const placesOf = (role: TStored): TRolePlaces =>
  role.id === OWNER
    ? EVERYWHERE
    : {
        channels: role.allChannels ? null : role.channelIds,
        closed: role.closed,
      };
const view = (
  role: TStored & {
    name: string;
    access: unknown;
    _count: { users: number };
  }
): TTeamRoleInUse => ({
  id: role.id,
  name: role.name,
  access: accessOf(role.id, role.access),
  ...placesOf(role),
  people: role._count.users,
});

/** As they are kept. An account that is gone, or that they do not work in, says nothing. */
async function kept({
  channels,
  closed,
}: TRolePlaces): Promise<Result<Omit<TStored, "id">>> {
  const there = (
    await prisma.crmChannel.findMany({ select: { id: true } })
  ).map(({ id }) => id);
  const channelIds = channels
    ? [...new Set(channels)].filter((id) => there.includes(id))
    : [];
  if (channels && channelIds.length === 0) {
    return fail("Choose at least one channel", 422, [
      { field: "channels", message: "Choose at least one channel" },
    ]);
  }
  return ok({
    allChannels: channels === null,
    channelIds,
    closed: [...new Set(closed)],
  });
}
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
  channels = null,
  closed = [],
}: z.output<typeof addRoleSchema>): Promise<Result<TTeamRoleInUse>> {
  const id = ulid();
  const places = await kept({ channels, closed });
  if (!places.ok) return places;
  try {
    const row = await prisma.teamRole.create({
      data: { id, name, access: accessOf(id, access), ...places.data },
      include,
    });
    await Activity.note("role_added", { about: name });
    return ok(view(row));
  } catch (error) {
    if (isUniqueViolation(error)) return TAKEN();
    throw error;
  }
}

export async function update(
  id: string,
  { name, access, ...moved }: z.output<typeof updateRoleSchema>
): Promise<Result<TTeamRoleInUse>> {
  // There is always someone who may do everything.
  if (id === OWNER) return fail("The owner's role stays as it is", 422);
  const role = await find(id);
  if (!role) return NOT_FOUND();
  const before = accessOf(id, role.access);
  const after = accessOf(id, { ...before, ...access });
  const was = placesOf(role);
  const places = await kept({ ...was, ...moved });
  if (!places.ok) return places;
  try {
    const row = await prisma.teamRole.update({
      where: { id },
      data: { name, access: after, ...places.data },
      include,
    });
    const now = placesOf(row);
    const isMoved = !isSamePlace(was, now);
    if (isMoved) await giveBackOf(id);
    const changes = FEATURES.filter((one) => before[one] !== after[one]).map(
      (one) => `${one}: ${after[one]}`
    );
    if (isMoved) changes.push(await placeNames(now));
    await Activity.note("role_changed", {
      about: row.name,
      note: changes.join(", ") || null,
    });
    return ok(view(row));
  } catch (error) {
    if (isUniqueViolation(error)) return TAKEN();
    throw error;
  }
}

const isSamePlace = (a: TRolePlaces, b: TRolePlaces) => {
  const all = ({ channels, closed }: TRolePlaces) =>
    JSON.stringify([channels?.toSorted() ?? null, closed.toSorted()]);
  return all(a) === all(b);
};

/** What the list of who did what says of it. */
async function placeNames({ channels, closed }: TRolePlaces) {
  const names = channels
    ? (
        await prisma.crmChannel.findMany({
          where: { id: { in: channels } },
          select: { name: true },
        })
      )
        .map(({ name }) => name)
        .join(" + ")
    : "Every channel";
  return closed.length > 0
    ? `Works in: ${names}, ${closed.length} closed`
    : `Works in: ${names}`;
}

/** What people with it held, and cannot open any more. */
async function giveBackOf(role: string) {
  const people = await prisma.user.findMany({
    where: { role },
    include: { teamRole: true },
  });
  for (const one of people) {
    await Sight.giveBack(one.id, {
      channels: channelsOf(one),
      closed: closedOf(one),
    });
  }
}

export async function remove(id: string): Promise<Result<null>> {
  if (id === OWNER) return fail("The owner's role stays as it is", 422);
  const people = await prisma.user.count({ where: { role: id } });
  if (people > 0) {
    return fail("Give the people who have it another role first", 409);
  }
  const role = await find(id);
  if (!role) return NOT_FOUND();
  await prisma.teamRole.deleteMany({ where: { id } });
  await Activity.note("role_removed", { about: role.name });
  return ok(null);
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

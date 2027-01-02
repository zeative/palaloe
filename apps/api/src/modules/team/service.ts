import {
  accessOf,
  type addMemberSchema,
  can,
  isWithin,
  OWNER,
  type TUser,
  type updateMemberSchema,
} from "@palaloe/contracts";
import { ulid } from "ulid";
import type { z } from "zod";
import { fail, ok, type Result } from "$lib/result";
import * as Activity from "$modules/activity/service";
import {
  dropResetLinks,
  EMAIL_TAKEN,
  hashPassword,
  isEmailTaken,
} from "$modules/auth/service";
import * as Sessions from "$modules/auth/sessions";
import * as TwoStep from "$modules/auth/two-step";
import { names } from "$modules/crm/automation.repository";
import { giveBack } from "$modules/crm/sight";
import { env } from "$pkg/config";
import { log } from "$pkg/logger";
import { prisma } from "$pkg/prisma";
import * as Roles from "./roles.service";

/**
 * The people who share the inbox. Whoever may change the team does so within
 * their own role: nobody makes someone, or gets hold of the account of someone,
 * who may do more than they can.
 */

const NOT_FOUND = () => fail("That person is not on the team", 404);
const TOO_MUCH = () => fail("This role may do more than yours", 403);
const TOO_FAR = () => fail("They work in channels that you do not", 403);

/** Where someone works, as their role has it. */
type TReach = { channels: string[] | null; closed: string[] };
const reachOf = (who: Parameters<typeof Sessions.channelsOf>[0]): TReach => ({
  channels: Sessions.channelsOf(who),
  closed: Sessions.closedOf(who),
});
/** Nobody gives away more than they have, nor changes someone who has more. */
const isWithinReach = (caller: TReach, theirs: TReach): boolean =>
  (caller.channels === null ||
    (theirs.channels?.every((id) => caller.channels?.includes(id)) ?? false)) &&
  caller.closed.every((place) => theirs.closed.includes(place));

/** Whether `caller` may hand out this role, or change someone who has it. */
async function mayHandle(
  caller: Sessions.Caller,
  roleId: string
): Promise<Result<null>> {
  const role = await Roles.find(roleId);
  if (!role) {
    return fail("That role is not there any more", 422, [
      { field: "role", message: "Choose a role" },
    ]);
  }
  if (caller.role === OWNER) return ok(null);
  const theirs = accessOf(role.id, role.access);
  if (role.id === OWNER || !isWithin(theirs, caller.access)) return TOO_MUCH();
  return isWithinReach(caller, reachOf({ role: role.id, teamRole: role }))
    ? ok(null)
    : TOO_FAR();
}

export async function list(caller: Sessions.Caller): Promise<Result<TUser[]>> {
  const users = await prisma.user.findMany({
    orderBy: { createdAt: "asc" },
    include: { ...Sessions.WITH_ROLE, twoStep: { select: { onAt: true } } },
  });
  // Whose account is easier to get into is not for everyone to know.
  const tells = can(caller.access, "team", "edit");
  return ok(
    users.map((user) => ({
      ...Sessions.userView(user),
      ...(tells ? { hasTwoStep: user.twoStep?.onAt != null } : {}),
    }))
  );
}

export async function add(
  caller: Sessions.Caller,
  data: z.output<typeof addMemberSchema>
): Promise<Result<TUser>> {
  const allowed = await mayHandle(caller, data.role);
  if (!allowed.ok) return allowed;
  return Activity.noted(
    await create(data),
    "member_added",
    ({ fullName, roleName }) => ({ about: fullName, note: roleName })
  );
}

/** Without asking who does it: for the first owner. */
export async function create(
  data: z.output<typeof addMemberSchema>
): Promise<Result<TUser>> {
  if (await isEmailTaken(data.email)) return EMAIL_TAKEN();
  const user = await prisma.user.create({
    data: {
      id: ulid(),
      ...data,
      password: await hashPassword(data.password),
    },
    include: Sessions.WITH_ROLE,
  });
  return ok(Sessions.userView(user));
}

export async function update(
  caller: Sessions.Caller,
  id: string,
  { password, ...data }: z.output<typeof updateMemberSchema>
): Promise<Result<TUser>> {
  const member = await prisma.user.findUnique({
    where: { id },
    include: Sessions.WITH_ROLE,
  });
  if (!member) return NOT_FOUND();
  // There is always an owner: nobody can step down themselves.
  if (id === caller.id && data.role && data.role !== member.role) {
    return fail("You cannot change your own role", 422);
  }
  if (id === caller.id && password) {
    return fail("Change your own password from your profile", 422);
  }
  if (id !== caller.id) {
    for (const role of new Set([member.role, data.role ?? member.role])) {
      const allowed = await mayHandle(caller, role);
      if (!allowed.ok) return allowed;
    }
  }
  if (data.email && (await isEmailTaken(data.email, id))) return EMAIL_TAKEN();

  const user = await prisma.user.update({
    where: { id },
    data: {
      ...data,
      ...(password ? { password: await hashPassword(password) } : {}),
    },
    include: Sessions.WITH_ROLE,
  });
  // What they cannot open any more goes back to everyone who can.
  if (user.role !== member.role) await giveBack(id, reachOf(user));
  if (password || data.email) await dropResetLinks(id);
  if (password) await Sessions.endAll(id);
  const changes = [
    user.role !== member.role &&
      `${member.teamRole.name} to ${user.teamRole.name}`,
    password && "New password",
    user.email !== member.email && `${member.email} to ${user.email}`,
    user.fullName !== member.fullName && `Was ${member.fullName}`,
  ].filter(Boolean);
  if (changes.length > 0) {
    await Activity.note("member_changed", {
      about: user.fullName,
      note: changes.join(", "),
    });
  }
  return ok(Sessions.userView(user));
}

/** Their phone is gone, and the recovery codes with it. */
export async function turnOffTwoStep(
  caller: Sessions.Caller,
  id: string
): Promise<Result<null>> {
  const member = await prisma.user.findUnique({
    where: { id },
    include: Sessions.WITH_ROLE,
  });
  if (!member) return NOT_FOUND();
  const allowed = await mayHandle(caller, member.role);
  return allowed.ok ? TwoStep.turnOff(id, member.fullName) : allowed;
}

export async function remove(
  caller: Sessions.Caller,
  id: string
): Promise<Result<null>> {
  if (id === caller.id) return fail("You cannot remove yourself", 422);
  const member = await prisma.user.findUnique({
    where: { id },
    include: Sessions.WITH_ROLE,
  });
  if (!member) return NOT_FOUND();
  const allowed = await mayHandle(caller, member.role);
  if (!allowed.ok) return allowed;
  if (await names({ user: id })) {
    return fail(
      "An automation gives chats to them. Change that one first.",
      409
    );
  }
  // Their open chats go back to the queue instead of staying with nobody, and so
  // does what they had to do and whom they looked after.
  await prisma.$transaction([
    prisma.crmTask.updateMany({
      where: { assignedTo: id, doneAt: null },
      data: { assignedTo: null },
    }),
    prisma.crmDeal.updateMany({
      where: { ownerId: id, status: "open" },
      data: { ownerId: null },
    }),
    prisma.crmContact.updateMany({
      where: { ownerId: id },
      data: { ownerId: null },
    }),
    prisma.crmConversation.updateMany({
      where: { assignedTo: id },
      data: { assignedTo: null },
    }),
    // They know what these are, so they would still come in with them.
    prisma.apiKey.deleteMany({ where: { createdBy: id } }),
    prisma.user.delete({ where: { id } }),
  ]);
  await Activity.note("member_removed", { about: member.fullName });
  return ok(null);
}

/** Creates the owner named in the environment when there is nobody yet. */
export async function ensureOwner(): Promise<void> {
  if (!env.OWNER_EMAIL || !env.OWNER_PASSWORD) return;
  if ((await prisma.user.count()) > 0) return;
  await Roles.ensureDefaults();
  await prisma.user.create({
    data: {
      id: ulid(),
      fullName: "Owner",
      email: env.OWNER_EMAIL.toLowerCase(),
      password: await hashPassword(env.OWNER_PASSWORD),
      role: OWNER,
    },
  });
  log.info("Created the first owner from OWNER_EMAIL");
}

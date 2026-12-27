import type {
  addMemberSchema,
  TUser,
  updateMemberSchema,
} from "@palaloe/contracts";
import { ulid } from "ulid";
import type { z } from "zod";
import { fail, ok, type Result } from "$lib/result";
import {
  dropResetLinks,
  EMAIL_TAKEN,
  hashPassword,
  isEmailTaken,
} from "$modules/auth/service";
import * as Sessions from "$modules/auth/sessions";
import { names } from "$modules/crm/automation.repository";
import { env } from "$pkg/config";
import { log } from "$pkg/logger";
import { prisma } from "$pkg/prisma";

/** The people who share the inbox. Writes are for owners (see routes.ts). */

const NOT_FOUND = () => fail("That person is not on the team", 404);

export async function list(): Promise<Result<TUser[]>> {
  const users = await prisma.user.findMany({ orderBy: { createdAt: "asc" } });
  return ok(users.map(Sessions.userView));
}

export async function add(
  data: z.output<typeof addMemberSchema>
): Promise<Result<TUser>> {
  if (await isEmailTaken(data.email)) return EMAIL_TAKEN();
  const user = await prisma.user.create({
    data: {
      id: ulid(),
      ...data,
      password: await hashPassword(data.password),
    },
  });
  return ok(Sessions.userView(user));
}

export async function update(
  caller: Sessions.Caller,
  id: string,
  { password, ...data }: z.output<typeof updateMemberSchema>
): Promise<Result<TUser>> {
  const member = await prisma.user.findUnique({ where: { id } });
  if (!member) return NOT_FOUND();
  // There is always an owner: nobody can step down themselves.
  if (id === caller.id && data.role && data.role !== member.role) {
    return fail("You cannot change your own role", 422);
  }
  if (id === caller.id && password) {
    return fail("Change your own password from your profile", 422);
  }
  if (data.email && (await isEmailTaken(data.email, id))) return EMAIL_TAKEN();

  const user = await prisma.user.update({
    where: { id },
    data: {
      ...data,
      ...(password ? { password: await hashPassword(password) } : {}),
    },
  });
  if (password || data.email) await dropResetLinks(id);
  if (password) await Sessions.endAll(id);
  return ok(Sessions.userView(user));
}

export async function remove(
  caller: Sessions.Caller,
  id: string
): Promise<Result<null>> {
  if (id === caller.id) return fail("You cannot remove yourself", 422);
  const member = await prisma.user.findUnique({ where: { id } });
  if (!member) return NOT_FOUND();
  if (await names({ user: id })) {
    return fail(
      "An automation gives chats to them. Change that one first.",
      409
    );
  }
  // Their open chats go back to the queue instead of staying with nobody.
  await prisma.$transaction([
    prisma.crmConversation.updateMany({
      where: { assignedTo: id },
      data: { assignedTo: null },
    }),
    prisma.user.delete({ where: { id } }),
  ]);
  return ok(null);
}

/** Creates the owner named in the environment when there is nobody yet. */
export async function ensureOwner(): Promise<void> {
  if (!env.OWNER_EMAIL || !env.OWNER_PASSWORD) return;
  if ((await prisma.user.count()) > 0) return;
  await prisma.user.create({
    data: {
      id: ulid(),
      fullName: "Owner",
      email: env.OWNER_EMAIL.toLowerCase(),
      password: await hashPassword(env.OWNER_PASSWORD),
      role: "OWNER",
    },
  });
  log.info("Created the first owner from OWNER_EMAIL");
}

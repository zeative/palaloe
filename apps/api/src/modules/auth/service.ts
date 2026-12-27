import type {
  changePasswordSchema,
  resetPasswordSchema,
  signInSchema,
  TSession,
  TUser,
  updateProfileSchema,
} from "@palaloe/contracts";
import { ulid } from "ulid";
import type { z } from "zod";
import { fail, ok, type Result } from "$lib/result";
import { webAddress } from "$pkg/address";
import { log } from "$pkg/logger";
import { isPasswordResetConfigured, sendMail } from "$pkg/mailer";
import { prisma } from "$pkg/prisma";
import * as Sessions from "./sessions";

const RESET_LINK_MS = 30 * 60_000;

export const hashPassword = (password: string) =>
  Bun.password.hash(password, "argon2id");

/**
 * Checked when the email is unknown, so that answer takes as long as a wrong
 * password does and the timing does not say which emails have an account.
 */
const decoyHash = hashPassword(Sessions.newToken());

export async function signIn(
  { email, password }: z.output<typeof signInSchema>,
  userAgent?: string
): Promise<Result<TSession>> {
  const user = await prisma.user.findUnique({
    where: { email },
    include: Sessions.WITH_ROLE,
  });
  const matches = await Bun.password.verify(
    password,
    user?.password ?? (await decoyHash)
  );
  if (!user || !matches) return fail("Email or password is incorrect", 401);

  const { token, expiresAt } = await Sessions.start(user.id, userAgent);
  return ok({
    user: Sessions.userView(user),
    token,
    expiresAt: expiresAt.toISOString(),
  });
}

/** Whether someone other than `exceptId` already uses this email. */
export async function isEmailTaken(email: string, exceptId?: string) {
  const owner = await prisma.user.findUnique({
    where: { email },
    select: { id: true },
  });
  return owner !== null && owner.id !== exceptId;
}

export const EMAIL_TAKEN = () =>
  fail("Someone on the team already uses this email", 409, [
    { field: "email", message: "Someone on the team already uses this email" },
  ]);

/** Links already mailed: they were for the password, or the address, before. */
export const dropResetLinks = (userId: string) =>
  prisma.passwordReset.deleteMany({ where: { userId } });

export async function updateProfile(
  caller: Sessions.Caller,
  data: z.output<typeof updateProfileSchema>
): Promise<Result<TUser>> {
  if (data.email && (await isEmailTaken(data.email, caller.id))) {
    return EMAIL_TAKEN();
  }
  const user = await prisma.user.update({
    where: { id: caller.id },
    data,
    include: Sessions.WITH_ROLE,
  });
  if (data.email) await dropResetLinks(caller.id);
  return ok(Sessions.userView(user));
}

export async function changePassword(
  caller: Sessions.Caller,
  { oldPassword, newPassword }: z.output<typeof changePasswordSchema>
): Promise<Result<null>> {
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: caller.id },
  });
  if (!(await Bun.password.verify(oldPassword, user.password))) {
    return fail("Current password is incorrect", 422, [
      { field: "oldPassword", message: "Current password is incorrect" },
    ]);
  }
  await prisma.user.update({
    where: { id: user.id },
    data: { password: await hashPassword(newPassword) },
  });
  await dropResetLinks(user.id);
  await Sessions.endAll(user.id, caller.sessionId);
  return ok(null);
}

/**
 * Emails a reset link when the address has an account. The caller hears the
 * same answer either way, and the work happens after it.
 */
export async function requestReset(email: string): Promise<void> {
  if (!isPasswordResetConfigured()) {
    log.warn("A password reset was asked for, but email is not connected");
    return;
  }
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) return;

  const token = Sessions.newToken();
  // One live link per person: asking again replaces the last one.
  await prisma.$transaction([
    prisma.passwordReset.deleteMany({ where: { userId: user.id } }),
    prisma.passwordReset.create({
      data: {
        id: ulid(),
        tokenHash: Sessions.hashToken(token),
        userId: user.id,
        expiresAt: new Date(Date.now() + RESET_LINK_MS),
      },
    }),
  ]);

  const link = new URL("/reset-password", webAddress() ?? undefined);
  link.searchParams.set("token", token);
  await sendMail({
    to: user.email,
    subject: "Reset your Palaloe password",
    text: `Choose a new password here:\n${link.href}\n\nThe link works once, for 30 minutes. If you did not ask for it, ignore this email.`,
    html: `<p>Choose a new password for your Palaloe account.</p><p><a href="${link.href}">Choose a new password</a></p><p>The link works once, for 30 minutes. If you did not ask for it, ignore this email.</p>`,
  });
}

export async function resetPassword({
  token,
  newPassword,
}: z.output<typeof resetPasswordSchema>): Promise<Result<null>> {
  const password = await hashPassword(newPassword);
  const done = await prisma.$transaction(async (tx) => {
    const reset = await tx.passwordReset.findUnique({
      where: { tokenHash: Sessions.hashToken(token) },
    });
    if (!reset) return false;
    // Whoever deletes the row owns the link, so it cannot be used twice.
    const { count } = await tx.passwordReset.deleteMany({
      where: { id: reset.id },
    });
    if (count === 0 || reset.expiresAt.getTime() <= Date.now()) return false;
    await tx.user.update({ where: { id: reset.userId }, data: { password } });
    await tx.session.deleteMany({ where: { userId: reset.userId } });
    return true;
  });
  return done
    ? ok(null)
    : fail(
        "This link has expired or was already used. Ask for a new one.",
        422
      );
}

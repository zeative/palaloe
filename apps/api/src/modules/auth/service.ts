import type {
  changePasswordSchema,
  proofSchema,
  resetPasswordSchema,
  signInCodeSchema,
  signInSchema,
  TPasskeyAnswer,
  TSecondStep,
  TSession,
  TSignInWays,
  TUser,
  updateProfileSchema,
} from "@palaloe/contracts";
import { ulid } from "ulid";
import type { z } from "zod";
import { deviceOf } from "$lib/device";
import { escaped } from "$lib/html";
import { fail, ok, type Result } from "$lib/result";
import { createBucket } from "$lib/throttle";
import { createTickets } from "$lib/tickets";
import * as Activity from "$modules/activity/service";
import { webAddress } from "$pkg/address";
import { installName } from "$pkg/install";
import { log } from "$pkg/logger";
import { isPasswordResetConfigured, sendMail } from "$pkg/mailer";
import { prisma } from "$pkg/prisma";
import * as Passkeys from "./passkeys";
import * as Sessions from "./sessions";
import * as TwoStep from "./two-step";

const RESET_LINK_MS = 30 * 60_000;

export const hashPassword = (password: string) =>
  Bun.password.hash(password, "argon2id");

/**
 * Checked when the email is unknown, so that answer takes as long as a wrong
 * password does and the timing does not say which emails have an account.
 */
const decoyHash = hashPassword(Sessions.newToken());

/** Written down now and then: someone who keeps guessing does not fill the list. */
const refusals = createBucket(5, 60 * 60_000);
async function noteRefusal(
  user: { id: string; fullName: string },
  what: string
) {
  if (refusals(user.id) > 0) return;
  await Activity.note("sign_in_refused", {
    who: { id: user.id, name: user.fullName },
    note: what,
  });
}

/** Lets someone in who has shown who they are. */
async function letIn(userId: string, how: string): Promise<Result<TSession>> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: Sessions.WITH_ROLE,
  });
  if (!user) return fail("Sign in again", 401);
  const { token, expiresAt } = await Sessions.start(user.id);
  await Activity.note("signed_in", {
    who: { id: user.id, name: user.fullName },
    note: how,
  });
  return ok({
    user: Sessions.userView(user),
    token,
    expiresAt: expiresAt.toISOString(),
  });
}

/** The password was right, and there is a second step. */
const halfway = createTickets<{ userId: string; triesLeft: number }>(
  10 * 60_000
);
const TRIES = 5;

export async function signIn({
  email,
  password,
}: z.output<typeof signInSchema>): Promise<Result<TSession | TSecondStep>> {
  const user = await prisma.user.findUnique({ where: { email } });
  const matches = await Bun.password.verify(
    password,
    user?.password ?? (await decoyHash)
  );
  if (!user || !matches) {
    if (user) await noteRefusal(user, "Wrong password");
    return fail("Email or password is incorrect", 401);
  }
  if (await TwoStep.isOn(user.id)) {
    return ok({ ticket: halfway.mint({ userId: user.id, triesLeft: TRIES }) });
  }
  return letIn(user.id, "Password");
}

/** Codes someone may try, whatever address they come from: there are a million. */
const guesses = createBucket(10, 60 * 60_000);

export async function signInWithCode({
  ticket,
  code,
}: z.output<typeof signInCodeSchema>): Promise<Result<TSession>> {
  const step = halfway.look(ticket);
  if (!step || step.triesLeft <= 0) {
    return fail("That took too long. Enter your password again.", 401);
  }
  if (guesses(step.userId) > 0) {
    return fail("Too many codes. Try again in a while.", 429);
  }
  step.triesLeft--;
  const how = await TwoStep.pass(step.userId, code);
  if (!how) {
    const user = await prisma.user.findUnique({ where: { id: step.userId } });
    if (user) await noteRefusal(user, "Right password, wrong code");
    const message = "That code is not right";
    return fail(message, 422, [{ field: "code", message }]);
  }
  halfway.redeem(ticket);
  return letIn(
    step.userId,
    how === "code" ? "Password and code" : "Recovery code"
  );
}

export async function signInWithPasskey(
  answer: TPasskeyAnswer
): Promise<Result<TSession>> {
  const passkey = await Passkeys.check(answer);
  return passkey.ok ? letIn(passkey.data.userId, "Passkey") : passkey;
}

/** It is still them: what matters may be changed for a while. */
export async function prove(
  caller: Sessions.Caller,
  proof: z.output<typeof proofSchema>
): Promise<Result<null>> {
  if ("password" in proof) {
    const { password } = await prisma.user.findUniqueOrThrow({
      where: { id: caller.id },
    });
    if (!(await Bun.password.verify(proof.password, password))) {
      await noteRefusal(caller, "Wrong password, when asked again");
      const message = "That isn't your password";
      return fail(message, 422, [{ field: "password", message }]);
    }
  } else {
    const passkey = await Passkeys.check(proof);
    if (!passkey.ok) return fail(passkey.message, 422);
    if (passkey.data.userId !== caller.id) {
      return fail("That passkey is someone else's", 422);
    }
  }
  await Sessions.prove(caller.sessionId);
  return ok(null);
}

/** The ways someone signs in, and where they are signed in. */
export async function ways(
  caller: Sessions.Caller
): Promise<Result<TSignInWays>> {
  const [passkeys, twoStep, sessions] = await Promise.all([
    Passkeys.listOf(caller.id),
    TwoStep.stateOf(caller.id),
    Sessions.listOf(caller.id),
  ]);
  return ok({
    passkeys,
    twoStep,
    devices: sessions.map((session) => {
      const { name, isPhone } = deviceOf(session.userAgent);
      return {
        id: session.id,
        device: name,
        isPhone,
        address: session.address,
        startedAt: session.createdAt.toISOString(),
        seenAt: session.lastSeenAt.toISOString(),
        isThis: session.id === caller.sessionId,
      };
    }),
  });
}

/** Signs out one device, or every one but this. */
export async function signOutDevices(
  caller: Sessions.Caller,
  id?: string
): Promise<Result<null>> {
  if (id === caller.sessionId) return fail("Sign out from the menu", 422);
  const { count } = id
    ? await Sessions.endOne(caller.id, id)
    : await Sessions.endAll(caller.id, caller.sessionId);
  if (count > 0) {
    await Activity.note("devices_signed_out", { note: String(count) });
  }
  return ok(null);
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
  if (data.email && data.email !== caller.email) {
    await dropResetLinks(caller.id);
    await Activity.note("email_changed", {
      note: `${caller.email} to ${data.email}`,
    });
    tellOldAddress(caller.email, data.email).catch((error) =>
      log.error("The old address was not told of the new one", { error })
    );
  }
  return ok(Sessions.userView(user));
}

/** Whoever had the account until now hears of it, in case it was not them. */
async function tellOldAddress(before: string, now: string) {
  if (!isPasswordResetConfigured()) return;
  const name = await installName();
  const what = `Your ${name} account is signed in to with ${now} from now on, instead of this address.`;
  const ifNot = `If that was not you, tell the owner of ${name}.`;
  await sendMail({
    to: before,
    subject: `Your ${name} email was changed`,
    text: `${what}\n\n${ifNot}`,
    html: `<p>${escaped(what)}</p><p>${escaped(ifNot)}</p>`,
  });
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
  await Activity.note("password_changed");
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
  const [link, name] = await Promise.all([
    newResetLink(user.id),
    installName(),
  ]);
  await sendMail({
    to: user.email,
    subject: `Reset your ${name} password`,
    text: `Choose a new password here:\n${link}\n\nThe link works once, for 30 minutes. If you did not ask for it, ignore this email.`,
    html: `<p>Choose a new password for your ${escaped(name)} account.</p><p><a href="${link}">Choose a new password</a></p><p>The link works once, for 30 minutes. If you did not ask for it, ignore this email.</p>`,
  });
}

/** A page to choose a new password on. Without a known address, only its path. */
export async function newResetLink(userId: string): Promise<string> {
  const token = Sessions.newToken();
  // One live link per person: asking again replaces the last one.
  await prisma.$transaction([
    prisma.passwordReset.deleteMany({ where: { userId } }),
    prisma.passwordReset.create({
      data: {
        id: ulid(),
        tokenHash: Sessions.hashToken(token),
        userId,
        expiresAt: new Date(Date.now() + RESET_LINK_MS),
      },
    }),
  ]);

  return `${webAddress() ?? ""}/reset-password?${new URLSearchParams({ token })}`;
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
    if (!reset) return null;
    // Whoever deletes the row owns the link, so it cannot be used twice.
    const { count } = await tx.passwordReset.deleteMany({
      where: { id: reset.id },
    });
    if (count === 0 || reset.expiresAt.getTime() <= Date.now()) return null;
    await tx.session.deleteMany({ where: { userId: reset.userId } });
    return tx.user.update({ where: { id: reset.userId }, data: { password } });
  });
  if (!done) {
    return fail(
      "This link has expired or was already used. Ask for a new one.",
      422
    );
  }
  await Activity.note("password_reset", {
    who: { id: done.id, name: done.fullName },
  });
  return ok(null);
}

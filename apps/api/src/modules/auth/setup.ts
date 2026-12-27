import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import {
  type createOwnerSchema,
  OWNER,
  type TAuthStatus,
  type TUser,
} from "@palaloe/contracts";
import type { z } from "zod";
import { fail, ok, type Result } from "$lib/result";
import * as Team from "$modules/team/service";
import { webAddress } from "$pkg/address";
import { log } from "$pkg/logger";
import { isPasswordResetConfigured } from "$pkg/mailer";
import { prisma } from "$pkg/prisma";

/**
 * The first owner, made in the browser. A new install has nobody to sign in
 * as, so this route is public, and it asks for a code only someone who can
 * read the server's log has. The code lives in this process: a restart makes
 * a new one, and it is worthless once there is an owner.
 */

/** No l, o, 0 or 1: people do read it off a screen. 32 letters, 5 bits each. */
const ALPHABET = "abcdefghijkmnpqrstuvwxyz23456789";
const CODE_LENGTH = 16;

let code: string | null = null;

export function newCode(): string {
  const letters = Array.from(
    randomBytes(CODE_LENGTH),
    (byte) => ALPHABET[byte % ALPHABET.length]
  ).join("");
  return (letters.match(/.{4}/g) as string[]).join("-");
}

const digest = (value: string) =>
  createHash("sha256")
    .update(value.toLowerCase().replace(/[^a-z0-9]/g, ""))
    .digest();
/** Dashes and capitals do not matter; the time it takes says nothing. */
export const sameCode = (a: string, b: string) =>
  timingSafeEqual(digest(a), digest(b));

const hasNobody = async () => (await prisma.user.count()) === 0;

/** Writes the code to the log, once, as a link that can be opened. */
function announce() {
  if (code) return;
  code = newCode();
  let how = `Open http://<this server>/setup#code=${code}`;
  const web = webAddress();
  if (web) {
    const link = new URL("/setup", web);
    // After the #, so no proxy or access log on the way gets to see it.
    link.hash = `code=${code}`;
    how = `Open ${link.href}`;
  }
  log.warn(`Nobody has an account yet. ${how} to create the owner's.`);
}

/** At start: invites whoever reads the log, when there is nobody yet. */
export async function invite(): Promise<void> {
  if (await hasNobody()) announce();
}

export async function status(): Promise<Result<TAuthStatus>> {
  const needsOwner = await hasNobody();
  if (needsOwner) announce();
  const passkeys =
    (await prisma.passkey.findFirst({ select: { id: true } })) !== null;
  return ok({
    needsOwner,
    passwordReset: isPasswordResetConfigured(),
    passkeys,
  });
}

export async function createOwner({
  code: given,
  ...person
}: z.output<typeof createOwnerSchema>): Promise<Result<TUser>> {
  if (!(await hasNobody())) {
    return fail("This install already has an owner. Sign in instead.", 409);
  }
  const current = code;
  if (!current || !sameCode(given, current)) {
    const message = "That is not the code in the API's log";
    return fail(message, 422, [{ field: "code", message }]);
  }
  // Spent before anything is awaited: two people at once make one owner.
  code = null;
  try {
    const added = await Team.create({ ...person, role: OWNER });
    if (added.ok) log.info("Created the first owner in the browser");
    else code = current;
    return added;
  } catch (error) {
    code = current;
    throw error;
  }
}

import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import {
  type createOwnerSchema,
  OWNER,
  type TAuthStatus,
  type TUser,
} from "@palaloe/contracts";
import type { z } from "zod";
import { fail, ok, type Result } from "$lib/result";
import { nameIn } from "$modules/crm/first-names";
import * as Team from "$modules/team/service";
import { webAddress } from "$pkg/address";
import { env } from "$pkg/config";
import { log } from "$pkg/logger";
import { isPasswordResetConfigured } from "$pkg/mailer";
import { prisma } from "$pkg/prisma";

/**
 * The first owner, made in the browser. A new install has nobody to sign in
 * as, so this route is public, and it asks for a code only whoever runs the
 * server has: SETUP_CODE of its environment, or without that one made here and
 * written to the log, new with every restart. Neither is worth anything once
 * there is an owner.
 */

/** No l, o, 0 or 1: people do read it off a screen. 32 letters, 5 bits each. */
const ALPHABET = "abcdefghijkmnpqrstuvwxyz23456789";
const CODE_LENGTH = 16;

/** The code that counts, from the moment somebody is invited. */
let code: string | null = null;
/** An owner is being made right now, so nobody else makes a second one. */
let busy = false;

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

/**
 * Says in the log, once, where to begin. The code made here goes along, after
 * the #, so no proxy or access log on the way gets to see it. SETUP_CODE does
 * not: whoever set it has it.
 */
function announce() {
  if (code) return;
  code = env.SETUP_CODE ?? newCode();
  const web = webAddress();
  const page = web ? new URL("/setup", web).href : "http://<this server>/setup";
  const how = env.SETUP_CODE
    ? `${page} and enter SETUP_CODE`
    : `${page}#code=${code}`;
  log.warn(`Nobody has an account yet. Open ${how} to create the owner's.`);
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
    codeInEnvironment: needsOwner && Boolean(env.SETUP_CODE),
    passwordReset: isPasswordResetConfigured(),
    passkeys,
  });
}

export async function createOwner({
  code: given,
  language,
  ...person
}: z.output<typeof createOwnerSchema>): Promise<Result<TUser>> {
  if (!(await hasNobody())) {
    return fail("This install already has an owner. Sign in instead.", 409);
  }
  if (!code || !sameCode(given, code)) {
    const message = "That is not the setup code";
    return fail(message, 422, [{ field: "code", message }]);
  }
  if (busy) return fail("Somebody is creating it right now.", 409);
  busy = true;
  try {
    // Asked again: the one before may have just been done.
    if (!(await hasNobody())) {
      return fail("This install already has an owner. Sign in instead.", 409);
    }
    const added = await Team.create({ ...person, role: OWNER });
    if (!added.ok) return added;
    log.info("Created the first owner in the browser");
    if (!language) return added;
    await Promise.all([
      prisma.user.update({ where: { id: added.data.id }, data: { language } }),
      nameIn(language),
    ]);
    return ok({ ...added.data, language });
  } finally {
    busy = false;
  }
}

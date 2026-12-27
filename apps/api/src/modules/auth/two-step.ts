import { randomBytes } from "node:crypto";
import type { TRecoveryCodes, TTwoStepStart } from "@palaloe/contracts";
import { fail, ok, type Result } from "$lib/result";
import { linkOf, stepOf, toBase32 } from "$lib/totp";
import * as Activity from "$modules/activity/service";
import { prisma } from "$pkg/prisma";
import { canKeepSecrets, decrypt, encrypt, sign } from "$pkg/secrets";
import type { Caller } from "./sessions";

/**
 * A second step after the password: six digits from an app on someone's phone, or
 * one of ten recovery codes when the phone is gone. A passkey needs neither.
 */

const HOW_MANY = 10;
/** No l, o, 0 or 1: people copy these off paper. 32 letters, 5 bits each. */
const ALPHABET = "abcdefghijkmnpqrstuvwxyz23456789";

/** Ten letters, in two halves. */
const newCode = () =>
  Array.from(randomBytes(10), (byte) => ALPHABET[byte % ALPHABET.length])
    .join("")
    .replace(/^.{5}/, "$&-");
const bare = (code: string) => code.toLowerCase().replace(/[^a-z0-9]/g, "");
/** Keyed, so a copy of the database is not enough to try them all. */
const hashOf = (userId: string, code: string) =>
  sign(`recovery:${userId}:${bare(code)}`);

const newCodes = (userId: string) => {
  const codes = Array.from({ length: HOW_MANY }, newCode);
  return { codes, hashes: codes.map((code) => hashOf(userId, code)) };
};

export const isOn = async (userId: string) =>
  (await prisma.twoStep.findUnique({ where: { userId } }))?.onAt != null;

export async function stateOf(userId: string) {
  const row = await prisma.twoStep.findUnique({ where: { userId } });
  return row?.onAt
    ? { isOn: true, codesLeft: row.codes.length }
    : { isOn: false, codesLeft: 0 };
}

/** Whether these six digits are right, and for the first time. */
async function takes(userId: string, code: string): Promise<boolean> {
  const row = await prisma.twoStep.findUnique({ where: { userId } });
  if (!row) return false;
  const step = stepOf(
    Buffer.from(decrypt(row.encryptedSecret), "base64"),
    code
  );
  if (step === null) return false;
  // Whoever moves it on has used the code; someone who read along comes too late.
  const { count } = await prisma.twoStep.updateMany({
    where: { userId, lastStep: { lt: step } },
    data: { lastStep: step },
  });
  return count > 0;
}

/** Which kind of code let them in, or null when it was neither. */
export async function pass(
  userId: string,
  code: string
): Promise<"code" | "recovery" | null> {
  const digits = code.replace(/\s/g, "");
  if (/^\d{6}$/.test(digits)) {
    return (await takes(userId, digits)) ? "code" : null;
  }
  const hash = hashOf(userId, code);
  // Taken out by the same statement that finds it, so it works once.
  const used = await prisma.$executeRaw`
    UPDATE "TwoStep" SET codes = array_remove(codes, ${hash})
    WHERE "userId" = ${userId} AND "onAt" IS NOT NULL AND ${hash} = ANY(codes)`;
  return used > 0 ? "recovery" : null;
}

/** A new secret for the app. Nothing is asked for until a first code came back. */
export async function start(
  caller: Caller,
  installName: string
): Promise<Result<TTwoStepStart>> {
  if (await isOn(caller.id)) return fail("It is on already", 409);
  if (!canKeepSecrets()) {
    return fail(
      "This server cannot keep a secret safely yet. Set SECRETS_KEY on it.",
      422
    );
  }
  const bytes = randomBytes(20);
  const row = {
    encryptedSecret: encrypt(bytes.toString("base64")),
    codes: [],
    lastStep: 0,
    onAt: null,
  };
  await prisma.twoStep.upsert({
    where: { userId: caller.id },
    create: { userId: caller.id, ...row },
    update: row,
  });
  const secret = toBase32(bytes);
  return ok({ secret, link: linkOf(secret, installName, caller.email) });
}

export async function turnOn(
  caller: Caller,
  code: string
): Promise<Result<TRecoveryCodes>> {
  const row = await prisma.twoStep.findUnique({ where: { userId: caller.id } });
  if (!row) return fail("Start again: scan the new code", 409);
  if (row.onAt) return fail("It is on already", 409);
  if (!(await takes(caller.id, code))) {
    const message = "Not the one. Try the next code the app shows.";
    return fail(message, 422, [{ field: "code", message }]);
  }
  const { codes, hashes } = newCodes(caller.id);
  await prisma.twoStep.update({
    where: { userId: caller.id },
    data: { onAt: new Date(), codes: hashes },
  });
  await Activity.note("two_step_on");
  return ok({ codes });
}

/** The old ones stop working. */
export async function renewCodes(
  caller: Caller
): Promise<Result<TRecoveryCodes>> {
  const { codes, hashes } = newCodes(caller.id);
  const { count } = await prisma.twoStep.updateMany({
    where: { userId: caller.id, onAt: { not: null } },
    data: { codes: hashes },
  });
  if (count === 0) return fail("Turn it on first", 409);
  await Activity.note("recovery_codes_made");
  return ok({ codes });
}

/** `about`: whose it is, when somebody else turns it off for them. */
export async function turnOff(
  userId: string,
  about?: string
): Promise<Result<null>> {
  const { count } = await prisma.twoStep.deleteMany({
    where: { userId, onAt: { not: null } },
  });
  if (count === 0) return fail("It is off already", 409);
  await Activity.note("two_step_off", { about });
  return ok(null);
}

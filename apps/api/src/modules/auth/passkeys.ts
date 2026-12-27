import { isIP } from "node:net";
import type { TPasskey, TPasskeyAnswer, TPasskeyAsk } from "@palaloe/contracts";
import {
  type AuthenticationResponseJSON,
  generateAuthenticationOptions,
  generateRegistrationOptions,
  type RegistrationResponseJSON,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from "@simplewebauthn/server";
import { ulid } from "ulid";
import type { Passkey } from "$generated/prisma/client/client";
import { deviceOf } from "$lib/device";
import { fail, ok, type Result } from "$lib/result";
import { createTickets } from "$lib/tickets";
import * as Activity from "$modules/activity/service";
import { webAddress } from "$pkg/address";
import { log, requestContext } from "$pkg/logger";
import { isUniqueViolation, prisma } from "$pkg/prisma";
import type { Caller } from "./sessions";

/**
 * Signing in with a finger, a face or the PIN of a device. The device keeps the key
 * and signs what it is asked; only the public half is here, so there is nothing to
 * steal, and it answers to no address but the one it was made at. It asks who is
 * holding it by itself, which makes it both steps in one.
 */

/** Long enough to find the phone. */
const ASK_MS = 5 * 60_000;
const MOST = 20;

type TSite = { origin: string; host: string };
type TAsked = TSite & {
  challenge: string;
  /** Whose new one it will be; null when it is to say who someone is. */
  addTo: string | null;
};
const asked = createTickets<TAsked>(ASK_MS, 10_000);

const TOO_LATE = () => fail("That took too long. Try again.", 422);
const NOT_KNOWN = () => fail("This passkey is not known here", 401);

/** Who keeps it, by the number every one of them goes by. */
const KEEPERS: Record<string, string> = {
  "fbfc3007-154e-4ecc-8c0b-6e020557d7bd": "Apple Passwords",
  "dd4ec289-e01d-41c9-bb89-70fa845d4bf2": "iCloud Keychain",
  "ea9b8d66-4d01-1d21-3ce4-b6b48cb575d4": "Google Password Manager",
  "adce0002-35bc-c60a-648b-0b25f1f05503": "Chrome on Mac",
  "771b48fd-d3d4-4f74-9232-fc157ab0507a": "Edge on Mac",
  "08987058-cadc-4b81-b6e1-30de50dcbe96": "Windows Hello",
  "9ddd1817-af5a-4672-a2b9-3e3dd95000a9": "Windows Hello",
  "6028b017-b1d4-4c02-b4b3-afcdafc96bb2": "Windows Hello",
  "d3452668-01fd-4c12-926c-83a4204853aa": "Microsoft Password Manager",
  "53414d53-554e-4700-0000-000000000000": "Samsung Pass",
  "bada5566-a7aa-401f-bd96-45619a55120d": "1Password",
  "d548826e-79b4-db40-a3d8-11116f7e8349": "Bitwarden",
  "531126d6-e717-415c-9320-3d9aa6981239": "Dashlane",
  "b84e4048-15dc-4dd0-8640-f4f60813c8af": "NordPass",
  "50726f74-6f6e-5061-7373-50726f746f6e": "Proton Pass",
  "fdb141b2-5d84-443e-8a35-4698c205a502": "KeePassXC",
};

/**
 * Where the browser is. Passkeys belong to a name, so an install that is opened by
 * its server's number has none; and once its address is known, to no other.
 */
function siteOf(origin: string | undefined): Result<TSite> {
  const url = origin && URL.canParse(origin) ? new URL(origin) : null;
  const isLocal = url?.hostname === "localhost";
  if (
    !url ||
    isIP(url.hostname.replace(/^\[|\]$/g, "")) !== 0 ||
    (url.protocol !== "https:" && !isLocal)
  ) {
    return fail("Passkeys need a domain, over HTTPS", 422);
  }
  const web = webAddress();
  const known = web ? new URL(web) : null;
  if (known?.protocol === "https:" && known.hostname !== url.hostname) {
    return fail(`Passkeys work at ${known.host}. Open it there.`, 422);
  }
  return ok({ origin: url.origin, host: url.hostname });
}

/** Something to sign, for whoever turns out to hold the key. */
export async function ask(
  origin: string | undefined
): Promise<Result<TPasskeyAsk>> {
  const site = siteOf(origin);
  if (!site.ok) return site;
  const options = await generateAuthenticationOptions({
    rpID: site.data.host,
    userVerification: "required",
    timeout: ASK_MS,
  });
  const { challenge } = options;
  return ok({
    ticket: asked.mint({ ...site.data, challenge, addTo: null }),
    options: { ...options },
  });
}

/** Whose passkey signed what was asked. */
export async function check({
  ticket,
  credential,
}: TPasskeyAnswer): Promise<Result<Passkey>> {
  const asking = asked.redeem(ticket);
  if (!asking || asking.addTo) return TOO_LATE();
  const passkey = await prisma.passkey.findUnique({
    where: { credentialId: credential.id },
  });
  if (!passkey) return NOT_KNOWN();
  let counter: number;
  try {
    const { verified, authenticationInfo } = await verifyAuthenticationResponse(
      {
        response: credential as unknown as AuthenticationResponseJSON,
        expectedChallenge: asking.challenge,
        expectedOrigin: asking.origin,
        expectedRPID: asking.host,
        requireUserVerification: true,
        credential: {
          id: passkey.credentialId,
          publicKey: new Uint8Array(passkey.publicKey),
          counter: Number(passkey.counter),
          transports: passkey.transports,
        } as Parameters<typeof verifyAuthenticationResponse>[0]["credential"],
      }
    );
    if (!verified) return NOT_KNOWN();
    counter = authenticationInfo.newCounter;
  } catch (error) {
    log.warn("A passkey was refused", { reason: (error as Error).message });
    return NOT_KNOWN();
  }
  // Removed on another device meanwhile: then it opens nothing any more.
  const { count } = await prisma.passkey.updateMany({
    where: { id: passkey.id },
    data: { counter, usedAt: new Date() },
  });
  return count > 0 ? ok(passkey) : NOT_KNOWN();
}

// --- Your own ------------------------------------------------------------------------

export const listOf = async (userId: string): Promise<TPasskey[]> => {
  const rows = await prisma.passkey.findMany({
    where: { userId },
    orderBy: { createdAt: "asc" },
  });
  return rows.map(({ id, name, host, createdAt, usedAt }) => ({
    id,
    name,
    host,
    addedAt: createdAt.toISOString(),
    usedAt: usedAt?.toISOString() ?? null,
  }));
};

export async function startAdding(
  caller: Caller,
  origin: string | undefined,
  installName: string
): Promise<Result<TPasskeyAsk>> {
  const site = siteOf(origin);
  if (!site.ok) return site;
  const { host } = site.data;
  const mine = await prisma.passkey.findMany({
    where: { userId: caller.id, host },
  });
  if (mine.length >= MOST) {
    return fail("Remove one you no longer use first", 422);
  }
  const options = await generateRegistrationOptions({
    rpID: host,
    rpName: installName,
    userName: caller.email,
    userDisplayName: caller.fullName,
    userID: new TextEncoder().encode(caller.id),
    timeout: ASK_MS,
    attestationType: "none",
    // Not a second one in the same place.
    excludeCredentials: mine.map(({ credentialId, transports }) => ({
      id: credentialId,
      transports,
    })),
    // It has to know who it is for, as nobody types an email first.
    authenticatorSelection: {
      residentKey: "required",
      userVerification: "required",
    },
  });
  const { challenge } = options;
  return ok({
    ticket: asked.mint({ ...site.data, challenge, addTo: caller.id }),
    options: { ...options },
  });
}

export async function add(
  caller: Caller,
  { ticket, credential }: TPasskeyAnswer
): Promise<Result<TPasskey[]>> {
  const asking = asked.redeem(ticket);
  if (asking?.addTo !== caller.id) return TOO_LATE();
  const REFUSED = fail("That passkey could not be added. Try again.", 422);
  let made: Awaited<ReturnType<typeof verifyRegistrationResponse>>;
  try {
    made = await verifyRegistrationResponse({
      response: credential as unknown as RegistrationResponseJSON,
      expectedChallenge: asking.challenge,
      expectedOrigin: asking.origin,
      expectedRPID: asking.host,
      requireUserVerification: true,
    });
  } catch (error) {
    log.warn("A new passkey was refused", { reason: (error as Error).message });
    return REFUSED;
  }
  if (!made.verified) return REFUSED;
  const { aaguid, credential: key } = made.registrationInfo;
  const name =
    KEEPERS[aaguid] ??
    deviceOf(requestContext.getStore()?.userAgent).name ??
    "Passkey";
  try {
    await prisma.passkey.create({
      data: {
        id: ulid(),
        credentialId: key.id,
        publicKey: new Uint8Array(key.publicKey),
        counter: key.counter,
        transports: key.transports ?? [],
        userId: caller.id,
        name,
        host: asking.host,
      },
    });
  } catch (error) {
    if (isUniqueViolation(error)) return fail("It is there already", 409);
    throw error;
  }
  await Activity.note("passkey_added", { about: name });
  return ok(await listOf(caller.id));
}

export async function remove(
  caller: Caller,
  id: string
): Promise<Result<TPasskey[]>> {
  const mine = await prisma.passkey.findFirst({
    where: { id, userId: caller.id },
  });
  if (!mine) return fail("This passkey is not there any more", 404);
  await prisma.passkey.deleteMany({ where: { id, userId: caller.id } });
  await Activity.note("passkey_removed", { about: mine.name });
  return ok(await listOf(caller.id));
}

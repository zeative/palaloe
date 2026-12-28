import { createHash, randomBytes } from "node:crypto";
import {
  API_FEATURES,
  API_KEY_PREFIX,
  API_KEYS_MAX,
  type apiKeySchema,
  can,
  isKeyWithin,
  LEVELS,
  accessOf as roleAccessOf,
  type TAccess,
  type TApiAccess,
  type TApiKey,
  type TApiKeys,
  type TNewApiKey,
} from "@palaloe/contracts";
import { ulid } from "ulid";
import type { z } from "zod";
import type { ApiKey } from "$generated/prisma/client/client";
import { fail, ok, type Result } from "$lib/result";
import * as Activity from "$modules/activity/service";
import { apiAddress } from "$pkg/address";
import { log } from "$pkg/logger";
import { prisma } from "$pkg/prisma";

/** Keys the company's own systems come in with. Only their hashes are kept. */

const hashOf = (key: string) =>
  createHash("sha256").update(key).digest("base64url");

/** As it is stored: what a key was made without, it does not have. */
function accessOf(stored: unknown): TApiAccess {
  const levels = (stored ?? {}) as Partial<Record<string, unknown>>;
  return Object.fromEntries(
    API_FEATURES.map((feature) => [
      feature,
      LEVELS.find((level) => level === levels[feature]) ?? "none",
    ])
  ) as TApiAccess;
}

/** The lower of the two. */
const within = (theirs: TApiAccess, mine: TAccess): TApiAccess =>
  Object.fromEntries(
    API_FEATURES.map((feature) => [
      feature,
      LEVELS.findLast(
        (level) =>
          LEVELS.indexOf(level) <= LEVELS.indexOf(theirs[feature]) &&
          can(mine, feature, level)
      ) ?? "none",
    ])
  ) as TApiAccess;

const view = (row: ApiKey): TApiKey => ({
  id: row.id,
  name: row.name,
  hint: row.hint,
  access: accessOf(row.access),
  createdAt: row.createdAt.toISOString(),
  usedAt: row.usedAt?.toISOString() ?? null,
});

export async function list(): Promise<Result<TApiKeys>> {
  const rows = await prisma.apiKey.findMany({ orderBy: { createdAt: "asc" } });
  return ok({ address: apiAddress(), keys: rows.map(view) });
}

export async function add(
  { name, access }: z.output<typeof apiKeySchema>,
  by: { id: string; access: TAccess }
): Promise<Result<TNewApiKey>> {
  if (!isKeyWithin(access, by.access)) {
    return fail("A key can't do more than you can", 403);
  }
  if ((await prisma.apiKey.count()) >= API_KEYS_MAX) {
    return fail(`${API_KEYS_MAX} keys is the most there can be`, 422);
  }
  const key = `${API_KEY_PREFIX}${randomBytes(30).toString("base64url")}`;
  const row = await prisma.apiKey.create({
    data: {
      id: ulid(),
      name,
      access,
      hash: hashOf(key),
      hint: key.slice(-4),
      createdBy: by.id,
    },
  });
  await Activity.note("api_key_added", { about: name });
  return ok({ ...view(row), key });
}

/** Whoever has it is out from this moment. */
export async function remove(id: string): Promise<Result<null>> {
  const row = await prisma.apiKey.findUnique({ where: { id } });
  if (!row) return fail("This is gone already", 404);
  await prisma.apiKey.deleteMany({ where: { id } });
  await Activity.note("api_key_removed", { about: row.name });
  return ok(null);
}

/** Written down once a minute at most: a system may ask many times a second. */
const NOTE_EVERY_MS = 60_000;

export type TKeyCaller = { id: string; name: string; access: TApiAccess };
/**
 * Whose key it is, and what it may do now: never more than whoever made it. They know
 * it by heart, so it is over once they are off the team.
 */
export async function find(key: string): Promise<TKeyCaller | null> {
  if (!key.startsWith(API_KEY_PREFIX)) return null;
  const row = await prisma.apiKey.findUnique({ where: { hash: hashOf(key) } });
  if (!row) return null;
  const maker = row.createdBy
    ? await prisma.user.findUnique({
        where: { id: row.createdBy },
        select: { teamRole: true },
      })
    : null;
  if (row.createdBy && !maker) return null;
  if (Date.now() - (row.usedAt?.getTime() ?? 0) > NOTE_EVERY_MS) {
    prisma.apiKey
      .updateMany({ where: { id: row.id }, data: { usedAt: new Date() } })
      .catch((error) => log.warn("A key's use was not noted", { error }));
  }
  const access = accessOf(row.access);
  const role = maker?.teamRole;
  return {
    id: row.id,
    name: row.name,
    access: role ? within(access, roleAccessOf(role.id, role.access)) : access,
  };
}

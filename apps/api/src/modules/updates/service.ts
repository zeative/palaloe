import { createHash, timingSafeEqual } from "node:crypto";
import {
  type changeUpdatesSchema,
  isNewer,
  parseChangelog,
  type TRelease,
  type TUpdateOrder,
  type TUpdates,
  type TUpdateWork,
  type updateReportSchema,
} from "@palaloe/contracts";
import type { z } from "zod";
import { fail, ok, type Result } from "$lib/result";
import * as Activity from "$modules/activity/service";
import { env } from "$pkg/config";
import { log } from "$pkg/logger";
import { prisma } from "$pkg/prisma";
import bundled from "../../../../../CHANGELOG.md" with { type: "text" };
import { version as own } from "../../../../../package.json";

/**
 * New versions. The changelog says which there are: this reads the one on
 * GitHub twice a day, and tells nobody anything by doing so.
 *
 * Putting one in place is not ours to do, since a program cannot replace the
 * container it runs in. The updater beside it can (compose.yaml and
 * deploy/dokploy, profile "updates"): it asks here every few seconds whether there
 * is something to do.
 */

const ID = "own";
/** The same file in two places, should one not be there. */
const CHANGELOGS = [
  "https://raw.githubusercontent.com/zeative/palaloe/main/CHANGELOG.md",
  "https://palaloe.kejaa.id/CHANGELOG.md",
];
const LOOK_MS = 12 * 60 * 60_000;
const TICK_MS = 10 * 60_000;
const SOON_MS = 20_000;
/** The updater asks every 15 seconds; after this it is not there. */
const GONE_MS = 60_000;
/** Longer than this and it was cut off: by a restart of the server, say. */
const STUCK_MS = 30 * 60_000;
/** Three in the morning: whoever still writes then waits a minute. */
const NIGHT_HOUR = 3;

export const VERSION: string = own;

let outside: { releases: TRelease[]; at: number } | null = null;
let heardAt = 0;
let timers: ReturnType<typeof setTimeout>[] = [];

const settings = () =>
  prisma.updates.upsert({ where: { id: ID }, create: { id: ID }, update: {} });

/** What the newest changelog says, or the one this version came with. */
const releases = () => outside?.releases ?? parseChangelog(bundled);
const latest = () => outside?.releases[0]?.version ?? null;

function workOf(row: {
  wanted: string | null;
  state: string | null;
  problem: string | null;
}): TUpdateWork | null {
  if (!row.wanted || !row.state) return null;
  return {
    version: row.wanted,
    state:
      row.state === "missing" ? "failed" : (row.state as TUpdateWork["state"]),
    problem: row.problem,
  };
}

const isThere = () => Date.now() - heardAt < GONE_MS;

export async function get(): Promise<Result<TUpdates>> {
  const row = await settings();
  const newest = latest();
  const work = workOf(row);
  return ok({
    version: VERSION,
    latest: newest,
    isNew: newest !== null && isNewer(newest, VERSION),
    releases: releases(),
    checkedAt: outside ? new Date(outside.at).toISOString() : null,
    isWatched: row.isWatched,
    isAutomatic: row.isAutomatic,
    // It is busy with this very update, and asks again once that is done.
    canUpdate: isThere() || work?.state === "running",
    panel: env.INSTALLED_ON ?? null,
    work,
  });
}

async function look(): Promise<boolean> {
  for (const url of CHANGELOGS) {
    try {
      const response = await fetch(url, {
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) continue;
      const found = parseChangelog((await response.text()).slice(0, 500_000));
      if (found.length === 0) continue;
      outside = { releases: found, at: Date.now() };
      return true;
    } catch {
      // The other one, or later.
    }
  }
  return false;
}

export async function check(): Promise<Result<TUpdates>> {
  if (!(await look()))
    return fail("Couldn't look for updates. Try later.", 503);
  return get();
}

export async function change(
  data: z.output<typeof changeUpdatesSchema>
): Promise<Result<TUpdates>> {
  await prisma.updates.upsert({
    where: { id: ID },
    create: { id: ID, ...data },
    update: data,
  });
  if (data.isWatched === false) outside = null;
  else if (data.isWatched) await look();
  return get();
}

/** Asks the updater for the newest version. */
export async function install(): Promise<Result<TUpdates>> {
  if (!outside) await look();
  const version = latest();
  if (!version || !isNewer(version, VERSION)) {
    return fail("This is the newest version", 409);
  }
  if (!isThere()) return fail("The updater is not running", 409);
  await prisma.updates.upsert({
    where: { id: ID },
    create: { id: ID, wanted: version, state: "asked" },
    update: { wanted: version, state: "asked", problem: null },
  });
  log.info("An update was asked for", { from: VERSION, to: version });
  await Activity.note("update_asked", { note: `${VERSION} to ${version}` });
  return get();
}

// --- The updater ------------------------------------------------------------------

/** Both know the database's password, and nobody else does. */
const token = createHash("sha256")
  .update(
    `palaloe-updater:${decodeURIComponent(new URL(env.DATABASE_URL).password)}`
  )
  .digest("hex");

export function isUpdater(given: string | undefined): boolean {
  const theirs = Buffer.from((given ?? "").replace(/^Bearer /, ""));
  const ours = Buffer.from(token);
  return theirs.length === ours.length && timingSafeEqual(theirs, ours);
}

export async function order(): Promise<Result<TUpdateOrder>> {
  heardAt = Date.now();
  const { wanted, state } = await settings();
  return ok({ version: state === "asked" ? wanted : null });
}

export async function report({
  state,
  problem = null,
}: {
  state: z.output<typeof updateReportSchema>["state"];
  problem?: string | null;
}): Promise<Result<null>> {
  heardAt = Date.now();
  await prisma.updates.updateMany({
    where: { id: ID, wanted: { not: null } },
    data: { state, problem },
  });
  if (state !== "running") log.warn("An update did not come off", { problem });
  return ok(null);
}

// --- By itself ----------------------------------------------------------------------

/** After an update this is the new version: what was asked for is done. */
async function settle() {
  const { wanted, state, updatedAt } = await settings();
  if (!wanted) return;
  if (!isNewer(wanted, VERSION)) {
    // Nobody but the updater did that.
    heardAt = Date.now();
    await prisma.updates.update({
      where: { id: ID },
      data: { wanted: null, state: null, problem: null },
    });
  } else if (
    state === "running" &&
    Date.now() - updatedAt.getTime() > STUCK_MS
  ) {
    await report({ state: "failed", problem: "It was cut off" });
  }
}

/**
 * One that did not start is not tried again by itself, only the one after it. One
 * whose images were not there may have them tomorrow.
 */
function isFree({
  wanted,
  state,
}: {
  wanted: string | null;
  state: string | null;
}) {
  if (!wanted || state === "missing") return true;
  return state === "failed" && isNewer(latest() ?? wanted, wanted);
}

const hourIn = (zone: string) =>
  Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: zone,
      hour: "2-digit",
      hourCycle: "h23",
    }).format(new Date())
  );

export async function tick() {
  try {
    await settle();
    const row = await settings();
    if (row.isWatched && Date.now() - (outside?.at ?? 0) > LOOK_MS)
      await look();
    if (row.isAutomatic && isFree(row) && hourIn(row.zone) === NIGHT_HOUR) {
      await install();
    }
  } catch (error) {
    log.warn("Updates were not looked after", { error });
  }
}

export function schedule() {
  timers = [setTimeout(tick, SOON_MS), setInterval(tick, TICK_MS)];
  for (const timer of timers) timer.unref();
}
export function stop() {
  for (const timer of timers) clearTimeout(timer);
}

/** For tests: as after a start. */
export function forget() {
  outside = null;
  heardAt = 0;
}

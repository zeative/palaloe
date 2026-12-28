import {
  type TDelivery,
  type TDeliveryState,
  TEST_EVENT,
  type TOpenEvent,
  type TWebhook,
  type TWebhookEvent,
  WEBHOOKS_MAX,
  type webhookSchema,
} from "@palaloe/contracts";
import { ulid } from "ulid";
import type { z } from "zod";
import type { Webhook, WebhookDelivery } from "$generated/prisma/client/client";
import { nextId } from "$lib/id";
import { fail, ok, type Result } from "$lib/result";
import * as Activity from "$modules/activity/service";
import * as Shapes from "$modules/open/shapes";
import { log } from "$pkg/logger";
import { prisma } from "$pkg/prisma";
import { canKeepSecrets } from "$pkg/secrets";
import {
  keyChange,
  post,
  ServiceError,
  targetOf,
  whyRefused,
} from "$pkg/service";

/**
 * Tells the company's own systems what happens. Each event is written down for every
 * webhook that wants it and then sent, so one that is down hears of it later: a
 * restart of ours or of theirs loses nothing that was written down.
 */

const NOT_FOUND = () => fail("This is gone already", 404);
const TIMEOUT_MS = 10_000;
const MINUTE = 60_000;
/** How long it waits after each time that failed. After the last one it gives up. */
export const WAITS_MS = [
  10_000,
  MINUTE,
  5 * MINUTE,
  30 * MINUTE,
  2 * 60 * MINUTE,
  6 * 60 * MINUTE,
  12 * 60 * MINUTE,
  24 * 60 * MINUTE,
];
const KEPT_MS = 7 * 24 * 60 * MINUTE;
const EVERY_MS = 5_000;
/** At once, to one of them. */
const TOGETHER = 4;
/** How long everything else for one that is down is left alone. */
const REST_MS = 30_000;

const view = (row: Webhook): TWebhook => ({
  id: row.id,
  url: row.url,
  hasKey: row.encryptedKey !== null,
  events: row.events as TWebhookEvent[],
  isOn: row.isOn,
  problem: row.problem,
  createdAt: row.createdAt.toISOString(),
});
/** For the list of who did what: never what is after the "?". */
const placeOf = (url: string) => new URL(url).host;

// --- Which there are --------------------------------------------------------------------

export const list = async (): Promise<Result<TWebhook[]>> =>
  ok(
    (await prisma.webhook.findMany({ orderBy: { createdAt: "asc" } })).map(view)
  );

const CANNOT_KEEP = () =>
  fail("Set SECRETS_KEY first: keys are kept encrypted with it", 422);

export async function add({
  key,
  ...data
}: z.output<typeof webhookSchema>): Promise<Result<TWebhook>> {
  if (!canKeepSecrets()) return CANNOT_KEEP();
  if ((await prisma.webhook.count()) >= WEBHOOKS_MAX) {
    return fail(`${WEBHOOKS_MAX} webhooks is the most there can be`, 422);
  }
  const row = await prisma.webhook.create({
    data: { id: ulid(), ...data, ...keyChange(key, data.url) },
  });
  forget();
  await Activity.note("webhook_added", { about: placeOf(row.url) });
  return ok(view(row));
}

export async function change(
  id: string,
  { key, ...data }: z.output<typeof webhookSchema>
): Promise<Result<TWebhook>> {
  const before = await prisma.webhook.findUnique({ where: { id } });
  if (!before) return NOT_FOUND();
  const row = await prisma.webhook.update({
    where: { id },
    data: {
      ...data,
      ...keyChange(key, data.url, before),
      ...(data.url === before.url ? {} : { problem: null }),
    },
  });
  await settle(row);
  await Activity.note("webhook_changed", { about: placeOf(row.url) });
  return ok(view(row));
}

export async function turn(id: string, isOn: boolean): Promise<Result<null>> {
  const { count } = await prisma.webhook.updateMany({
    where: { id },
    data: { isOn, problem: null },
  });
  if (count === 0) return NOT_FOUND();
  await settle({ id, isOn });
  return ok(null);
}

/** Turned off, what was on its way is not wanted any more. */
async function settle({ id, isOn }: { id: string; isOn: boolean }) {
  forget();
  if (isOn) return;
  await prisma.webhookDelivery.updateMany({
    where: { webhookId: id, state: "waiting" },
    data: { state: "failed", nextAt: null, problem: "It was turned off" },
  });
}

export async function remove(id: string): Promise<Result<null>> {
  const row = await prisma.webhook.findUnique({ where: { id } });
  if (!row) return NOT_FOUND();
  await prisma.webhook.deleteMany({ where: { id } });
  forget();
  await Activity.note("webhook_removed", { about: placeOf(row.url) });
  return ok(null);
}

// --- What happened -------------------------------------------------------------------------

const CACHE_MS = 15_000;
type TWants = { id: string; events: string[] }[];
let cache: { at: number; wants: Promise<TWants> } | null = null;

/** Asked at every message, so it is remembered for a moment. */
function subscribed(): Promise<TWants> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.wants;
  const wants = prisma.webhook.findMany({
    where: { isOn: true },
    select: { id: true, events: true },
  });
  cache = { at: Date.now(), wants };
  // Not remembered when it did not come.
  wants.catch(() => {
    cache = null;
  });
  return wants;
}
export function forget() {
  cache = null;
}

/** Whether anyone wants to hear of it: spares looking up what nobody asked for. */
export async function wants(event: TWebhookEvent): Promise<boolean> {
  try {
    return (await subscribed()).some(({ events }) => events.includes(event));
  } catch {
    return false;
  }
}

/** An import brings a thousand contacts at once: the database has other work too. */
const LOOKING_AT_ONCE = 2;
let looking = 0;
const queue: (() => void)[] = [];
async function inTurn<T>(run: () => Promise<T>): Promise<T> {
  if (looking >= LOOKING_AT_ONCE) {
    await new Promise<void>((go) => queue.push(go));
  } else looking++;
  try {
    return await run();
  } finally {
    // Whoever is next takes this place.
    const next = queue.shift();
    if (next) next();
    else looking--;
  }
}

/** Those being written down now: a test waits for them, and so does the end. */
const writing = new Set<Promise<void>>();

/**
 * Something happened. `about` is looked up only when someone wants it, and null
 * leaves it out. Nobody has to wait for this, and it never throws.
 */
export function tell(
  event: TWebhookEvent,
  by: Shapes.TBy,
  about: () => Promise<Record<string, unknown> | null>
): void {
  const at = new Date();
  const work = (async () => {
    const to = (await subscribed()).filter(({ events }) =>
      events.includes(event)
    );
    if (to.length === 0) return;
    await inTurn(async () => {
      const data = await about();
      if (data) await write(to, event, { at, by, data });
    });
  })().catch((error) =>
    log.error("A webhook was not told of something", { event, error })
  );
  writing.add(work);
  void work.finally(() => writing.delete(work));
}

async function write(
  to: { id: string }[],
  event: TWebhookEvent | typeof TEST_EVENT,
  what: { at: Date; by: Shapes.TBy; data: Record<string, unknown> }
): Promise<void> {
  const eventId = `evt_${ulid()}`;
  const body = JSON.stringify({
    id: eventId,
    type: event,
    at: what.at.toISOString(),
    by: await Shapes.doer(what.by),
    data: what.data,
  } satisfies TOpenEvent);
  await prisma.webhookDelivery.createMany({
    data: to.map(({ id }) => ({
      id: nextId(),
      webhookId: id,
      eventId,
      event,
      at: what.at,
      body,
    })),
  });
  await deliver();
}

// --- Getting it there ---------------------------------------------------------------------

const isDue = () => ({
  state: "waiting",
  nextAt: { lte: new Date() },
  webhook: { isOn: true },
});
/** One for each webhook, so that a slow one holds up nobody else. */
const runs = new Map<string, Promise<void>>();
let stopping = false;

/** Starts sending all that is due. */
export async function deliver(): Promise<void> {
  if (stopping) return;
  const due = await prisma.webhookDelivery.groupBy({
    by: ["webhookId"],
    where: isDue(),
  });
  for (const { webhookId } of due) {
    if (runs.has(webhookId)) continue;
    const run = drain(webhookId)
      .catch((error) => log.error("A webhook was not sent", { error }))
      .finally(() => runs.delete(webhookId));
    runs.set(webhookId, run);
  }
}

async function drain(webhookId: string): Promise<void> {
  while (!stopping) {
    const webhook = await prisma.webhook.findUnique({
      where: { id: webhookId },
    });
    if (!webhook?.isOn) return;
    const due = await prisma.webhookDelivery.findMany({
      where: { ...isDue(), webhookId },
      orderBy: { id: "asc" },
      take: TOGETHER,
    });
    if (due.length === 0) return;
    const arrived = await Promise.all(due.map((one) => send(webhook, one)));
    if (arrived.includes(true)) continue;
    // It is down: the others wait with these, instead of failing one by one.
    await prisma.webhookDelivery.updateMany({
      where: { ...isDue(), webhookId },
      data: { nextAt: new Date(Date.now() + about(REST_MS)) },
    });
    return;
  }
}

/** Some time later or sooner, so that not everyone comes back at once. */
const about = (ms: number) => ms * (0.9 + Math.random() * 0.2);

/** Resolves to whether it arrived. */
async function send(webhook: Webhook, one: WebhookDelivery): Promise<boolean> {
  const attempts = one.attempts + 1;
  let status: number | null = null;
  let problem: string | null = null;
  try {
    const answer = await post(targetOf(webhook), {
      id: one.eventId,
      body: one.body,
      timeoutMs: TIMEOUT_MS,
    });
    status = answer.status;
    problem = whyRefused(answer);
  } catch (error) {
    if (error instanceof ServiceError) status = error.status;
    problem = error instanceof Error ? error.message : "It failed";
  }
  // "Gone": it asks for nothing more to be sent there.
  const isGone = status === 410;
  const wait =
    one.event === TEST_EVENT || isGone ? undefined : WAITS_MS[attempts - 1];
  const state: TDeliveryState =
    problem === null ? "done" : wait === undefined ? "failed" : "waiting";
  // Thrown away meanwhile, there is nothing to write it on.
  await prisma.webhookDelivery.updateMany({
    where: { id: one.id },
    data: {
      attempts,
      status,
      problem,
      state,
      nextAt:
        state === "waiting"
          ? new Date(Date.now() + about(wait as number))
          : null,
    },
  });
  if (problem !== webhook.problem || isGone) {
    await prisma.webhook.updateMany({
      where: { id: webhook.id },
      data: { problem, ...(isGone ? { isOn: false } : {}) },
    });
  }
  if (isGone) await settle({ id: webhook.id, isOn: false });
  return problem === null;
}

const RECENT = 50;
const deliveryView = (row: WebhookDelivery): TDelivery => ({
  id: row.id,
  event: row.event as TDelivery["event"],
  at: row.at.toISOString(),
  state: row.state as TDeliveryState,
  attempts: row.attempts,
  status: row.status,
  problem: row.problem,
  nextAt: row.nextAt?.toISOString() ?? null,
  body: row.body,
});

/** The last ones, the newest first. */
export async function deliveries(id: string): Promise<Result<TDelivery[]>> {
  const rows = await prisma.webhookDelivery.findMany({
    where: { webhookId: id },
    orderBy: { id: "desc" },
    take: RECENT,
  });
  return ok(rows.map(deliveryView));
}

/** Now, whether it had arrived or not. What comes of it is said at once. */
export async function again(id: string): Promise<Result<TDelivery>> {
  const row = await prisma.webhookDelivery.findUnique({
    where: { id },
    include: { webhook: true },
  });
  if (!row) return NOT_FOUND();
  const { webhook, ...one } = row;
  await send(webhook, one);
  const now = await prisma.webhookDelivery.findUnique({ where: { id } });
  return now ? ok(deliveryView(now)) : NOT_FOUND();
}

/** Something to see that it arrives, also while it is off. */
export async function test(id: string): Promise<Result<TDelivery>> {
  const webhook = await prisma.webhook.findUnique({ where: { id } });
  if (!webhook) return NOT_FOUND();
  const eventId = `evt_${ulid()}`;
  const at = new Date();
  const { id: delivery } = await prisma.webhookDelivery.create({
    data: {
      id: nextId(),
      webhookId: id,
      eventId,
      event: TEST_EVENT,
      at,
      // Not for the round that sends what is due: it is sent right here.
      nextAt: null,
      body: JSON.stringify({
        id: eventId,
        type: TEST_EVENT,
        at: at.toISOString(),
        by: { type: "team", name: null },
        data: { hello: "It arrives." },
      } satisfies TOpenEvent),
    },
  });
  return again(delivery);
}

// --- Keeping it going ------------------------------------------------------------------------

let timer: ReturnType<typeof setInterval> | null = null;
let cleaning: ReturnType<typeof setInterval> | null = null;

export const prune = (now = Date.now()) =>
  prisma.webhookDelivery.deleteMany({
    where: { at: { lt: new Date(now - KEPT_MS) } },
  });

export function schedule() {
  const clean = () =>
    void prune().catch((error) =>
      log.error("Old webhook deliveries were not cleared", { error })
    );
  clean();
  timer = setInterval(
    () =>
      void deliver().catch((error) =>
        log.error("Webhooks were not sent", { error })
      ),
    EVERY_MS
  );
  cleaning = setInterval(clean, 6 * 60 * MINUTE);
  timer.unref();
  cleaning.unref();
}

/** What is being sent arrives; the rest is sent after the next start. */
export async function stop() {
  stopping = true;
  if (timer) clearInterval(timer);
  if (cleaning) clearInterval(cleaning);
  await Promise.allSettled([...writing, ...runs.values()]);
}

/** For tests: all that happened was told. */
export async function settled() {
  while (writing.size + runs.size > 0) {
    await Promise.allSettled([...writing, ...runs.values()]);
  }
}

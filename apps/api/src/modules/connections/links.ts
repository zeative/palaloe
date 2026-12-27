import type { TLink } from "@palaloe/contracts";
import { ulid } from "ulid";
import { fail, ok, type Result } from "$lib/result";
import { accountOf, accountsOf } from "$pkg/connections";
import { log, requestContext } from "$pkg/logger";
import * as Web from "$pkg/whatsapp-web";
import * as Connections from "./service";

/**
 * Linking a WhatsApp number the way WhatsApp Web is: the page shows a QR code
 * (or a code to type), the phone says yes, and the number is a connection like
 * any other. Links under way are kept in memory; one nobody finishes is
 * forgotten.
 */

const LIFETIME_MS = 10 * 60_000;
const MAX_OPEN = 5;

type TOpen = {
  id: string;
  code: string | null;
  qr: { image: string; until: number } | null;
  connection: string | null;
  finishing: Promise<string> | null;
  /** Who began it: the phone says yes on its own. */
  by: { id: string; name: string } | null;
  forget: ReturnType<typeof setTimeout>;
};
const open = new Map<string, TOpen>();
const waiting = () => [...open.values()].filter((link) => !link.connection);

const view = (link: TOpen): TLink => ({
  id: link.id,
  state: link.connection ? "linked" : "waiting",
  qr: link.connection ? null : (link.qr?.image ?? null),
  code: link.connection ? null : link.code,
  connection: link.connection,
});

const NOT_FOUND = () => fail("This link has run out. Start again.", 404);
const failed = (error: unknown) => {
  log.error("Linking a WhatsApp number failed", { error });
  return fail(
    error instanceof Web.WhatsappWebError
      ? error.message
      : "WhatsApp could not be reached from this server",
    503
  );
};

export async function start(phone?: string): Promise<Result<TLink>> {
  if (!Web.isAvailable()) {
    return fail("This server cannot link a number by QR code", 422);
  }
  if (waiting().length >= MAX_OPEN) {
    return fail("Finish linking the other numbers first", 429);
  }
  const id = `line_${ulid().toLowerCase()}`;
  const link: TOpen = {
    id,
    code: null,
    qr: null,
    connection: null,
    finishing: null,
    by: requestContext.getStore()?.who ?? null,
    forget: setTimeout(() => void cancel(id), LIFETIME_MS),
  };
  link.forget.unref();
  open.set(id, link);
  try {
    await Web.addDevice(id);
    if (phone) link.code = await Web.pairCode(id, phone);
    else await refresh(link);
    return ok(view(link));
  } catch (error) {
    await cancel(id);
    return failed(error);
  }
}

async function refresh(link: TOpen) {
  // The last seconds are not enough to get a phone out.
  if (link.qr && link.qr.until - Date.now() > 3_000) return;
  const { image, seconds } = await Web.qrCode(link.id);
  link.qr = { image, until: Date.now() + seconds * 1000 };
}

export async function get(id: string): Promise<Result<TLink>> {
  const link = open.get(id);
  if (!link) return NOT_FOUND();
  try {
    if (!link.connection) {
      const phone = await Web.linkedAs(id);
      if (phone) await finish(id, phone);
      else if (!link.code) await refresh(link);
    }
    return ok(view(link));
  } catch (error) {
    return failed(error);
  }
}

/** The phone said yes. Told by the engine, or found by asking: whichever first. */
export async function finish(id: string, phone: string): Promise<void> {
  const link = open.get(id);
  if (!link || link.connection) return;
  link.finishing ??= keep(id, phone).finally(() => {
    link.finishing = null;
  });
  const connection = await link.finishing;
  // Whoever else was waiting for it came first.
  if (link.connection) return;
  link.connection = connection;
  await Connections.noteAccount(
    "account_connected",
    link.connection,
    accountOf("whatsapp-web", phone)?.displayName,
    link.by
  );
}

async function keep(deviceId: string, phone: string): Promise<string> {
  const before = accountOf("whatsapp-web", phone);
  const displayName =
    (await Web.displayNames().catch(() => null))?.get(deviceId) ??
    before?.displayName ??
    undefined;
  const id = `whatsapp-web:${phone}`;
  await Connections.keep(id, {
    keys: { deviceId, phone, displayName },
    name: displayName ?? null,
  });
  await Connections.apply();
  // Linked before: that session is of no use any more.
  if (before && before.deviceId !== deviceId) {
    Web.unlink(before.deviceId).catch(() => undefined);
  }
  log.info("A WhatsApp number was linked");
  if (!displayName) for (const ms of NAME_COMES_MS) later(ms);
  return id;
}

/** WhatsApp sends the name on the account some seconds after the yes. */
const NAME_COMES_MS = [5_000, 20_000, 60_000];
const NAMES_EVERY_MS = 12 * 60 * 60_000;
const timers = new Set<ReturnType<typeof setTimeout>>();

function later(ms: number) {
  const timer = setTimeout(() => {
    timers.delete(timer);
    learnNames().catch((error) =>
      log.warn("The names of the numbers were not asked for", { error })
    );
  }, ms);
  timer.unref();
  timers.add(timer);
}

/** Calls each linked number what its phone does now: people rename theirs. */
export async function learnNames(): Promise<void> {
  const accounts = accountsOf("whatsapp-web");
  if (accounts.length === 0 || !Web.isAvailable()) return;
  const names = await Web.displayNames();
  let isNew = false;
  for (const { account, keys } of accounts) {
    const displayName = names.get(keys.deviceId);
    if (!displayName || displayName === keys.displayName) continue;
    await Connections.rename(`whatsapp-web:${account}`, {
      ...keys,
      displayName,
    });
    isNew = true;
  }
  if (isNew) await Connections.apply();
}

/** Soon after a start, once the engine is up, and now and then. */
export function scheduleNames() {
  for (const ms of [20_000, 90_000]) later(ms);
  const timer = setInterval(() => later(0), NAMES_EVERY_MS);
  timer.unref();
  timers.add(timer);
}
export function stopNames() {
  for (const timer of timers) clearTimeout(timer);
  timers.clear();
}

/** Closed before the phone said yes, or done with. */
export async function cancel(id: string): Promise<Result<null>> {
  const link = open.get(id);
  if (!link) return ok(null);
  clearTimeout(link.forget);
  open.delete(id);
  if (!link.connection && !link.finishing) {
    await Web.unlink(id).catch(() => undefined);
  }
  await stopIfIdle();
  return ok(null);
}

/** The engine runs for linked numbers only. */
export async function stopIfIdle() {
  if (waiting().length === 0 && accountsOf("whatsapp-web").length === 0) {
    await Web.stop();
  }
}

Connections.whenUnlinked(() => void stopIfIdle());

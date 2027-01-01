import {
  apiUrl,
  CONNECTION_FIELDS,
  CONNECTIONS,
  type connectSchema,
  hasAccounts,
  isConnection,
  type TConnection,
  type TConnectionField,
  type TConnections,
  type TConnectionView,
  type TConnectResult,
  type TFieldError,
  type TMailTrust,
} from "@palaloe/contracts";
import type { z } from "zod";
import type { Connection } from "$generated/prisma/client/client";
import { isReachable } from "$lib/reachable";
import { fail, ok, type Result } from "$lib/result";
import * as Activity from "$modules/activity/service";
import { syncChannels } from "$modules/crm/channel.service";
import * as Realtime from "$modules/crm/realtime";
import { apiAddress } from "$pkg/address";
import {
  accountOf,
  accountsOf,
  connectionId,
  keysOf,
  metaVerifyToken,
  parseConnectionId,
  sourceOf,
  stateOf,
  usePasted,
} from "$pkg/connections";
import * as Discord from "$pkg/discord";
import { log } from "$pkg/logger";
import { trustOf } from "$pkg/mailbox/trust";
import { MetaApiError } from "$pkg/meta";
import * as Meta from "$pkg/meta/setup";
import { prisma } from "$pkg/prisma";
import { canKeepSecrets, decrypt, encrypt } from "$pkg/secrets";
import * as Threads from "$pkg/threads";
import * as WhatsappWeb from "$pkg/whatsapp-web";
import {
  CHECKS,
  listenOrSay,
  Refused,
  type TCheck,
  type TPassed,
} from "./checks";

/**
 * The keys the owner pastes in the app. Each set is checked with its service,
 * stored encrypted, and handed to $pkg/connections, where everything that
 * calls a service reads it: nothing restarts.
 */

const NOT_FOUND = () => fail("There is no such connection", 404);
const UNREADABLE = "The stored keys can no longer be read. Paste them again.";

const fieldsOf = (service: TConnection) =>
  CONNECTION_FIELDS[service] as Record<string, TConnectionField>;

type TKeys = Record<string, string | undefined>;

// --- From the database to the running server ------------------------------

/** Rows whose keys no longer open, kept apart: they count as not connected. */
let unreadable: { id: string; name: string | null }[] = [];

/** Reads every stored set. Runs before the server takes its first request. */
export async function load(): Promise<void> {
  const lost: typeof unreadable = [];
  const next: [string, unknown][] = [];
  for (const row of await prisma.connection.findMany({
    orderBy: { createdAt: "asc" },
  })) {
    const { service, account } = parseConnectionId(row.id);
    if (!isConnection(service)) continue;
    try {
      const keys = JSON.parse(decrypt(row.encryptedKeys));
      const id = connectionId(service, keys);
      // From before a service could have several accounts.
      if (account === null && id !== row.id) {
        await prisma.connection.update({
          where: { id: row.id },
          data: { id },
        });
      }
      const { name, expiresAt, problem, stopped, heardAt } = row;
      const heard = heardAt !== null;
      const state = { name, expiresAt, problem, stopped, heard };
      next.push([id, { keys, state }]);
    } catch {
      log.error("Stored keys can no longer be read", { connection: service });
      lost.push({ id: row.id, name: row.name });
    }
  }
  unreadable = lost;
  usePasted(new Map(next) as Parameters<typeof usePasted>[0]);
}

/** Everything that follows from a change of keys. */
export async function apply() {
  await load();
  await syncChannels();
  tellInboxes();
}

/** Open inboxes show at once what still works. No platform's own business. */
const tellInboxes = () => Realtime.publish("WHATSAPP", "channels_changed", {});

// --- What the owner sees ----------------------------------------------------

function view(
  id: string,
  service: TConnection,
  source: TConnectionView["source"],
  keys: TKeys
): TConnectionView {
  const state = stateOf(id);
  const values: Record<string, string> = {};
  const hints: Record<string, string> = {};
  for (const [name, field] of Object.entries(fieldsOf(service))) {
    const value = keys[name];
    if (!value) continue;
    if (field.secret) hints[name] = value.slice(-4);
    else values[name] = value;
  }
  return {
    id,
    service,
    on: source !== null,
    source,
    name: state?.name ?? keys.displayName ?? keys.username ?? null,
    values,
    hints,
    expiresAt: state?.expiresAt?.toISOString() ?? null,
    problem: state?.problem ?? null,
    heard: state?.heard ?? false,
    inviteUrl:
      service === "discord" && keys.appId
        ? Discord.inviteUrl(keys.appId)
        : null,
  };
}

const webhookUrl = () => {
  const base = apiAddress();
  return base && `${base}${apiUrl.crm.metaWebhook}`;
};

export function current(): TConnections {
  const entries = CONNECTIONS.flatMap((service): TConnectionView[] =>
    hasAccounts(service)
      ? accountsOf(service).map((one) =>
          view(one.id, service, one.source, one.keys as TKeys)
        )
      : [view(service, service, sourceOf(service), keysOf(service) ?? {})]
  );
  for (const { id, name } of unreadable) {
    const service = parseConnectionId(id).service as TConnection;
    const shown = entries.find((entry) => entry.id === id);
    if (shown) shown.problem ??= UNREADABLE;
    else {
      const lost = view(id, service, null, {});
      entries.push({ ...lost, name, problem: UNREADABLE });
    }
  }
  return {
    entries,
    canLink: WhatsappWeb.isAvailable(),
    metaWebhook: { url: webhookUrl(), verifyToken: metaVerifyToken() },
    canKeep: canKeepSecrets(),
  };
}

export const list = (): Result<TConnections> => ok(current());

/** The keys behind one connection, wherever they are. */
function keysAt(id: string): TKeys | null {
  const { service, account } = parseConnectionId(id);
  if (!isConnection(service)) return null;
  if (hasAccounts(service)) {
    return account ? (accountOf(service, account) as TKeys | null) : null;
  }
  return keysOf(service) as TKeys | null;
}

// --- Changing one -----------------------------------------------------------

/**
 * Services whose address the owner types. Their stored secret goes only where
 * it was meant to go: with a new address it has to be typed again, or anyone
 * at this screen could have it sent to a server of theirs.
 */
const ADDRESS: Partial<Record<TConnection, string[]>> = {
  store: ["url"],
  storage: ["endpoint"],
  email: ["host"],
  // Its servers are found by the address when none are named.
  mailbox: ["address", "imap", "smtp"],
};

/** What an account on the same app still has to say for itself. */
const ITS_OWN: Partial<Record<TConnection, string[]>> = {
  whatsapp: ["phoneNumberId"],
  instagram: ["accessToken"],
  // Its token is the one Page's it has: another is on another token.
  facebook: ["accessToken"],
};

/** What was sent over what is stored, checked field by field. */
function merge(
  id: TConnection,
  sent: Record<string, string>,
  stored: TKeys
): { values: Record<string, string>; errors: TFieldError[] } {
  const fields = fieldsOf(id);
  const errors: TFieldError[] = Object.keys(sent)
    .filter((name) => !(name in fields))
    .map((field) => ({ field, message: "This field is not accepted" }));
  const same = (a = "", b = "") =>
    a.trim().replace(/\/+$/, "") === b.trim().replace(/\/+$/, "");
  const moved = (ADDRESS[id] ?? []).some(
    (at) => sent[at] !== undefined && !same(sent[at], stored[at])
  );

  const values: Record<string, string> = {};
  for (const [name, field] of Object.entries(fields)) {
    const typed = sent[name];
    if (typed === undefined || (field.secret && !typed.trim())) {
      const kept = field.secret && moved ? undefined : stored[name];
      if (kept) values[name] = kept;
      else if (!field.optional || (id === "mailbox" && moved && stored[name])) {
        errors.push({
          field: name,
          message:
            moved && stored[name]
              ? "Paste it again for the new address"
              : "Fill this in",
        });
      }
      continue;
    }
    if (!typed.trim()) {
      if (!field.optional)
        errors.push({ field: name, message: "Fill this in" });
      continue;
    }
    const parsed = field.schema.safeParse(typed);
    if (parsed.success) values[name] = parsed.data;
    else {
      errors.push({
        field: name,
        message: parsed.error.issues[0]?.message ?? "Check this",
      });
    }
  }
  return { values, errors };
}

export async function connect(
  service: string,
  { values: sent, account: changing, like }: z.output<typeof connectSchema>,
  email: string
): Promise<Result<TConnectResult>> {
  if (!isConnection(service)) return NOT_FOUND();
  if (!canKeepSecrets()) {
    return fail(
      "This server cannot keep a key safely yet. Set SECRETS_KEY on it.",
      422
    );
  }
  const at = hasAccounts(service) ? changing : service;
  const before = at ? keysAt(at) : null;
  const account = at ? parseConnectionId(at).account : null;
  if (changing && parseConnectionId(changing).service !== service) {
    return NOT_FOUND();
  }
  let stored = before ?? {};
  if (!at && like) {
    if (parseConnectionId(like).service !== service) return NOT_FOUND();
    const own = ITS_OWN[service] ?? [];
    stored = Object.fromEntries(
      Object.entries(keysAt(like) ?? {}).filter(([name]) => !own.includes(name))
    );
  }
  const { values, errors } = merge(service, sent, stored);
  if (errors[0]) return fail(errors[0].message, 400, errors);

  // Each check knows its own fields; `merge` made sure they are the right ones.
  const check = CHECKS[service] as TCheck<TConnection>;
  let passed: TPassed<TConnection>;
  try {
    const answer = await check(values, {
      email,
      account,
      taken: hasAccounts(service)
        ? accountsOf(service).map((one) => one.account)
        : [],
    });
    if ("ask" in answer) {
      return ok({ connections: current(), ask: answer.ask, id: null });
    }
    passed = answer;
  } catch (error) {
    if (!(error instanceof Refused)) throw error;
    log.warn("A connection was not made", {
      connection: service,
      field: error.field,
    });
    return fail(
      error.message,
      422,
      error.field ? [{ field: error.field, message: error.message }] : []
    );
  }

  const id = connectionId(service, passed.keys);
  await keep(id, passed, before?.accessToken);
  // Keys that could no longer be read are replaced, whatever they were for.
  if (changing && changing !== id) {
    await prisma.connection.deleteMany({ where: { id: changing } });
  }
  await apply();
  log.info("A connection was made", { connection: service });
  await noteAccount("account_connected", id, passed.name);
  await deliverHere(id);
  return ok({ connections: current(), ask: null, id });
}

const NAMES: Record<TConnection, string> = {
  whatsapp: "WhatsApp",
  "whatsapp-web": "WhatsApp",
  instagram: "Instagram",
  facebook: "Facebook",
  threads: "Threads",
  discord: "Discord",
  mailbox: "Email",
  shopee: "Shopee",
  tiktok: "TikTok",
  "tiktok-shop": "TikTok Shop",
  store: "Your store",
  storage: "File storage",
  email: "Mail server",
};
/** Writes down whose keys came or went: "Toko Kopi, on Instagram". */
export async function noteAccount(
  kind: "account_connected" | "account_disconnected",
  id: string,
  name: string | null | undefined,
  who?: { id: string; name: string } | null
) {
  const { service, account } = parseConnectionId(id);
  if (!isConnection(service)) return;
  const about = name || account;
  await Activity.note(kind, {
    about: about || NAMES[service],
    note: about ? NAMES[service] : null,
    who,
  });
}

/** Whether mail in the name of a connected mailbox is taken for real. */
export async function mailTrust(address: string): Promise<Result<TMailTrust>> {
  const mailbox = accountOf("mailbox", address);
  if (!mailbox) return fail("This is not connected", 404);
  return ok(await trustOf(mailbox));
}

/** Stores one set of keys, new or changed. */
export async function keep(
  id: string,
  passed: TPassed<TConnection>,
  tokenBefore?: string
) {
  const data = {
    encryptedKeys: encrypt(JSON.stringify(passed.keys)),
    name: passed.name,
    expiresAt: passed.expiresAt ?? null,
    problem: passed.problem ?? null,
    stopped: false,
    ...((passed.keys as TKeys).accessToken === tokenBefore
      ? {}
      : { tokenAt: new Date() }),
  };
  await prisma.connection.upsert({
    where: { id },
    create: { id, ...data },
    update: data,
  });
}

/** The same account by another name; whatever else is known of it stays. */
export async function rename(id: string, keys: TKeys) {
  await prisma.connection.updateMany({
    where: { id },
    data: {
      encryptedKeys: encrypt(JSON.stringify(keys)),
      name: keys.displayName ?? null,
    },
  });
}

/**
 * Points Meta's webhook here, so nobody has to fill in its form. An app whose
 * messages already go somewhere else is left alone: that may be a system
 * someone relies on, and there is one address per app. Whatever stops it, the
 * keys are kept, and the owner is shown the form, which is all there is for an
 * app with Instagram Login.
 */
export async function deliverHere(id: string, before: string | null = null) {
  const { service } = parseConnectionId(id);
  if (
    service !== "whatsapp" &&
    service !== "instagram" &&
    service !== "facebook"
  ) {
    return;
  }
  const { appId, appSecret, login } = keysAt(id) ?? {};
  if (service === "instagram" && !login) return;
  const url = webhookUrl();
  const verifyToken = metaVerifyToken();
  if (!appId || !appSecret || !url || !verifyToken) return;
  if (!isReachable(apiAddress())) return;
  let problem: string | null = null;
  try {
    const now = await Meta.callbackOf(service, appId, appSecret);
    if (now && now.url !== url && now.url !== before) {
      problem = `This app's messages go to ${new URL(now.url).host}. Change its webhook to get them here.`;
    } else {
      const isWhole = Meta.EVENTS[service].fields.every((field) =>
        now?.fields.includes(field)
      );
      if (now?.url !== url || !isWhole) {
        await Meta.setCallback(service, appId, appSecret, { url, verifyToken });
      }
      await heardFrom([id]);
      await listenAgain(id);
      return;
    }
  } catch (error) {
    log.warn("Meta's webhook has to be set by hand", { service, error });
  }
  await prisma.connection.updateMany({
    where: { id },
    // What else is wrong with an Instagram account stays so.
    data: {
      heardAt: null,
      ...(problem || service !== "instagram" ? { problem } : {}),
    },
  });
  await load();
}

/** What an Instagram account lacked was its webhook, and that is there now. */
async function listenAgain(id: string) {
  const { service, account } = parseConnectionId(id);
  if (service !== "instagram" || !account) return;
  const state = stateOf(id);
  if (!state?.problem || state.stopped) return;
  const keys = accountOf("instagram", account);
  if (keys && (await listenOrSay(keys)) === null) await noteProblem(id, null);
}

/**
 * This install is reached at another address now, and Meta is told. The form of
 * an app with Instagram Login can only be filled in by hand, so those accounts
 * ask for that again.
 */
export async function moved(baseBefore: string | null): Promise<void> {
  const url = webhookUrl();
  const before = baseBefore && `${baseBefore}${apiUrl.crm.metaWebhook}`;
  if (!url || url === before || !isReachable(url)) return;
  const instagram = accountsOf("instagram");
  const told = instagram.filter(({ keys }) => keys.login);
  for (const { id, source } of [
    ...accountsOf("whatsapp"),
    ...accountsOf("facebook"),
    ...told,
  ]) {
    if (source === "app") await deliverHere(id, before);
  }
  if (before) {
    const others = instagram.filter(({ keys }) => !keys.login);
    await prisma.connection.updateMany({
      where: { id: { in: others.map(({ id }) => id) } },
      data: { heardAt: null },
    });
  }
  await load();
  tellInboxes();
}

export async function disconnect(id: string): Promise<Result<TConnections>> {
  const { service, account } = parseConnectionId(id);
  if (!isConnection(service)) return NOT_FOUND();
  const { count } = await prisma.connection.deleteMany({ where: { id } });
  if (count === 0) {
    return keysAt(id)
      ? fail("These keys are set on the server. Remove them there.", 409)
      : fail("This is not connected", 404);
  }
  const keys = keysAt(id);
  await noteAccount("account_disconnected", id, stateOf(id)?.name);
  await apply();
  // Out of courtesy to WhatsApp, which would keep trying: nobody waits for it.
  if (service === "whatsapp" && keys?.accountId && keys.accessToken) {
    const others = accountsOf("whatsapp");
    // Numbers of one WhatsApp account share its events.
    if (!others.some((one) => one.keys.accountId === keys.accountId)) {
      Meta.stopListeningToWhatsapp(keys.accountId, keys.accessToken).catch(
        () => undefined
      );
    }
  }
  if (service === "facebook" && keys?.pageId && keys.accessToken) {
    Meta.stopListeningToPage(keys.pageId, keys.accessToken).catch(
      () => undefined
    );
  }
  if (service === "whatsapp-web" && account && keys?.deviceId) {
    WhatsappWeb.unlink(keys.deviceId)
      .catch((error) =>
        log.warn("A linked number was not signed out", { error })
      )
      .finally(() => onUnlinked());
  }
  log.info("A connection was taken out", { connection: service });
  return ok(current());
}

/** Set by links.ts, which knows whether the engine is still needed. */
let onUnlinked: () => void = () => undefined;
export function whenUnlinked(run: () => void) {
  onUnlinked = run;
}

/** What is wrong with a linked number now, or that nothing is any more. */
export async function noteProblem(
  id: string,
  problem: string | null,
  stopped = problem !== null
) {
  const state = stateOf(id);
  if (!state || (state.problem === problem && state.stopped === stopped)) {
    return;
  }
  const data = { problem, stopped };
  await prisma.connection.updateMany({ where: { id }, data });
  await load();
  tellInboxes();
}

// --- While it runs ----------------------------------------------------------

/** Meta knows this address: it came by, or was told and agreed. Kept once. */
export async function heardFrom(ids: string[]) {
  const first = ids.filter((id) => stateOf(id)?.heard === false);
  if (first.length === 0) return;
  const heardAt = new Date();
  await prisma.connection.updateMany({
    where: { id: { in: first }, heardAt: null },
    data: { heardAt },
  });
  // All that can be wrong with a WhatsApp number or a Page is where its messages go.
  await prisma.connection.updateMany({
    where: {
      OR: ["whatsapp:", "facebook:"].map((startsWith) => ({
        id: { startsWith },
      })),
      heardAt,
    },
    data: { problem: null },
  });
  await load();
  // Meta is at the door: it is not kept waiting for a question back.
  for (const id of first) {
    void listenAgain(id).catch((error) =>
      log.warn("An Instagram account was not tried again", { error })
    );
  }
}

/** Someone filled in Meta's webhook form, for one of the accounts that wait. */
export const metaCameBy = () =>
  heardFrom(
    [
      ...accountsOf("whatsapp"),
      ...accountsOf("instagram"),
      ...accountsOf("facebook"),
    ].map(({ id }) => id)
  );

const DAY = 24 * 60 * 60_000;
/** Renewed well ahead, so a week without internet does not lose the account. */
const RENEW_BEFORE = 30 * DAY;
const RENEW_TICK = 6 * 60 * 60_000;

const isDue = (row: Pick<Connection, "expiresAt" | "tokenAt">) =>
  // Meta only renews a token that is at least a day old. When a pasted one
  // ends is not said until it has been renewed once.
  Date.now() - row.tokenAt.getTime() > DAY &&
  (row.expiresAt === null ||
    row.expiresAt.getTime() - Date.now() < RENEW_BEFORE);

/**
 * Tokens of Instagram Login and of Threads last 60 days. Those pasted in the app are
 * kept alive.
 */
const RENEWED = {
  instagram: Meta.renewInstagramToken,
  threads: Threads.renew,
};
export async function renewTokens(): Promise<void> {
  const rows = await prisma.connection.findMany({
    where: {
      OR: Object.keys(RENEWED).map((service) => ({
        id: { startsWith: `${service}:` },
      })),
    },
  });
  for (const row of rows.filter(isDue)) await renew(row);
}

async function renew(row: Connection) {
  const service = parseConnectionId(row.id).service as keyof typeof RENEWED;
  const keys = keysAt(row.id);
  // The Unified login's last as long as its configuration at Meta says.
  if (!keys?.accessToken || keys.login) return;
  // Unless the owner pasted another one meanwhile.
  const where = { id: row.id, encryptedKeys: row.encryptedKeys };
  try {
    const { token, expiresAt } = await RENEWED[service](keys.accessToken);
    await prisma.connection.updateMany({
      where,
      data: {
        encryptedKeys: encrypt(JSON.stringify({ ...keys, accessToken: token })),
        expiresAt,
        tokenAt: new Date(),
      },
    });
    log.info("A token was renewed", { service, until: expiresAt });
  } catch (error) {
    log.error("A token was not renewed", { service, error });
    // Anything else, such as no internet, is tried again on the next round.
    if (!(error instanceof MetaApiError) || error.code !== 190) return;
    await prisma.connection.updateMany({
      where,
      data: {
        problem: `${NAMES[service]} no longer takes this token. Paste a new one.`,
        stopped: true,
      },
    });
  }
  await load();
}

let timer: ReturnType<typeof setInterval> | null = null;

export function scheduleRenewals() {
  const run = () =>
    void renewTokens().catch((error) =>
      log.error("The renewal round failed", { error })
    );
  run();
  timer = setInterval(run, RENEW_TICK);
  timer.unref();
}

export function stopRenewals() {
  if (timer) clearInterval(timer);
  timer = null;
}

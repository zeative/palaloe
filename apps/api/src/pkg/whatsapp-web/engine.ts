import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { apiUrl } from "@palaloe/contracts";
import { Client } from "pg";
import { env } from "$pkg/config";
import { installName } from "$pkg/install";
import { log } from "$pkg/logger";
import { prisma } from "$pkg/prisma";

/**
 * The program that speaks WhatsApp Web's protocol for numbers linked by their
 * QR code: GOWA (github.com/aldinokemal/go-whatsapp-web-multidevice, MIT), on
 * whatsmeow. A small separate process rather than a library, because it needs a
 * fraction of the memory, and because it can fall over without taking the API
 * along.
 *
 * It runs only while a number is linked or being linked. It listens on this
 * machine alone, behind a password made up at each start, and keeps its
 * sessions in our database, in a schema of its own.
 */

const SCHEMA = "whatsapp_web";
const START_TIMEOUT_MS = 20_000;
const MAX_BACKOFF_MS = 60_000;
/** An engine that ran this long was healthy: start counting anew. */
const HEALTHY_MS = 5 * 60_000;

/** Its working files, and nothing that has to last. */
const FOLDER = path.join(tmpdir(), `palaloe-whatsapp-web-${env.PORT}`);
const PID_FILE = path.join(FOLDER, "engine.pid");

/** Where the image has it, or `bun run whatsapp:install` put it. */
const BINARY =
  env.WHATSAPP_WEB_ENGINE ??
  path.join(import.meta.dirname, "../../../.engine/gowa");

export const isAvailable = () => existsSync(BINARY);
/**
 * Whether this engine calls with open code (apps/api/engine/build.sh leaves the
 * mark). As it is released it would fetch a closed program to do so.
 */
export const canCall = () => existsSync(`${BINARY}.calls`);

type TRunning = {
  process: Bun.Subprocess;
  lastWords: () => string;
  base: string;
  authorization: string;
  startedAt: number;
};

/** Signs what the engine reports. New each time the API starts. */
export const webhookSecret = randomBytes(32).toString("hex");

let running: TRunning | null = null;
let starting: Promise<TRunning> | null = null;
let wanted = false;
/** Someone wants to pick up here: only then does it answer for the phone. */
let forCalls = false;
let failures = 0;
let retry: ReturnType<typeof setTimeout> | null = null;

/**
 * A user of the database for the engine alone, who owns its schema and can
 * read nothing of ours: it is the part that listens to strangers. A database
 * that lets us make no users has it come in under our own name.
 */
async function ownUser(): Promise<{ user: string; password: string } | null> {
  const password = randomBytes(24).toString("hex");
  const ours = new Client({ connectionString: env.DATABASE_URL });
  try {
    await ours.connect();
    const { rows } = await ours.query<{ user: string; exists: boolean }>(
      `SELECT name AS "user", EXISTS (SELECT FROM pg_roles WHERE rolname = name)
       FROM (SELECT left(current_database(), 40) || '_whatsapp' AS name) AS own`
    );
    const [{ user, exists } = { user: "", exists: false }] = rows;
    const role = ours.escapeIdentifier(user);
    await ours.query(`BEGIN;
      ${exists ? "ALTER" : "CREATE"} ROLE ${role} LOGIN PASSWORD '${password}';
      GRANT ${role} TO CURRENT_USER;
      ALTER SCHEMA ${SCHEMA} OWNER TO ${role};
      DO $$ DECLARE made record; BEGIN
        FOR made IN SELECT oid::regclass AS name FROM pg_class
          WHERE relnamespace = '${SCHEMA}'::regnamespace
            AND relkind IN ('r', 'p', 'v', 'm')
            AND relowner <> (SELECT nspowner FROM pg_namespace WHERE nspname = '${SCHEMA}')
        LOOP
          EXECUTE format('ALTER TABLE %s OWNER TO %I', made.name,
            (SELECT nspowner::regrole::name FROM pg_namespace WHERE nspname = '${SCHEMA}'));
        END LOOP;
      END $$;
      COMMIT`);
    // A pooler in front of the database may not know the newcomer.
    const own = new Client({ connectionString: databaseUrl(user, password) });
    await own.connect();
    await own.end();
    return { user, password };
  } catch (error) {
    log.warn("The WhatsApp engine uses our own access to the database", {
      reason: error instanceof Error ? error.message : String(error),
    });
    return null;
  } finally {
    await ours.end().catch(() => undefined);
  }
}

/** Its own tables, away from ours: Prisma looks at "public" alone. */
function databaseUrl(user?: string, password?: string): string {
  const url = new URL(env.DATABASE_URL);
  if (user && password) {
    url.username = encodeURIComponent(user);
    url.password = password;
  }
  // Prisma's own parameters mean nothing to it.
  for (const name of ["schema", "connection_limit", "pool_timeout"]) {
    url.searchParams.delete(name);
  }
  url.searchParams.set("search_path", SCHEMA);
  // It would insist on a verified certificate; do what our own client does.
  if (!url.searchParams.has("sslmode")) {
    url.searchParams.set("sslmode", "disable");
  }
  return url.href;
}

function freePort(): number {
  const probe = Bun.listen({
    hostname: "127.0.0.1",
    port: 0,
    socket: { data() {} },
  });
  const { port } = probe;
  probe.stop(true);
  return port;
}

/** Where it finds us. Bound to every address, this machine is one of them. */
const ownHost = () =>
  ["0.0.0.0", "::", ""].includes(env.HOST) ? "127.0.0.1" : env.HOST;

async function launch(): Promise<TRunning> {
  if (!isAvailable()) throw new Error("The WhatsApp engine is not installed");
  await prisma.$executeRawUnsafe(`CREATE SCHEMA IF NOT EXISTS ${SCHEMA}`);
  mkdirSync(FOLDER, { recursive: true });
  stopLeftover();
  const [own, name] = await Promise.all([ownUser(), installName()]);

  const port = freePort();
  const password = randomBytes(24).toString("hex");
  const child = Bun.spawn([BINARY, "rest"], {
    cwd: FOLDER,
    // Only what it needs: not our settings, nor the key that opens the others.
    env: {
      PATH: process.env.PATH,
      HOME: FOLDER,
      TZ: process.env.TZ,
      APP_HOST: "127.0.0.1",
      APP_PORT: String(port),
      APP_BASIC_AUTH: `palaloe:${password}`,
      APP_STATICS_REQUIRE_AUTH: "true",
      // What the phone lists under its linked devices, from when it is linked.
      APP_OS: name,
      // Its own dashboard, which it would download.
      APP_UI_ENABLED: "false",
      DB_URI: databaseUrl(own?.user, own?.password),
      CHAT_STORAGE_MAX_OPEN_CONNS: "3",
      WHATSAPP_WEBHOOK: `http://${ownHost()}:${env.PORT}${apiUrl.crm.whatsappWebWebhook}`,
      WHATSAPP_WEBHOOK_SECRET: webhookSecret,
      WHATSAPP_WEBHOOK_EVENTS: [
        "message",
        "message.ack",
        "message.reaction",
        "message.edited",
        "message.revoked",
        "group.info",
        "device.paired",
        "device.connected",
        "device.disconnected",
        "device.logged_out",
        "device.temporary_ban",
        "device.reachout_timelock",
        "call.offer",
        "call.accept",
        "call.reject",
        "call.terminate",
      ].join(","),
      WHATSAPP_VOIP_ENABLED: String(forCalls && canCall()),
      // Chats with people and groups: no channels, no status updates.
      WHATSAPP_WEBHOOK_IGNORE_JIDS: "@newsletter,@broadcast",
      // Files are fetched when someone looks at them.
      WHATSAPP_AUTO_DOWNLOAD_MEDIA: "false",
      // The phone keeps ringing for messages nobody has opened here.
      WHATSAPP_PRESENCE_ON_CONNECT: "unavailable",
      GOMEMLIMIT: "96MiB",
    },
    stdout: "ignore",
    stderr: "pipe",
  });
  const lastWords = listen(child.stderr);

  writeFileSync(PID_FILE, String(child.pid));

  const base = `http://127.0.0.1:${port}`;
  const authorization = `Basic ${btoa(`palaloe:${password}`)}`;
  const until = Date.now() + START_TIMEOUT_MS;
  while (child.exitCode === null && Date.now() < until) {
    const healthy = await fetch(`${base}/health`, {
      headers: { Authorization: authorization },
      signal: AbortSignal.timeout(2_000),
    }).then(
      (response) => response.ok,
      () => false
    );
    if (healthy) {
      const engine = {
        process: child,
        lastWords,
        base,
        authorization,
        startedAt: Date.now(),
      };
      void child.exited.then((code) => ended(engine, code));
      return engine;
    }
    await Bun.sleep(150);
  }
  child.kill("SIGKILL");
  throw new Error(
    `It ended before it was ready: ${lastWords() || "in silence"}`
  );
}

/** Our own line in it (apps/api/engine, voice_unplayed.go), without a number in it. */
function passOn(line: string) {
  if (!line.startsWith('{"unplayed"')) return;
  try {
    const { unplayed, first, rate, ms } = JSON.parse(line);
    log.warn("A call has sound that cannot be played", {
      why: unplayed,
      first: Number(first).toString(16),
      rate,
      ms,
    });
  } catch {
    // Cut off in the middle.
  }
}

/**
 * Its lines name phone numbers, so they do not go into our log. Only the last
 * one is kept, for when it is why it stopped, and without the numbers.
 */
function listen(stream: ReadableStream<Uint8Array>): () => string {
  let last = "";
  let line = "";
  const decoder = new TextDecoder();
  void (async () => {
    for await (const piece of stream) {
      const words = decoder.decode(piece, { stream: true });
      last = `${last}${words}`.slice(-1_000);
      const lines = `${line}${words}`.split("\n");
      line = (lines.pop() ?? "").slice(-1_000);
      for (const one of lines) passOn(one);
    }
  })().catch(() => undefined);
  return () =>
    (last.trim().split("\n").at(-1) ?? "").replace(/\d{7,}/g, "…").slice(-300);
}

/**
 * One from before, when the API went without saying goodbye (a reload while
 * developing). Two of them would keep taking the same number from each other.
 */
function stopLeftover() {
  try {
    const pid = Number(readFileSync(PID_FILE, "utf8"));
    const ps = Bun.spawnSync(["ps", "-p", String(pid), "-o", "command="]);
    if (pid > 1 && ps.stdout.toString().includes(BINARY)) process.kill(pid);
  } catch {
    // There was none.
  }
}

/** It stopped. Nobody asked it to: start it again, slower each time. */
function ended(engine: TRunning, code: number) {
  if (running !== engine) return;
  running = null;
  if (!wanted) return;
  if (Date.now() - engine.startedAt > HEALTHY_MS) failures = 0;
  log.error("The WhatsApp engine stopped by itself", {
    code,
    reason: engine.lastWords(),
  });
  again();
}

function again() {
  const wait = Math.min(1_000 * 2 ** failures, MAX_BACKOFF_MS);
  failures++;
  retry = setTimeout(() => {
    if (wanted) start().catch(() => undefined);
  }, wait);
  retry.unref();
}

/** The running engine, started now if need be. */
export async function start(): Promise<TRunning> {
  wanted = true;
  if (running) return running;
  if (retry) clearTimeout(retry);
  starting ??= launch()
    .then((engine) => {
      running = engine;
      log.info("The WhatsApp engine is running");
      return engine;
    })
    .catch((error) => {
      log.error("The WhatsApp engine did not start", { error });
      if (wanted && isAvailable()) again();
      throw error;
    })
    .finally(() => {
      starting = null;
    });
  return starting;
}

/** Nobody needs it any more. The sessions stay in the database. */
export async function stop(): Promise<void> {
  wanted = false;
  if (retry) clearTimeout(retry);
  const engine = running ?? (await starting?.catch(() => null)) ?? null;
  running = null;
  if (!engine) return;
  engine.process.kill("SIGTERM");
  const forced = setTimeout(() => engine.process.kill("SIGKILL"), 8_000);
  await engine.process.exited;
  clearTimeout(forced);
  log.info("The WhatsApp engine was stopped");
}

/** Whether calls are picked up here. It has to start again to change its mind. */
export function listenForCalls(on: boolean): Promise<void> {
  if (forCalls === on) return changing;
  forCalls = on;
  changing = changing
    .then(async () => {
      if (!running && !starting) return;
      await stop();
      await start();
    })
    .catch(() => undefined);
  return changing;
}
let changing: Promise<void> = Promise.resolve();

export const isRunning = () => running !== null;
export const folder = FOLDER;

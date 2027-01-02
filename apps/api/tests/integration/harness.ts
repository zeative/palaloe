import { beforeAll, beforeEach } from "bun:test";
import { createHmac } from "node:crypto";
import { apiUrl, type TResponse, type TSession } from "@palaloe/contracts";
import * as Connections from "$modules/connections/service";
import * as AiSpent from "$modules/crm/ai-spent";
import { syncChannels } from "$modules/crm/channel.service";
import * as KnowledgeIndexer from "$modules/crm/knowledge.indexer";
import * as Roles from "$modules/team/roles.service";
import * as Team from "$modules/team/service";
import { env } from "$pkg/config";
import { prisma } from "$pkg/prisma";
import { createApp } from "../../src/server";

/**
 * The real app on a real Postgres, emptied before each test. Refuses to run
 * against a database whose name does not say it is for tests.
 */
export const app = createApp();

export const PASSWORD = "correct horse battery";

/**
 * What the test before this one left running may still read a table this locks.
 * Postgres then ends one of the two, and when that is us we ask again.
 */
async function empty(tables: string, tries = 5): Promise<void> {
  try {
    await prisma.$executeRawUnsafe(`TRUNCATE ${tables} CASCADE`);
  } catch (error) {
    const isDeadlock = String(error).includes("40P01");
    if (!isDeadlock || tries <= 1) throw error;
    await empty(tables, tries - 1);
  }
}

/** Call at the top of a test file: hooks belong to the file that adds them. */
export function useDatabase() {
  beforeAll(async () => {
    const name = new URL(env.DATABASE_URL).pathname.slice(1);
    if (!name.includes("test")) {
      throw new Error(`"${name}" is not a test database: tests empty it`);
    }
    const migrate = Bun.spawnSync(["bunx", "prisma", "migrate", "deploy"], {
      env: { ...process.env, DATABASE_URL: env.DATABASE_URL },
      stderr: "pipe",
    });
    if (!migrate.success) throw new Error(migrate.stderr.toString());
  });

  beforeEach(async () => {
    const tables = await prisma.$queryRaw<{ tablename: string }[]>`
      SELECT tablename FROM pg_tables
      WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
    const list = tables.map((row) => `"${row.tablename}"`).join(", ");
    await empty(list);
    await Roles.ensureDefaults();
    KnowledgeIndexer.invalidateIndex();
    AiSpent.forget();
    await Connections.load();
    await syncChannels();
  });
}

/** `role`: the id of one an install starts with. */
export async function addPerson(role: string, email: string) {
  const added = await Team.create({
    fullName: email.split("@")[0] ?? email,
    email,
    role,
    password: PASSWORD,
  });
  if (!added.ok) throw new Error(added.message);
  return added.data;
}

type TAnswer<T> = { status: number; body: TResponse<T>; content: T };

/** Calls the API as whoever holds `token`. */
export const as =
  (token?: string, from: Record<string, string> = {}) =>
  async <T = Record<string, unknown>>(
    method: string,
    path: string,
    body?: unknown
  ): Promise<TAnswer<T>> => {
    const response = await app.request(path, {
      method,
      headers: {
        // Each call from its own address, or the sign-in limit stops the suite.
        "X-Forwarded-For": Bun.randomUUIDv7(),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        ...from,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const parsed = (await response.json()) as TResponse<T>;
    return {
      status: response.status,
      body: parsed,
      content: parsed.content as T,
    };
  };

export async function signIn(email: string, password = PASSWORD) {
  const { content } = await as()<TSession>("POST", apiUrl.auth.session, {
    email,
    password,
  });
  return { token: content.token, call: as(content.token) };
}

let messageNumber = 0;

/** A WhatsApp text from a customer, the way Meta delivers it. */
export async function receiveWhatsapp(input: {
  from: string;
  text?: string;
  name?: string;
  id?: string;
  /** Anything but a text: { type: "location", location: {…} }. */
  message?: { type: string } & Record<string, unknown>;
}) {
  const id = input.id ?? `wamid.${++messageNumber}`;
  const body = JSON.stringify({
    object: "whatsapp_business_account",
    entry: [
      {
        id: "1",
        changes: [
          {
            field: "messages",
            value: {
              messaging_product: "whatsapp",
              metadata: { phone_number_id: env.WHATSAPP_PHONE_NUMBER_ID },
              contacts: [
                { wa_id: input.from, profile: { name: input.name ?? "Sari" } },
              ],
              messages: [
                {
                  id,
                  from: input.from,
                  timestamp: String(Math.floor(Date.now() / 1000)),
                  ...(input.message ?? {
                    type: "text",
                    text: { body: input.text },
                  }),
                },
              ],
            },
          },
        ],
      },
    ],
  });
  const signature = createHmac("sha256", env.META_APP_SECRET as string)
    .update(body)
    .digest("hex");
  const response = await app.request(apiUrl.crm.metaWebhook, {
    method: "POST",
    headers: { "X-Hub-Signature-256": `sha256=${signature}` },
    body,
  });
  if (response.status !== 200) throw new Error(await response.text());
  return id;
}

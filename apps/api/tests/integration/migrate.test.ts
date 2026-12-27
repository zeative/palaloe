import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { Client } from "pg";
import { migrate } from "$lib/migrate";
import { env } from "$pkg/config";

/** On a database of its own, made and dropped around each test. */
const NAME = "palaloe_test_migrate";
const own = new URL(env.DATABASE_URL);
own.pathname = `/${NAME}`;
const before = env.DATABASE_URL;
const variables = env as { DATABASE_URL: string };

const run = async <T extends object>(sql: string, at = own.href) => {
  const client = new Client({ connectionString: at });
  await client.connect();
  try {
    return (await client.query<T>(sql)).rows;
  } finally {
    await client.end();
  }
};
const folder = (migrations: Record<string, string>) => {
  const at = mkdtempSync(path.join(tmpdir(), "migrations-"));
  for (const [name, sql] of Object.entries(migrations)) {
    mkdirSync(path.join(at, name));
    writeFileSync(path.join(at, name, "migration.sql"), sql);
  }
  writeFileSync(path.join(at, "migration_lock.toml"), "");
  return at;
};

beforeEach(async () => {
  await run(`DROP DATABASE IF EXISTS ${NAME} WITH (FORCE)`, before);
  await run(`CREATE DATABASE ${NAME}`, before);
  variables.DATABASE_URL = own.href;
});
afterEach(async () => {
  variables.DATABASE_URL = before;
  await run(`DROP DATABASE IF EXISTS ${NAME} WITH (FORCE)`, before);
});

describe("applying migrations", () => {
  test("ours make the database Prisma would, and once is enough", async () => {
    const applied = await migrate();
    expect(applied.length).toBeGreaterThan(4);
    expect(await migrate()).toEqual([]);
    // Prisma agrees that there is nothing left to do.
    const prisma = Bun.spawnSync(["bunx", "prisma", "migrate", "status"], {
      env: { ...process.env, DATABASE_URL: own.href },
    });
    expect(prisma.stdout.toString()).toContain("up to date");
  }, 30_000);

  test("one that fails leaves nothing behind, and the rest unapplied", async () => {
    const at = folder({
      "1_people": "CREATE TABLE people (id int);",
      "2_broken": "CREATE TABLE pets (id int); SELECT nonsense;",
      "3_later": "CREATE TABLE later (id int);",
    });
    expect(migrate(at)).rejects.toThrow("2_broken was not applied");
    await migrate(at).catch(() => undefined);
    const tables = await run<{ tablename: string }>(
      "SELECT tablename FROM pg_tables WHERE schemaname = 'public'"
    );
    expect(tables.map(({ tablename }) => tablename).sort()).toEqual([
      "_prisma_migrations",
      "people",
    ]);
  });

  test("two servers starting at once apply each one once", async () => {
    const at = folder({ "1_people": "CREATE TABLE people (id int);" });
    const both = await Promise.all([migrate(at), migrate(at)]);
    expect(both.flat()).toEqual(["1_people"]);
  });
});

import { createHash, randomUUID } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { Client } from "pg";
import { env } from "$pkg/config";
import { log } from "$pkg/logger";

/**
 * Applies the migrations a release came with, before it serves anyone.
 *
 * It does what `prisma migrate deploy` does, in Prisma's own table, so either
 * can carry on from the other. Prisma's needs 250 MB of tools beside a server
 * of 6; writing migrations is still done with them (`bun run db:migrate`).
 */

/** Beside the bundle in the image, or where the source has them. */
const FOLDER = [
  path.join(import.meta.dirname, "prisma/migrations"),
  path.join(import.meta.dirname, "../../prisma/migrations"),
].find(existsSync);

/** The lock Prisma takes too: two of us at once would trip over each other. */
const LOCK = 72_707_369;

const TABLE = `CREATE TABLE IF NOT EXISTS "_prisma_migrations" (
  "id" VARCHAR(36) PRIMARY KEY NOT NULL,
  "checksum" VARCHAR(64) NOT NULL,
  "finished_at" TIMESTAMPTZ,
  "migration_name" VARCHAR(255) NOT NULL,
  "logs" TEXT,
  "rolled_back_at" TIMESTAMPTZ,
  "started_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "applied_steps_count" INTEGER NOT NULL DEFAULT 0
)`;

export async function migrate(folder = FOLDER): Promise<string[]> {
  if (!folder) throw new Error("The migrations are missing");
  const client = new Client({ connectionString: env.DATABASE_URL });
  await client.connect();
  const applied: string[] = [];
  try {
    await client.query("SELECT pg_advisory_lock($1)", [LOCK]);
    await client.query(TABLE);
    const { rows } = await client.query<{
      migration_name: string;
      finished_at: Date | null;
    }>(
      `SELECT migration_name, finished_at FROM "_prisma_migrations" WHERE rolled_back_at IS NULL`
    );
    const stuck = rows.find((row) => row.finished_at === null);
    if (stuck) {
      throw new Error(
        `The migration ${stuck.migration_name} once stopped halfway. Restore a backup, or look at what it did.`
      );
    }
    const done = new Set(rows.map((row) => row.migration_name));
    const names = readdirSync(folder, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && !done.has(entry.name))
      .map((entry) => entry.name)
      .sort();
    for (const name of names) {
      const sql = readFileSync(path.join(folder, name, "migration.sql"));
      // All of it or none: a release that cannot start has changed nothing.
      await client.query("BEGIN");
      try {
        await client.query(sql.toString("utf8"));
        await client.query(
          `INSERT INTO "_prisma_migrations" (id, checksum, migration_name, finished_at, applied_steps_count) VALUES ($1, $2, $3, now(), 1)`,
          [randomUUID(), createHash("sha256").update(sql).digest("hex"), name]
        );
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK");
        throw new Error(
          `The migration ${name} was not applied: ${(error as Error).message}`
        );
      }
      applied.push(name);
    }
  } finally {
    // Closing the connection gives the lock back.
    await client.end();
  }
  if (applied.length > 0) log.info("Migrations applied", { applied });
  return applied;
}

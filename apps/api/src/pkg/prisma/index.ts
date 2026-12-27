import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "$generated/prisma/client/client";
import { onShutdown } from "$lib/shutdown";
import { env } from "$pkg/config";

export const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: env.DATABASE_URL,
    // Kept open: a small team clicks every few seconds, and connecting anew
    // each time takes longer than the answer.
    max: 5,
    idleTimeoutMillis: 0,
  }),
});

/** Someone else has this already, where only one may. */
export const isUniqueViolation = (error: unknown): boolean =>
  (error as { code?: unknown } | null)?.code === "P2002";

onShutdown("database", () => prisma.$disconnect());

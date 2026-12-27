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

onShutdown("database", () => prisma.$disconnect());

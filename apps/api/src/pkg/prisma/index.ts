import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "$generated/prisma/client/client";
import { onShutdown } from "$lib/shutdown";
import { env } from "$pkg/config";

export const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: env.DATABASE_URL }),
});

onShutdown("database", () => prisma.$disconnect());

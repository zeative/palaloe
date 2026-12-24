import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  // `prisma generate` never connects, so it works before there is a database.
  datasource: { url: process.env.DATABASE_URL ?? "" },
});

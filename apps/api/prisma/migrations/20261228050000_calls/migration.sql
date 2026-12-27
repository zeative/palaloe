-- CreateEnum
CREATE TYPE "CrmCallMode" AS ENUM ('OFF', 'TEAM', 'AI');

-- AlterTable
ALTER TABLE "CrmChannel" ADD COLUMN     "calls" "CrmCallMode" NOT NULL DEFAULT 'OFF';


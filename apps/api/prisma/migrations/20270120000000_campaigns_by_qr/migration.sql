-- AlterTable
ALTER TABLE "CrmBroadcast" ADD COLUMN     "onlyKnown" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "problem" TEXT;

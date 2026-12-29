-- CreateEnum
CREATE TYPE "CrmAiAudience" AS ENUM ('EVERYONE', 'TEAM');

-- AlterTable
ALTER TABLE "CrmChannel" ADD COLUMN     "callWords" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "answersNewGroups" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "answersTo" "CrmAiAudience" NOT NULL DEFAULT 'EVERYONE';

-- AlterTable
ALTER TABLE "CrmConversation" ADD COLUMN     "aiSince" TIMESTAMP(3),
ADD COLUMN     "answersHere" BOOLEAN;

-- AlterTable
ALTER TABLE "CrmAiAgent" ADD COLUMN     "staysOnTopic" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "CrmAiConfig" ADD COLUMN     "maxRepliesPerHour" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "maxRepliesPerGroup" INTEGER NOT NULL DEFAULT 200,
ADD COLUMN     "remembers" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "resetWord" TEXT,
ADD COLUMN     "team" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- A group had the limit of a chat until now, and keeps it.
UPDATE "CrmAiConfig" SET "maxRepliesPerGroup" = "maxRepliesPerChat";

-- AlterTable
ALTER TABLE "CrmKnowledgeDocument" ADD COLUMN     "readAt" TIMESTAMP(3),
ADD COLUMN     "readProblem" TEXT,
ADD COLUMN     "url" TEXT;

-- CreateTable
CREATE TABLE "CrmMemory" (
    "id" TEXT NOT NULL,
    "person" TEXT NOT NULL,
    "fact" TEXT NOT NULL,
    "inGroup" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CrmMemory_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CrmMemory_person_createdAt_idx" ON "CrmMemory"("person", "createdAt");

-- CreateIndex
CREATE INDEX "CrmKnowledgeDocument_readAt_idx" ON "CrmKnowledgeDocument"("readAt");

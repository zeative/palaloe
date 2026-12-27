-- AlterTable
ALTER TABLE "CrmAiConfig" ADD COLUMN     "maxRepliesPerChat" INTEGER NOT NULL DEFAULT 50,
ADD COLUMN     "maxRepliesPerDay" INTEGER NOT NULL DEFAULT 1000;

-- AlterTable
ALTER TABLE "MalwareCheck" ADD COLUMN     "links" BOOLEAN NOT NULL DEFAULT true;

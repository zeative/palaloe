-- AlterTable
ALTER TABLE "CrmChannel" ADD COLUMN     "answersGroups" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "OwnTool" ADD COLUMN     "inGroups" BOOLEAN NOT NULL DEFAULT false;

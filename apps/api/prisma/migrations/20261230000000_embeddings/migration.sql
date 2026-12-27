-- AlterTable
ALTER TABLE "CrmAiConfig" ADD COLUMN     "embeddingModel" TEXT NOT NULL DEFAULT 'auto',
ALTER COLUMN "ragMinScore" SET DEFAULT 0.2;

-- Scores are counted from another place now: what was 0.3 is 0.2.
UPDATE "CrmAiConfig" SET "ragMinScore" = 0.2 WHERE "ragMinScore" = 0.3;

-- AlterTable
ALTER TABLE "CrmAiProvider" ADD COLUMN     "embeddings" JSONB NOT NULL DEFAULT '[]';

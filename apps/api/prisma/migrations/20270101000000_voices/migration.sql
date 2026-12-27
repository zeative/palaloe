-- AlterTable
ALTER TABLE "CrmAiConfig" ADD COLUMN     "voice" TEXT NOT NULL DEFAULT 'auto',
ADD COLUMN     "voiceName" TEXT;

-- AlterTable
ALTER TABLE "CrmMessage" ADD COLUMN     "transcript" TEXT;

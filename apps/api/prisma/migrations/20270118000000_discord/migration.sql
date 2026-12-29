-- AlterEnum
ALTER TYPE "CrmPlatform" ADD VALUE 'DISCORD';

-- AlterTable
ALTER TABLE "CrmContact" ADD COLUMN     "discordId" TEXT,
ADD COLUMN     "discordUsername" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "CrmContact_discordId_key" ON "CrmContact"("discordId");

-- AlterEnum
ALTER TYPE "CrmPlatform" ADD VALUE 'FACEBOOK';
ALTER TYPE "CrmPlatform" ADD VALUE 'THREADS';

-- AlterTable
ALTER TABLE "CrmContact" ADD COLUMN     "facebookId" TEXT,
ADD COLUMN     "threadsUsername" TEXT;

-- AlterTable
ALTER TABLE "CrmMessage" ADD COLUMN     "link" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "CrmContact_facebookId_key" ON "CrmContact"("facebookId");

-- CreateIndex
CREATE UNIQUE INDEX "CrmContact_threadsUsername_key" ON "CrmContact"("threadsUsername");

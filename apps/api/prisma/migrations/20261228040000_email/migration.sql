-- AlterEnum
ALTER TYPE "CrmPlatform" ADD VALUE 'EMAIL';

-- AlterTable
ALTER TABLE "CrmChannel" ADD COLUMN     "automatic" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "readUpTo" JSONB;

-- AlterTable
ALTER TABLE "CrmMessage" ADD COLUMN     "email" JSONB;

-- CreateTable
CREATE TABLE "CrmEmailOriginal" (
    "messageId" TEXT NOT NULL,
    "html" TEXT NOT NULL,

    CONSTRAINT "CrmEmailOriginal_pkey" PRIMARY KEY ("messageId")
);

-- CreateIndex
CREATE INDEX "CrmContact_email_idx" ON "CrmContact"("email");

-- AddForeignKey
ALTER TABLE "CrmEmailOriginal" ADD CONSTRAINT "CrmEmailOriginal_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "CrmMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE;


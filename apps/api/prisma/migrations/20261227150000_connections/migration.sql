-- CreateTable
CREATE TABLE "Connection" (
    "id" TEXT NOT NULL,
    "encryptedKeys" TEXT NOT NULL,
    "name" TEXT,
    "expiresAt" TIMESTAMP(3),
    "problem" TEXT,
    "heardAt" TIMESTAMP(3),
    "tokenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Connection_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "Appearance" ADD COLUMN "operatorEmail" TEXT,
ADD COLUMN "operatorName" TEXT;

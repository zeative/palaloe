-- CreateTable
CREATE TABLE "Updates" (
    "id" TEXT NOT NULL,
    "isWatched" BOOLEAN NOT NULL DEFAULT true,
    "isAutomatic" BOOLEAN NOT NULL DEFAULT false,
    "zone" TEXT NOT NULL DEFAULT 'Asia/Jakarta',
    "wanted" TEXT,
    "state" TEXT,
    "problem" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Updates_pkey" PRIMARY KEY ("id")
);

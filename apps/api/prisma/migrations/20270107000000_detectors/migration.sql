-- CreateTable
CREATE TABLE "Detector" (
    "id" TEXT NOT NULL,
    "isOn" BOOLEAN NOT NULL DEFAULT false,
    "encryptedKey" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Detector_pkey" PRIMARY KEY ("id")
);

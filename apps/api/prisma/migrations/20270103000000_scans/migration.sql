-- AlterTable
ALTER TABLE "CrmMessage" ADD COLUMN     "scan" JSONB;

-- CreateTable
CREATE TABLE "MalwareCheck" (
    "id" TEXT NOT NULL,
    "isOn" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MalwareCheck_pkey" PRIMARY KEY ("id")
);

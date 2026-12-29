-- CreateTable
CREATE TABLE "McpServer" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "when" TEXT NOT NULL DEFAULT '',
    "url" TEXT NOT NULL,
    "encryptedKey" TEXT,
    "tools" JSONB NOT NULL DEFAULT '[]',
    "on" TEXT[],
    "inGroups" BOOLEAN NOT NULL DEFAULT false,
    "tellsWho" BOOLEAN NOT NULL DEFAULT false,
    "isOn" BOOLEAN NOT NULL DEFAULT true,
    "runs" INTEGER NOT NULL DEFAULT 0,
    "problem" TEXT,
    "lookedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "McpServer_pkey" PRIMARY KEY ("id")
);

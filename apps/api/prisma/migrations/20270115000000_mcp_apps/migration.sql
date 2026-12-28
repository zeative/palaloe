-- CreateTable
CREATE TABLE "McpApp" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "host" TEXT NOT NULL,
    "level" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "usedAt" TIMESTAMP(3),

    CONSTRAINT "McpApp_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "McpToken" (
    "hash" TEXT NOT NULL,
    "appId" TEXT NOT NULL,
    "isRefresh" BOOLEAN NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),

    CONSTRAINT "McpToken_pkey" PRIMARY KEY ("hash")
);

-- CreateIndex
CREATE INDEX "McpApp_userId_idx" ON "McpApp"("userId");

-- CreateIndex
CREATE INDEX "McpToken_appId_idx" ON "McpToken"("appId");

-- CreateIndex
CREATE INDEX "McpToken_endsAt_idx" ON "McpToken"("endsAt");

-- AddForeignKey
ALTER TABLE "McpApp" ADD CONSTRAINT "McpApp_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "McpToken" ADD CONSTRAINT "McpToken_appId_fkey" FOREIGN KEY ("appId") REFERENCES "McpApp"("id") ON DELETE CASCADE ON UPDATE CASCADE;

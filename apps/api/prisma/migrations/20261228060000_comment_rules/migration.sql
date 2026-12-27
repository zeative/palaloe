-- CreateTable
CREATE TABLE "CrmCommentRule" (
    "id" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "postId" TEXT,
    "post" JSONB,
    "words" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "message" TEXT NOT NULL,
    "reply" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sent" INTEGER NOT NULL DEFAULT 0,
    "problem" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CrmCommentRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmAnsweredComment" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CrmAnsweredComment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CrmCommentRule_channelId_idx" ON "CrmCommentRule"("channelId");

-- AddForeignKey
ALTER TABLE "CrmCommentRule" ADD CONSTRAINT "CrmCommentRule_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "CrmChannel"("id") ON DELETE CASCADE ON UPDATE CASCADE;


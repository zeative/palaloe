-- CreateEnum
CREATE TYPE "Role" AS ENUM ('OWNER', 'ADMIN');

-- CreateEnum
CREATE TYPE "CrmPlatform" AS ENUM ('WHATSAPP', 'INSTAGRAM', 'WEB', 'SHOPEE', 'TIKTOK_SHOP');

-- CreateEnum
CREATE TYPE "CrmSender" AS ENUM ('USER', 'AI', 'AGENT');

-- CreateEnum
CREATE TYPE "CrmConversationStatus" AS ENUM ('AI_HANDLED', 'ESCALATED', 'AGENT_HANDLED', 'RESOLVED');

-- CreateEnum
CREATE TYPE "CrmContactLabel" AS ENUM ('NEW_LEAD', 'IN_CONTACT', 'CALL_BOOKED', 'CALL_FINISHED', 'CALL_CANCELED', 'WON', 'LOST');

-- CreateEnum
CREATE TYPE "CrmDeliveryStatus" AS ENUM ('PENDING', 'SENT', 'DELIVERED', 'READ', 'FAILED');

-- CreateEnum
CREATE TYPE "CrmSnippetChannel" AS ENUM ('ALL', 'WHATSAPP', 'INSTAGRAM');

-- CreateEnum
CREATE TYPE "CrmTemplateStatus" AS ENUM ('DRAFT', 'PENDING', 'APPROVED', 'REJECTED', 'PAUSED', 'DISABLED');

-- CreateEnum
CREATE TYPE "CrmTemplateCategory" AS ENUM ('MARKETING', 'UTILITY', 'AUTHENTICATION');

-- CreateEnum
CREATE TYPE "CrmBroadcastStatus" AS ENUM ('DRAFT', 'QUEUED', 'RUNNING', 'COMPLETED', 'FAILED', 'PAUSED', 'CANCELED');

-- CreateEnum
CREATE TYPE "CrmRecipientStatus" AS ENUM ('PENDING', 'SENT', 'DELIVERED', 'READ', 'FAILED', 'SKIPPED');

-- CreateEnum
CREATE TYPE "CrmAgentType" AS ENUM ('KNOWLEDGE', 'CRM', 'SUPPORT', 'CUSTOM');

-- CreateEnum
CREATE TYPE "CrmKnowledgeType" AS ENUM ('DOCUMENT', 'FAQ');

-- CreateEnum
CREATE TYPE "CrmVectorStatus" AS ENUM ('PENDING', 'INDEXED', 'FAILED', 'DISABLED');

-- CreateEnum
CREATE TYPE "CrmReplyGuardMode" AS ENUM ('OFF', 'SHADOW', 'ACTIVE');

-- CreateEnum
CREATE TYPE "CrmMarketplaceShopStatus" AS ENUM ('ACTIVE', 'REAUTH_REQUIRED', 'DISCONNECTED');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "password" TEXT NOT NULL,
    "role" "Role" NOT NULL DEFAULT 'ADMIN',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Session" (
    "id" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "userAgent" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PasswordReset" (
    "id" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PasswordReset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmChannel" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" "CrmPlatform" NOT NULL,
    "phone" TEXT,
    "instagramUsername" TEXT,
    "externalChannelId" TEXT NOT NULL,
    "lastUpdated" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "agentConfigId" TEXT,
    "chatbotEnabled" BOOLEAN NOT NULL DEFAULT false,
    "replyGuardMode" "CrmReplyGuardMode" NOT NULL DEFAULT 'OFF',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CrmChannel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmMarketplaceShop" (
    "id" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "platform" "CrmPlatform" NOT NULL,
    "shopId" TEXT NOT NULL,
    "shopCipher" TEXT,
    "region" TEXT,
    "accessToken" TEXT NOT NULL,
    "refreshToken" TEXT NOT NULL,
    "accessTokenExpiresAt" TIMESTAMP(3) NOT NULL,
    "refreshTokenExpiresAt" TIMESTAMP(3),
    "authorizationExpiresAt" TIMESTAMP(3),
    "status" "CrmMarketplaceShopStatus" NOT NULL DEFAULT 'ACTIVE',
    "lastError" TEXT,
    "lastRefreshedAt" TIMESTAMP(3),
    "lastSyncedAt" TIMESTAMP(3),
    "connectedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CrmMarketplaceShop_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmContact" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" "CrmPlatform" NOT NULL,
    "label" "CrmContactLabel",
    "noWhatsapp" TEXT,
    "waUserId" TEXT,
    "instagramId" TEXT,
    "instagramUsername" TEXT,
    "shopeeBuyerId" TEXT,
    "tiktokBuyerId" TEXT,
    "marketplaceUsername" TEXT,
    "email" TEXT,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "avatarUrl" TEXT,
    "lastUpdated" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CrmContact_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmConversation" (
    "id" TEXT NOT NULL,
    "platform" "CrmPlatform" NOT NULL,
    "externalId" TEXT NOT NULL,
    "contactId" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "status" "CrmConversationStatus" NOT NULL DEFAULT 'AGENT_HANDLED',
    "assignedTo" TEXT,
    "escalationReason" TEXT,
    "escalationResolved" BOOLEAN NOT NULL DEFAULT false,
    "escalationMessageId" TEXT,
    "escalatedAt" TIMESTAMP(3),
    "lastMessageAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastInboundAt" TIMESTAMP(3),
    "unreadCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CrmConversation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmMessage" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "sender" "CrmSender" NOT NULL,
    "senderUserId" TEXT,
    "content" TEXT NOT NULL DEFAULT '',
    "mediaUrl" TEXT,
    "mediaType" TEXT,
    "mediaFilename" TEXT,
    "mediaMimeType" TEXT,
    "mediaId" TEXT,
    "externalMessageId" TEXT,
    "reactions" JSONB,
    "quotedMessageId" TEXT,
    "quotedContent" TEXT,
    "quotedSender" TEXT,
    "isDeleted" BOOLEAN NOT NULL DEFAULT false,
    "editedAt" TIMESTAMP(3),
    "deliveryStatus" "CrmDeliveryStatus",
    "deliveryError" TEXT,
    "aiSources" JSONB,
    "correctedFaqId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CrmMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmSnippet" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "shortcut" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "attachments" JSONB NOT NULL DEFAULT '[]',
    "channel" "CrmSnippetChannel" NOT NULL DEFAULT 'ALL',
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CrmSnippet_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmTemplate" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "category" "CrmTemplateCategory" NOT NULL,
    "language" TEXT NOT NULL DEFAULT 'en',
    "status" "CrmTemplateStatus" NOT NULL DEFAULT 'DRAFT',
    "headerType" TEXT,
    "headerText" TEXT,
    "headerMediaUrl" TEXT,
    "headerMediaHandle" TEXT,
    "bodyText" TEXT NOT NULL,
    "bodyVariables" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "bodySample" JSONB,
    "footerText" TEXT,
    "buttons" JSONB,
    "metaTemplateId" TEXT,
    "metaRejectionReason" TEXT,
    "channelId" TEXT NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CrmTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmBroadcast" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "templateId" TEXT,
    "channelId" TEXT NOT NULL,
    "filterLabels" "CrmContactLabel"[] DEFAULT ARRAY[]::"CrmContactLabel"[],
    "filterTags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "variableMapping" JSONB,
    "status" "CrmBroadcastStatus" NOT NULL DEFAULT 'DRAFT',
    "totalRecipients" INTEGER NOT NULL DEFAULT 0,
    "sentCount" INTEGER NOT NULL DEFAULT 0,
    "deliveredCount" INTEGER NOT NULL DEFAULT 0,
    "readCount" INTEGER NOT NULL DEFAULT 0,
    "failedCount" INTEGER NOT NULL DEFAULT 0,
    "skippedCount" INTEGER NOT NULL DEFAULT 0,
    "scheduledAt" TIMESTAMP(3),
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "lockedAt" TIMESTAMP(3),
    "lockedBy" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CrmBroadcast_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmBroadcastRecipient" (
    "id" TEXT NOT NULL,
    "broadcastId" TEXT NOT NULL,
    "contactId" TEXT NOT NULL,
    "variables" JSONB,
    "status" "CrmRecipientStatus" NOT NULL DEFAULT 'PENDING',
    "externalMessageId" TEXT,
    "errorMessage" TEXT,
    "sentAt" TIMESTAMP(3),
    "deliveredAt" TIMESTAMP(3),
    "readAt" TIMESTAMP(3),
    "claimedAt" TIMESTAMP(3),
    "claimedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CrmBroadcastRecipient_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmAiAgent" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "agentType" "CrmAgentType" NOT NULL DEFAULT 'CUSTOM',
    "systemPrompt" TEXT NOT NULL,
    "language" TEXT NOT NULL DEFAULT 'en',
    "isFormal" BOOLEAN NOT NULL DEFAULT false,
    "welcomeMessage" TEXT,
    "fallbackMessage" TEXT,
    "escalationMessage" TEXT,
    "knowledgeContext" TEXT,
    "forbiddenTopics" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "modelOverride" TEXT,
    "temperatureOverride" DOUBLE PRECISION,
    "maxTokensOverride" INTEGER,
    "ragEnabledOverride" BOOLEAN,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CrmAiAgent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmAiConfig" (
    "id" TEXT NOT NULL,
    "defaultModel" TEXT NOT NULL DEFAULT 'gpt-4.1-mini',
    "defaultTemperature" DOUBLE PRECISION NOT NULL DEFAULT 0.4,
    "defaultMaxTokens" INTEGER NOT NULL DEFAULT 600,
    "ragEnabled" BOOLEAN NOT NULL DEFAULT true,
    "ragTopK" INTEGER NOT NULL DEFAULT 5,
    "ragMinScore" DOUBLE PRECISION NOT NULL DEFAULT 0.3,
    "maxHistoryMessages" INTEGER NOT NULL DEFAULT 12,
    "autoTitleEnabled" BOOLEAN NOT NULL DEFAULT false,
    "toolConfigs" JSONB NOT NULL DEFAULT '[]',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CrmAiConfig_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmKnowledgeDocument" (
    "id" TEXT NOT NULL,
    "type" "CrmKnowledgeType" NOT NULL,
    "title" TEXT NOT NULL,
    "question" TEXT,
    "content" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "vectorStatus" "CrmVectorStatus" NOT NULL DEFAULT 'PENDING',
    "indexError" TEXT,
    "chunkCount" INTEGER NOT NULL DEFAULT 0,
    "charLength" INTEGER NOT NULL DEFAULT 0,
    "indexedHash" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CrmKnowledgeDocument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmKnowledgeChunk" (
    "id" TEXT NOT NULL,
    "documentId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "content" TEXT NOT NULL,
    "embedding" DOUBLE PRECISION[],
    "embeddingModel" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CrmKnowledgeChunk_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmReplyGuardLog" (
    "id" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "platform" "CrmPlatform" NOT NULL,
    "mode" "CrmReplyGuardMode" NOT NULL,
    "verdict" TEXT NOT NULL,
    "silenced" BOOLEAN NOT NULL,
    "topScore" DOUBLE PRECISION,
    "message" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CrmReplyGuardLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "Session_tokenHash_key" ON "Session"("tokenHash");

-- CreateIndex
CREATE INDEX "Session_userId_idx" ON "Session"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "PasswordReset_tokenHash_key" ON "PasswordReset"("tokenHash");

-- CreateIndex
CREATE INDEX "PasswordReset_userId_idx" ON "PasswordReset"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "CrmChannel_externalChannelId_key" ON "CrmChannel"("externalChannelId");

-- CreateIndex
CREATE UNIQUE INDEX "CrmMarketplaceShop_channelId_key" ON "CrmMarketplaceShop"("channelId");

-- CreateIndex
CREATE UNIQUE INDEX "CrmMarketplaceShop_platform_shopId_key" ON "CrmMarketplaceShop"("platform", "shopId");

-- CreateIndex
CREATE UNIQUE INDEX "CrmContact_noWhatsapp_key" ON "CrmContact"("noWhatsapp");

-- CreateIndex
CREATE UNIQUE INDEX "CrmContact_waUserId_key" ON "CrmContact"("waUserId");

-- CreateIndex
CREATE UNIQUE INDEX "CrmContact_instagramId_key" ON "CrmContact"("instagramId");

-- CreateIndex
CREATE UNIQUE INDEX "CrmContact_shopeeBuyerId_key" ON "CrmContact"("shopeeBuyerId");

-- CreateIndex
CREATE UNIQUE INDEX "CrmContact_tiktokBuyerId_key" ON "CrmContact"("tiktokBuyerId");

-- CreateIndex
CREATE INDEX "CrmContact_category_lastUpdated_idx" ON "CrmContact"("category", "lastUpdated");

-- CreateIndex
CREATE INDEX "CrmConversation_status_lastMessageAt_idx" ON "CrmConversation"("status", "lastMessageAt");

-- CreateIndex
CREATE INDEX "CrmConversation_lastMessageAt_idx" ON "CrmConversation"("lastMessageAt");

-- CreateIndex
CREATE UNIQUE INDEX "CrmConversation_channelId_contactId_key" ON "CrmConversation"("channelId", "contactId");

-- CreateIndex
CREATE UNIQUE INDEX "CrmMessage_externalMessageId_key" ON "CrmMessage"("externalMessageId");

-- CreateIndex
CREATE INDEX "CrmMessage_conversationId_createdAt_idx" ON "CrmMessage"("conversationId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "CrmSnippet_shortcut_key" ON "CrmSnippet"("shortcut");

-- CreateIndex
CREATE INDEX "CrmTemplate_status_idx" ON "CrmTemplate"("status");

-- CreateIndex
CREATE UNIQUE INDEX "CrmTemplate_channelId_name_language_key" ON "CrmTemplate"("channelId", "name", "language");

-- CreateIndex
CREATE INDEX "CrmBroadcast_status_scheduledAt_idx" ON "CrmBroadcast"("status", "scheduledAt");

-- CreateIndex
CREATE INDEX "CrmBroadcast_createdAt_idx" ON "CrmBroadcast"("createdAt");

-- CreateIndex
CREATE INDEX "CrmBroadcastRecipient_broadcastId_status_idx" ON "CrmBroadcastRecipient"("broadcastId", "status");

-- CreateIndex
CREATE INDEX "CrmBroadcastRecipient_externalMessageId_idx" ON "CrmBroadcastRecipient"("externalMessageId");

-- CreateIndex
CREATE UNIQUE INDEX "CrmBroadcastRecipient_broadcastId_contactId_key" ON "CrmBroadcastRecipient"("broadcastId", "contactId");

-- CreateIndex
CREATE INDEX "CrmKnowledgeDocument_type_createdAt_idx" ON "CrmKnowledgeDocument"("type", "createdAt");

-- CreateIndex
CREATE INDEX "CrmKnowledgeDocument_vectorStatus_idx" ON "CrmKnowledgeDocument"("vectorStatus");

-- CreateIndex
CREATE INDEX "CrmKnowledgeChunk_documentId_position_idx" ON "CrmKnowledgeChunk"("documentId", "position");

-- CreateIndex
CREATE INDEX "CrmReplyGuardLog_channelId_createdAt_idx" ON "CrmReplyGuardLog"("channelId", "createdAt");

-- AddForeignKey
ALTER TABLE "Session" ADD CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PasswordReset" ADD CONSTRAINT "PasswordReset_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmChannel" ADD CONSTRAINT "CrmChannel_agentConfigId_fkey" FOREIGN KEY ("agentConfigId") REFERENCES "CrmAiAgent"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmMarketplaceShop" ADD CONSTRAINT "CrmMarketplaceShop_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "CrmChannel"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmConversation" ADD CONSTRAINT "CrmConversation_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "CrmContact"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmConversation" ADD CONSTRAINT "CrmConversation_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "CrmChannel"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmMessage" ADD CONSTRAINT "CrmMessage_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "CrmConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmTemplate" ADD CONSTRAINT "CrmTemplate_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "CrmChannel"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmBroadcast" ADD CONSTRAINT "CrmBroadcast_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "CrmTemplate"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmBroadcast" ADD CONSTRAINT "CrmBroadcast_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "CrmChannel"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmBroadcastRecipient" ADD CONSTRAINT "CrmBroadcastRecipient_broadcastId_fkey" FOREIGN KEY ("broadcastId") REFERENCES "CrmBroadcast"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmBroadcastRecipient" ADD CONSTRAINT "CrmBroadcastRecipient_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "CrmContact"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmKnowledgeChunk" ADD CONSTRAINT "CrmKnowledgeChunk_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "CrmKnowledgeDocument"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmReplyGuardLog" ADD CONSTRAINT "CrmReplyGuardLog_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "CrmChannel"("id") ON DELETE CASCADE ON UPDATE CASCADE;

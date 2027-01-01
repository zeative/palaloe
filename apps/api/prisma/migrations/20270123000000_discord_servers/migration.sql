-- Whom a message on Discord tags, and whether a program wrote it.
ALTER TABLE "CrmMessage" ADD COLUMN "discord" JSONB;

-- What was thrown away here stays away when a channel is read again.
ALTER TABLE "CrmConversation" ADD COLUMN "clearedAt" TIMESTAMP(3);

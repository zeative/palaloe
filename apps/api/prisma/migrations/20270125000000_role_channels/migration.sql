-- AlterTable
ALTER TABLE "TeamRole" ADD COLUMN     "allChannels" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "channelIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "closed" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "CrmConversation" ADD COLUMN     "within" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- Where each chat on Discord is. Of a channel only Discord can say: "?" until the bot is
-- connected again, and nobody whom something there is closed to sees it till then.
UPDATE "CrmConversation" AS chat
SET "within" = CASE
  WHEN contact."isGroup" THEN ARRAY['?']
  ELSE ARRAY['dm:' || chat."channelId"]
END
FROM "CrmContact" AS contact
WHERE contact."id" = chat."contactId" AND chat."platform" = 'DISCORD';

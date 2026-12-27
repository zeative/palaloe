-- AlterEnum
ALTER TYPE "CrmPlatform" ADD VALUE 'TIKTOK';

-- Stages: the fixed ones become the owner's own, to rename or throw away.
CREATE TABLE "CrmStage" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "colour" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CrmStage_pkey" PRIMARY KEY ("id")
);
INSERT INTO "CrmStage" ("id", "name", "colour", "position") VALUES
    ('NEW_LEAD', 'New lead', 'blue', 0),
    ('IN_CONTACT', 'In contact', 'orange', 1),
    ('CALL_BOOKED', 'Call booked', 'violet', 2),
    ('CALL_FINISHED', 'Call finished', 'teal', 3),
    ('CALL_CANCELED', 'Call canceled', 'stone', 4),
    ('WON', 'Won', 'lime', 5),
    ('LOST', 'Lost', 'coral', 6);

ALTER TABLE "CrmContact" RENAME COLUMN "label" TO "stageId";
ALTER TABLE "CrmContact" ALTER COLUMN "stageId" TYPE TEXT USING "stageId"::TEXT;
ALTER TABLE "CrmContact" ADD COLUMN "tiktokId" TEXT, ADD COLUMN "tiktokUsername" TEXT;
CREATE UNIQUE INDEX "CrmContact_tiktokId_key" ON "CrmContact"("tiktokId");
CREATE INDEX "CrmContact_stageId_idx" ON "CrmContact"("stageId");
CREATE INDEX "CrmContact_tags_idx" ON "CrmContact" USING GIN ("tags");
ALTER TABLE "CrmContact" ADD CONSTRAINT "CrmContact_stageId_fkey" FOREIGN KEY ("stageId") REFERENCES "CrmStage"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "CrmBroadcast" RENAME COLUMN "filterLabels" TO "filterStages";
ALTER TABLE "CrmBroadcast" ALTER COLUMN "filterStages" DROP DEFAULT;
ALTER TABLE "CrmBroadcast" ALTER COLUMN "filterStages" TYPE TEXT[] USING "filterStages"::TEXT[];
ALTER TABLE "CrmBroadcast" ALTER COLUMN "filterStages" SET DEFAULT ARRAY[]::TEXT[];
DROP TYPE "CrmContactLabel";

-- CreateTable
CREATE TABLE "CrmTag" (
    "name" TEXT NOT NULL,
    "colour" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CrmTag_pkey" PRIMARY KEY ("name")
);

-- CreateTable
CREATE TABLE "CrmAutomation" (
    "id" TEXT NOT NULL,
    "trigger" TEXT NOT NULL,
    "conditions" JSONB NOT NULL DEFAULT '[]',
    "actions" JSONB NOT NULL,
    "posts" JSONB NOT NULL DEFAULT '[]',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "runs" INTEGER NOT NULL DEFAULT 0,
    "problem" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CrmAutomation_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "CrmAutomation_trigger_isActive_idx" ON "CrmAutomation"("trigger", "isActive");

-- CreateTable
CREATE TABLE "CrmAutomationRun" (
    "automationId" TEXT NOT NULL,
    "contactId" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CrmAutomationRun_pkey" PRIMARY KEY ("automationId","contactId")
);
ALTER TABLE "CrmAutomationRun" ADD CONSTRAINT "CrmAutomationRun_automationId_fkey" FOREIGN KEY ("automationId") REFERENCES "CrmAutomation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CrmAutomationRun" ADD CONSTRAINT "CrmAutomationRun_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "CrmContact"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- What answered comments becomes an automation like any other.
INSERT INTO "CrmAutomation" ("id", "trigger", "conditions", "actions", "posts", "isActive", "runs", "problem", "createdAt", "updatedAt")
SELECT
    "id",
    'comment',
    CASE WHEN cardinality("words") > 0
        THEN jsonb_build_array(jsonb_build_object('field', 'words', 'is', true, 'values', to_jsonb("words")))
        ELSE '[]'::jsonb END
    || CASE WHEN "postId" IS NOT NULL
        THEN jsonb_build_array(jsonb_build_object('field', 'post', 'is', true, 'values', jsonb_build_array(jsonb_build_object('channelId', "channelId", 'id', "postId"))))
        ELSE jsonb_build_array(jsonb_build_object('field', 'account', 'is', true, 'values', jsonb_build_array("channelId"))) END,
    jsonb_build_array(jsonb_build_object('type', 'message', 'text', "message"))
    || CASE WHEN "reply" IS NOT NULL
        THEN jsonb_build_array(jsonb_build_object('type', 'comment', 'text', left("reply", 150)))
        ELSE '[]'::jsonb END,
    CASE WHEN jsonb_typeof("post") = 'object'
        THEN jsonb_build_array("post" || jsonb_build_object('channelId', "channelId"))
        ELSE '[]'::jsonb END,
    "isActive", "sent", "problem", "createdAt", "updatedAt"
FROM "CrmCommentRule";
DROP TABLE "CrmCommentRule";

ALTER TABLE "CrmMessage" ADD COLUMN "isAutomatic" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "CrmAnsweredComment" RENAME TO "CrmComment";
ALTER TABLE "CrmComment" RENAME CONSTRAINT "CrmAnsweredComment_pkey" TO "CrmComment_pkey";
ALTER TABLE "CrmComment"
    ADD COLUMN "postId" TEXT,
    ADD COLUMN "text" TEXT,
    ADD COLUMN "mayMessage" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN "answeredAt" TIMESTAMP(3);
CREATE INDEX "CrmComment_createdAt_idx" ON "CrmComment"("createdAt");

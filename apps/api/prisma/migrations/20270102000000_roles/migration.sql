-- CreateTable
CREATE TABLE "TeamRole" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "access" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TeamRole_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TeamRole_name_key" ON "TeamRole"("name");

-- The roles an install starts with (DEFAULT_ROLES). The first two are those people
-- have now, and may do what they could.
INSERT INTO "TeamRole" ("id", "name", "access", "createdAt", "updatedAt") VALUES
  ('OWNER', 'Owner', '{}', CURRENT_TIMESTAMP + INTERVAL '0 milliseconds', CURRENT_TIMESTAMP),
  ('ADMIN', 'Admin', '{"inbox":"edit","calls":"edit","contacts":"edit","labels":"edit","snippets":"edit","campaigns":"edit","automations":"edit","dashboard":"view","ai":"edit","knowledge":"edit","connections":"view","team":"view","app":"none"}', CURRENT_TIMESTAMP + INTERVAL '1 milliseconds', CURRENT_TIMESTAMP),
  ('MANAGER', 'Manager', '{"inbox":"edit","calls":"edit","contacts":"edit","labels":"edit","snippets":"edit","campaigns":"edit","automations":"edit","dashboard":"view","ai":"view","knowledge":"edit","connections":"view","team":"edit","app":"none"}', CURRENT_TIMESTAMP + INTERVAL '2 milliseconds', CURRENT_TIMESTAMP),
  ('AGENT', 'Agent', '{"inbox":"edit","calls":"edit","contacts":"edit","labels":"view","snippets":"edit","campaigns":"none","automations":"none","dashboard":"none","ai":"none","knowledge":"view","connections":"none","team":"none","app":"none"}', CURRENT_TIMESTAMP + INTERVAL '3 milliseconds', CURRENT_TIMESTAMP),
  ('MARKETING', 'Marketing', '{"inbox":"view","calls":"none","contacts":"edit","labels":"edit","snippets":"view","campaigns":"edit","automations":"edit","dashboard":"view","ai":"none","knowledge":"view","connections":"none","team":"none","app":"none"}', CURRENT_TIMESTAMP + INTERVAL '4 milliseconds', CURRENT_TIMESTAMP),
  ('TRAINER', 'AI trainer', '{"inbox":"view","calls":"none","contacts":"none","labels":"none","snippets":"view","campaigns":"none","automations":"none","dashboard":"view","ai":"edit","knowledge":"edit","connections":"none","team":"none","app":"none"}', CURRENT_TIMESTAMP + INTERVAL '5 milliseconds', CURRENT_TIMESTAMP),
  ('VIEWER', 'Viewer', '{"inbox":"view","calls":"view","contacts":"view","labels":"view","snippets":"view","campaigns":"view","automations":"view","dashboard":"view","ai":"view","knowledge":"view","connections":"none","team":"none","app":"none"}', CURRENT_TIMESTAMP + INTERVAL '6 milliseconds', CURRENT_TIMESTAMP);

-- AlterTable
ALTER TABLE "User" ALTER COLUMN "role" DROP DEFAULT;
ALTER TABLE "User" ALTER COLUMN "role" SET DATA TYPE TEXT USING "role"::text;

-- DropEnum
DROP TYPE "Role";

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_role_fkey" FOREIGN KEY ("role") REFERENCES "TeamRole"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

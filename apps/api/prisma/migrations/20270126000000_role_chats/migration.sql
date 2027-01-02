-- What each chat is in that is not on Discord: with one person or a group, and itself.
UPDATE "CrmConversation" AS chat
SET "within" = ARRAY[
  CASE WHEN contact."isGroup" THEN 'group:' ELSE 'dm:' END || chat."channelId",
  'chat:' || chat."id"
]
FROM "CrmContact" AS contact
WHERE contact."id" = chat."contactId" AND chat."platform" <> 'DISCORD';

-- Channels are chosen for a role only. Whoever was kept to some keeps exactly those: by
-- their role, when everyone with it was kept to the same, or else by a copy of it.
DO $$
DECLARE
  kept RECORD;
  title TEXT;
  free TEXT;
  tries INT;
  copy TEXT;
BEGIN
  FOR kept IN
    SELECT
      person."role",
      places.ids,
      places.names,
      array_agg(person."id") AS people,
      (SELECT count(*) FROM "User" AS anyone WHERE anyone."role" = person."role") AS everyone
    FROM "User" AS person
    JOIN "TeamRole" AS role ON role."id" = person."role"
    CROSS JOIN LATERAL (
      SELECT
        COALESCE(array_agg(channel."id" ORDER BY channel."id"), ARRAY[]::TEXT[]) AS ids,
        string_agg(channel."name", ' + ' ORDER BY channel."id") AS names
      FROM "CrmChannel" AS channel
      WHERE channel."id" = ANY(person."channelIds")
        AND (role."allChannels" OR channel."id" = ANY(role."channelIds"))
    ) AS places
    WHERE NOT person."allChannels" AND person."role" <> 'OWNER'
      -- Those their role leaves them anyway change nothing.
      AND (role."allChannels" OR EXISTS (
        SELECT 1 FROM "CrmChannel" AS channel
        WHERE channel."id" = ANY(role."channelIds")
          AND channel."id" <> ALL(person."channelIds")
      ))
    GROUP BY person."role", places.ids, places.names
  LOOP
    IF cardinality(kept.people) = kept.everyone THEN
      UPDATE "TeamRole"
      SET "allChannels" = false, "channelIds" = kept.ids, "updatedAt" = now()
      WHERE "id" = kept."role";
      CONTINUE;
    END IF;

    SELECT left(role."name" || COALESCE(': ' || kept.names, ' 2'), 40) INTO title
    FROM "TeamRole" AS role WHERE role."id" = kept."role";
    free := title;
    tries := 1;
    WHILE EXISTS (SELECT 1 FROM "TeamRole" WHERE "name" = free) LOOP
      tries := tries + 1;
      free := left(title, 36) || ' ' || tries;
    END LOOP;

    copy := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 26));
    INSERT INTO "TeamRole"
      ("id", "name", "access", "allChannels", "channelIds", "closed", "updatedAt")
    SELECT copy, free, role."access", false, kept.ids, role."closed", now()
    FROM "TeamRole" AS role WHERE role."id" = kept."role";
    UPDATE "User" SET "role" = copy WHERE "id" = ANY(kept.people);
  END LOOP;
END $$;

-- AlterTable
ALTER TABLE "User" DROP COLUMN "allChannels",
DROP COLUMN "channelIds";

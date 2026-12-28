-- What was sent on Instagram was kept under the ID that sending it answers, and
-- once more under the webhook's (src/pkg/meta/instagram-id.ts). Each pair becomes
-- one: ours stays, as it knows who sent it, under the webhook's ID.
DO $$
DECLARE
  ours "CrmMessage";
  echo "CrmMessage";
  told TEXT;
BEGIN
  FOR ours IN
    SELECT * FROM "CrmMessage"
    -- new_ig_dm_item:
    WHERE "externalMessageId" ~ '^bmV3X2lnX2RtX2l0ZAW06[A-Za-z0-9]+$'
  LOOP
    BEGIN
      told := convert_from(
        decode(replace(replace(ours."externalMessageId", 'ZD', '='), 'ZA', 'Z'), 'base64'),
        'UTF8'
      );
      told := replace(
        encode(convert_to(substr(told, length('new_') + 1), 'UTF8'), 'base64'),
        E'\n', ''
      );
      told := replace(replace(told, 'Z', 'ZA'), '=', 'ZD');
    EXCEPTION WHEN data_exception THEN
      -- Not one of Meta's after all: it stays what it is.
      CONTINUE;
    END;

    SELECT * INTO echo FROM "CrmMessage"
    WHERE "externalMessageId" = told AND "conversationId" = ours."conversationId";
    IF FOUND THEN
      UPDATE "CrmMessage" SET "quotedMessageId" = ours."id"
      WHERE "quotedMessageId" = echo."id";
      -- What the customer did to it was noted on the other one.
      UPDATE "CrmMessage" SET
        "isDeleted" = ours."isDeleted" OR echo."isDeleted",
        "reactions" = CASE
          WHEN jsonb_typeof(echo."reactions") IS DISTINCT FROM 'array' THEN ours."reactions"
          WHEN jsonb_typeof(ours."reactions") IS DISTINCT FROM 'array' THEN echo."reactions"
          ELSE ours."reactions" || echo."reactions"
        END
      WHERE "id" = ours."id";
      DELETE FROM "CrmMessage" WHERE "id" = echo."id";
    END IF;

    UPDATE "CrmMessage" SET "externalMessageId" = told
    WHERE "id" = ours."id"
      AND NOT EXISTS (SELECT 1 FROM "CrmMessage" WHERE "externalMessageId" = told);
  END LOOP;
END $$;

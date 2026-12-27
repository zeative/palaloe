-- A WhatsApp group is a chat of its own, with a name in place of a customer.
ALTER TABLE "CrmContact" ADD COLUMN "isGroup" BOOLEAN NOT NULL DEFAULT false;

-- Who in the group wrote it, and who wrote what it answers.
ALTER TABLE "CrmMessage" ADD COLUMN "authorId" TEXT;
ALTER TABLE "CrmMessage" ADD COLUMN "authorName" TEXT;
ALTER TABLE "CrmMessage" ADD COLUMN "quotedAuthor" TEXT;

-- Whether a number linked by its QR code brings its groups along.
ALTER TABLE "CrmChannel" ADD COLUMN "groups" BOOLEAN NOT NULL DEFAULT true;

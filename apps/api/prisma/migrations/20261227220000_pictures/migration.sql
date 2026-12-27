-- Customers' pictures are kept here, small: the platforms' links stop working.
ALTER TABLE "CrmContact" ADD COLUMN "pictureCheckedAt" TIMESTAMP(3);

CREATE TABLE "CrmPicture" (
    "contactId" TEXT NOT NULL,
    "bytes" BYTEA NOT NULL,

    CONSTRAINT "CrmPicture_pkey" PRIMARY KEY ("contactId")
);

ALTER TABLE "CrmPicture" ADD CONSTRAINT "CrmPicture_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "CrmContact"("id") ON DELETE CASCADE ON UPDATE CASCADE;

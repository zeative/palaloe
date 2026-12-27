-- What people in a group look like. They are no contacts, only faces.
CREATE TABLE "CrmGroupMember" (
    "id" TEXT NOT NULL,
    "avatarUrl" TEXT,
    "picture" BYTEA,
    "pictureCheckedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CrmGroupMember_pkey" PRIMARY KEY ("id")
);

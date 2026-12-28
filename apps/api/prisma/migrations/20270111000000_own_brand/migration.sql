-- AlterTable
ALTER TABLE "Appearance" ADD COLUMN     "icon" BYTEA,
ADD COLUMN     "iconAt" TIMESTAMP(3),
ADD COLUMN     "linkText" TEXT,
ADD COLUMN     "linkTitle" TEXT,
ADD COLUMN     "logoDark" BYTEA,
ADD COLUMN     "logoDarkAt" TIMESTAMP(3),
ADD COLUMN     "preview" BYTEA,
ADD COLUMN     "previewAt" TIMESTAMP(3),
ADD COLUMN     "showGithub" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "signIn" BYTEA,
ADD COLUMN     "signInAt" TIMESTAMP(3),
ADD COLUMN     "tint" TEXT;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "allChannels" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "channelIds" TEXT[] DEFAULT ARRAY[]::TEXT[];

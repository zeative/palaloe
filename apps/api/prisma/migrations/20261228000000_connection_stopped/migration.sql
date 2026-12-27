-- A problem that stops an account altogether, such as a number that was signed out.
ALTER TABLE "Connection" ADD COLUMN "stopped" BOOLEAN NOT NULL DEFAULT false;

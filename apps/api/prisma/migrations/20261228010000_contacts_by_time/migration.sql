-- The list is by time, whatever the platform.
DROP INDEX "CrmContact_category_lastUpdated_idx";
CREATE INDEX "CrmContact_lastUpdated_idx" ON "CrmContact"("lastUpdated");

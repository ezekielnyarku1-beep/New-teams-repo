-- Run only once the code without cycles and due dates is live: removes what the old code read.
ALTER TABLE "Issue" DROP CONSTRAINT IF EXISTS "Issue_cycleId_fkey";
DROP INDEX IF EXISTS "Issue_cycleId_idx";
ALTER TABLE "Issue" DROP COLUMN "cycleId";
ALTER TABLE "Issue" DROP COLUMN "dueDate";
DROP TABLE "Cycle";
ALTER TABLE "Team" DROP COLUMN "cycleWeeks";
ALTER TABLE "Team" DROP COLUMN "cycleStartDate";

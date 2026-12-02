-- Members' history outlives deleted issues: activity and comments keep which issue (and team) they were about.
ALTER TABLE "Comment" DROP CONSTRAINT "Comment_issueId_fkey";
ALTER TABLE "IssueActivity" DROP CONSTRAINT "IssueActivity_issueId_fkey";

ALTER TABLE "Comment" ADD COLUMN "deletedAt" TIMESTAMP(3),
ADD COLUMN "issueKey" TEXT,
ADD COLUMN "issueTitle" TEXT,
ADD COLUMN "teamId" TEXT,
ALTER COLUMN "issueId" DROP NOT NULL;

ALTER TABLE "IssueActivity" ADD COLUMN "issueKey" TEXT,
ADD COLUMN "issueTitle" TEXT,
ADD COLUMN "teamId" TEXT,
ALTER COLUMN "issueId" DROP NOT NULL;

ALTER TABLE "Comment" ADD CONSTRAINT "Comment_issueId_fkey" FOREIGN KEY ("issueId") REFERENCES "Issue"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Comment" ADD CONSTRAINT "Comment_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "IssueActivity" ADD CONSTRAINT "IssueActivity_issueId_fkey" FOREIGN KEY ("issueId") REFERENCES "Issue"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "IssueActivity" ADD CONSTRAINT "IssueActivity_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- How far along an issue is, as a percentage.
ALTER TABLE "Issue" ADD COLUMN "progress" INTEGER;
ALTER TABLE "Issue" ADD CONSTRAINT "Issue_progress_range" CHECK ("progress" IS NULL OR ("progress" >= 0 AND "progress" <= 100));

-- Lets pages ask "has anything happened since?" cheaply, so open momentum pages refresh within seconds.
CREATE INDEX "IssueActivity_createdAt_idx" ON "IssueActivity"("createdAt");
CREATE INDEX "Comment_updatedAt_idx" ON "Comment"("updatedAt");

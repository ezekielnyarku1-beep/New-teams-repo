-- "In review" sits between "In progress" and "Done".
ALTER TYPE "IssueStatus" ADD VALUE 'IN_REVIEW' BEFORE 'DONE';

-- What kind of work an issue is. Existing issues become tasks.
CREATE TYPE "IssueType" AS ENUM ('FEATURE', 'BUG', 'TASK');
ALTER TABLE "Issue" ADD COLUMN "type" "IssueType" NOT NULL DEFAULT 'TASK';

-- Links and files shared on an issue.
CREATE TABLE "IssueLink" (
    "id" TEXT NOT NULL,
    "issueId" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "title" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "IssueLink_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "IssueAttachment" (
    "id" TEXT NOT NULL,
    "issueId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "contentType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,
    "uploadedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "IssueAttachment_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "IssueLink_issueId_idx" ON "IssueLink"("issueId");
CREATE INDEX "IssueAttachment_issueId_idx" ON "IssueAttachment"("issueId");

ALTER TABLE "IssueLink" ADD CONSTRAINT "IssueLink_issueId_fkey" FOREIGN KEY ("issueId") REFERENCES "Issue"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "IssueLink" ADD CONSTRAINT "IssueLink_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "IssueAttachment" ADD CONSTRAINT "IssueAttachment_issueId_fkey" FOREIGN KEY ("issueId") REFERENCES "Issue"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "IssueAttachment" ADD CONSTRAINT "IssueAttachment_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

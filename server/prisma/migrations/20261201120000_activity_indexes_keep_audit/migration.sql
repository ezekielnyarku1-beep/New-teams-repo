-- Activity pages, activity totals and team momentum filter by who acted and when.
CREATE INDEX "IssueActivity_actorId_createdAt_idx" ON "IssueActivity"("actorId", "createdAt");
CREATE INDEX "Comment_authorId_createdAt_idx" ON "Comment"("authorId", "createdAt");

-- Deleting a user no longer erases their audit entries; the delete is refused instead.
ALTER TABLE "AuditEntry" DROP CONSTRAINT "AuditEntry_actorId_fkey";
ALTER TABLE "AuditEntry" ADD CONSTRAINT "AuditEntry_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

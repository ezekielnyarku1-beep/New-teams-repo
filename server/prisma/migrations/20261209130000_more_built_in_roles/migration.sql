-- Two more built-in roles: Lead and Auditor (see systemRoles in src/permissions.js).
-- Only adds rows, so the code already live keeps working. A role someone made with one of these names keeps its
-- people and permissions, and is renamed "<name> (custom)" so the built-in one can take the name.

UPDATE "WorkspaceRole"
SET "name" = "name" || ' (custom)', "updatedAt" = CURRENT_TIMESTAMP
WHERE "key" IS NULL AND lower("name") IN ('lead', 'auditor');

INSERT INTO "WorkspaceRole" ("id", "key", "name", "description", "permissions", "updatedAt") VALUES
  ('role_lead', 'lead', 'Lead', 'Runs a team: everything a Member does, plus projects, labels, team momentum and removing anyone’s issues or comments.',
    ARRAY['issue.view', 'issue.create', 'issue.edit', 'issue.assign', 'issue.delete', 'comment.write', 'project.view', 'project.manage', 'activity.view', 'momentum.view', 'labels.manage', 'content.moderate'], CURRENT_TIMESTAMP),
  ('role_auditor', 'auditor', 'Auditor', 'Checks what happened: the audit log, people’s activity and team momentum, but no issues.',
    ARRAY['activity.view', 'momentum.view', 'audit.view'], CURRENT_TIMESTAMP)
ON CONFLICT ("id") DO NOTHING;

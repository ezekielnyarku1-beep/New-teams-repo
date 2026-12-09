-- The built-in Auditor sees only the audit log: no team momentum, no people's activity, no issues.

UPDATE "WorkspaceRole"
SET "permissions" = ARRAY['audit.view'],
    "description" = 'Checks what happened in the audit log, and nothing else.',
    "updatedAt" = CURRENT_TIMESTAMP
WHERE "id" = 'role_auditor';

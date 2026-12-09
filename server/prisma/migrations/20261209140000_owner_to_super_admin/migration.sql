-- The Owner role is now called Super admin (its key stays "owner", so access doesn't change). Admin's description
-- follows, and both lose the old mention of the workspace. A role someone made called "Super admin" keeps its people
-- and permissions, and is renamed "Super admin (custom)" so the built-in one can take the name.

UPDATE "WorkspaceRole"
SET "name" = "name" || ' (custom)', "updatedAt" = CURRENT_TIMESTAMP
WHERE "key" IS NULL AND lower("name") = 'super admin';

UPDATE "WorkspaceRole"
SET "name" = 'Super admin', "description" = 'Full control, including managing admins and exporting the audit log.', "updatedAt" = CURRENT_TIMESTAMP
WHERE "id" = 'role_owner';

UPDATE "WorkspaceRole"
SET "description" = 'Everything except managing super admins and exporting the audit log.', "updatedAt" = CURRENT_TIMESTAMP
WHERE "id" = 'role_admin';

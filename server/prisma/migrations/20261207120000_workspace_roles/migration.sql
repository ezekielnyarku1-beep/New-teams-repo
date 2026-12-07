-- One role per person. Roles live in one table: Owner, Admin, Member and Viewer are built in, admins add their own.
-- Only adds: the old "role" and "accessRoleId" columns and the AccessRole table stay until the code that read them is
-- gone from the live site (see prisma/deferred-migrations).

CREATE TABLE "WorkspaceRole" (
    "id" TEXT NOT NULL,
    "key" TEXT,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "permissions" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "WorkspaceRole_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "WorkspaceRole_key_key" ON "WorkspaceRole"("key");
CREATE UNIQUE INDEX "WorkspaceRole_name_key" ON "WorkspaceRole"("name");

-- Owner and Admin take their permissions from the code, so theirs stay empty here.
INSERT INTO "WorkspaceRole" ("id", "key", "name", "description", "permissions", "updatedAt") VALUES
  ('role_owner', 'owner', 'Owner', 'Full control, including managing admins and the workspace.', ARRAY[]::TEXT[], CURRENT_TIMESTAMP),
  ('role_admin', 'admin', 'Admin', 'Everything except managing owners and the workspace.', ARRAY[]::TEXT[], CURRENT_TIMESTAMP),
  ('role_member', 'member', 'Member', 'Works on issues in their teams. New people get this role.',
    ARRAY['issue.view', 'issue.create', 'issue.edit', 'issue.assign', 'issue.delete', 'comment.write', 'project.view', 'activity.view'], CURRENT_TIMESTAMP),
  ('role_viewer', 'viewer', 'Viewer', 'Can look at issues and projects in their teams, but not change them.',
    ARRAY['issue.view', 'project.view'], CURRENT_TIMESTAMP);

-- Each access level becomes a role with the same name. Page levels turn into permissions; levels saved by the first
-- version (only on/off switches) are read the way the app read them.
INSERT INTO "WorkspaceRole" ("id", "name", "description", "permissions", "updatedAt")
SELECT 'role_c_' || r."id",
  CASE WHEN lower(r."name") IN ('owner', 'admin', 'member', 'viewer') THEN r."name" || ' (custom)' ELSE r."name" END,
  r."description",
  array_remove(ARRAY[
    CASE WHEN l.issues IN ('view', 'edit') OR l.overview = 'view' THEN 'issue.view' END,
    CASE WHEN l.issues = 'edit' AND COALESCE(r."permissions"->>'create', 'true') <> 'false' THEN 'issue.create' END,
    CASE WHEN l.issues = 'edit' AND COALESCE(r."permissions"->>'edit', 'true') <> 'false' THEN 'issue.edit' END,
    CASE WHEN l.issues = 'edit' AND COALESCE(r."permissions"->>'assign', 'true') <> 'false' THEN 'issue.assign' END,
    CASE WHEN l.issues = 'edit' AND COALESCE(r."permissions"->>'delete', 'true') <> 'false' THEN 'issue.delete' END,
    CASE WHEN l.issues = 'edit' AND COALESCE(r."permissions"->>'edit', 'true') <> 'false' THEN 'comment.write' END,
    CASE WHEN l.projects = 'view' THEN 'project.view' END,
    CASE WHEN l.people = 'view' THEN 'activity.view' END,
    CASE WHEN l.momentum = 'view' THEN 'momentum.view' END,
    CASE WHEN l.audit = 'view' THEN 'audit.view' END
  ], NULL),
  CURRENT_TIMESTAMP
FROM "AccessRole" r
CROSS JOIN LATERAL (SELECT
  CASE WHEN r."permissions" ? 'issues' THEN r."permissions"->>'overview' ELSE 'view' END AS overview,
  CASE WHEN r."permissions" ? 'issues' THEN r."permissions"->>'issues'
       WHEN COALESCE(r."permissions"->>'create', 'true') <> 'false' OR COALESCE(r."permissions"->>'edit', 'true') <> 'false'
         OR COALESCE(r."permissions"->>'assign', 'true') <> 'false' OR COALESCE(r."permissions"->>'delete', 'true') <> 'false' THEN 'edit'
       ELSE 'view' END AS issues,
  CASE WHEN r."permissions" ? 'issues' THEN r."permissions"->>'projects' ELSE 'view' END AS projects,
  CASE WHEN r."permissions" ? 'issues' THEN r."permissions"->>'people'
       WHEN r."permissions"->>'activity' = 'false' THEN 'none' ELSE 'view' END AS people,
  CASE WHEN r."permissions" ? 'issues' THEN r."permissions"->>'momentum' ELSE 'none' END AS momentum,
  CASE WHEN r."permissions" ? 'issues' THEN r."permissions"->>'audit' ELSE 'none' END AS audit
) l;

-- The default lets the old code keep adding people (as Members) until the new code is live.
ALTER TABLE "User" ADD COLUMN "roleId" TEXT NOT NULL DEFAULT 'role_member';
UPDATE "User" SET "roleId" = CASE "role"::text
  WHEN 'SUPER_ADMIN' THEN 'role_owner'
  WHEN 'ADMIN' THEN 'role_admin'
  ELSE COALESCE('role_c_' || "accessRoleId", 'role_member') END;
CREATE INDEX "User_roleId_idx" ON "User"("roleId");
ALTER TABLE "User" ADD CONSTRAINT "User_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "WorkspaceRole"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

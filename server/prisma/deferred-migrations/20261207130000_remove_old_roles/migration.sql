-- Run only once the code using WorkspaceRole is live: removes what the old code read.
ALTER TABLE "User" DROP CONSTRAINT IF EXISTS "User_accessRoleId_fkey";
DROP INDEX IF EXISTS "User_accessRoleId_idx";
ALTER TABLE "User" DROP COLUMN "accessRoleId";
ALTER TABLE "User" DROP COLUMN "role";
DROP TABLE "_AccessRoleToProject";
DROP TABLE "AccessRole";
DROP TYPE "Role";

-- Each person's own permission switches are replaced by custom roles: a role sets which pages someone can open and
-- what they can do there. Members without a role have normal member access.
ALTER TABLE "User" DROP COLUMN "permissions";

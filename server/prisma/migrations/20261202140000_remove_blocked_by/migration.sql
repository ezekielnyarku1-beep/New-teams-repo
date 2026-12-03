-- "Blocked by" links are removed from the app, with their history entries.
DROP TABLE "IssueBlock";
DELETE FROM "IssueActivity" WHERE "field" = 'blockedBy';

-- GitHub App support. Additive: no existing data is changed or removed.
-- Run once, before the new version is deployed.
ALTER TABLE "GitHubAccount" ADD COLUMN IF NOT EXISTS "refreshToken" TEXT;
ALTER TABLE "GitHubAccount" ADD COLUMN IF NOT EXISTS "tokenExpiresAt" TIMESTAMP(3);
ALTER TABLE "Project" ADD COLUMN IF NOT EXISTS "prChecksEnabled" BOOLEAN NOT NULL DEFAULT false;

-- Keep pull request checks on for projects that already use them.
UPDATE "Project" SET "prChecksEnabled" = true
WHERE "id" IN (SELECT "projectId" FROM "Analysis" WHERE "pullRequestNumber" IS NOT NULL);

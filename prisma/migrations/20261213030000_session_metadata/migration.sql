-- Session rows gain metadata for the account page's active-session list.
-- Rows imported from the old sessions.db have no metadata and show as Unknown device.
ALTER TABLE "sessions" ADD COLUMN "userId" TEXT;
ALTER TABLE "sessions" ADD COLUMN "userAgent" TEXT;
ALTER TABLE "sessions" ADD COLUMN "ip" TEXT;
ALTER TABLE "sessions" ADD COLUMN "sessionStartedAt" DATETIME;
ALTER TABLE "sessions" ADD COLUMN "lastSeenAt" DATETIME;

CREATE INDEX "sessions_userId_idx" ON "sessions"("userId");

-- The old Notice table came from the removed cooldown bell. Its rows are legacy
-- and nothing reads them; replace it with the data-driven notice system.
DROP TABLE IF EXISTS "Notice";

CREATE TABLE "Notice" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "version" INTEGER NOT NULL DEFAULT 1,
    "kind" TEXT NOT NULL DEFAULT 'news',
    "title" TEXT,
    "body" TEXT NOT NULL,
    "imageUrl" TEXT,
    "imageAlt" TEXT,
    "priority" INTEGER NOT NULL DEFAULT 0,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "dismissible" BOOLEAN NOT NULL DEFAULT true,
    "startsAt" DATETIME,
    "endsAt" DATETIME,
    "audience" TEXT NOT NULL,
    "actionRows" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

CREATE INDEX "Notice_enabled_startsAt_endsAt_idx" ON "Notice"("enabled", "startsAt", "endsAt");

CREATE TABLE "NoticeState" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "noticeId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "firstSeenAt" DATETIME,
    "lastSeenAt" DATETIME,
    "displayCount" INTEGER NOT NULL DEFAULT 0,
    "snoozeUntil" DATETIME,
    "dismissedAt" DATETIME,
    "completedAt" DATETIME,
    CONSTRAINT "NoticeState_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "NoticeState_noticeId_fkey" FOREIGN KEY ("noticeId") REFERENCES "Notice" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "NoticeState_userId_noticeId_version_key" ON "NoticeState"("userId", "noticeId", "version");
CREATE INDEX "NoticeState_userId_idx" ON "NoticeState"("userId");

-- WebUI sessions move from the separate sessions.db file into the game database.
-- The column names match the old table so existing rows can be copied across unchanged.
CREATE TABLE "sessions" (
    "sid" TEXT NOT NULL PRIMARY KEY,
    "sess" TEXT NOT NULL,
    "expired" BIGINT NOT NULL
);

CREATE INDEX "sessions_expired_idx" ON "sessions"("expired");

-- Small key/value store for startup bookkeeping such as the catalog seed hash.
CREATE TABLE "AppMeta" (
    "key" TEXT NOT NULL PRIMARY KEY,
    "value" TEXT NOT NULL,
    "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

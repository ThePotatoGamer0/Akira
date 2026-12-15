CREATE TABLE "VerificationCode" (
    "codeHash" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "expiresAt" DATETIME NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX "VerificationCode_expiresAt_idx" ON "VerificationCode"("expiresAt");

-- The catalog has no duplicate variants; enforce the natural key the seeder assumes.
CREATE UNIQUE INDEX "CardVariant_characterId_name_key" ON "CardVariant"("characterId", "name");

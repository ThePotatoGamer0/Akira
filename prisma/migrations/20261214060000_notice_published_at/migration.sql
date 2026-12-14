ALTER TABLE "Notice" ADD COLUMN "publishedAt" DATETIME;
CREATE INDEX "Notice_publishedAt_idx" ON "Notice"("publishedAt");

ALTER TABLE "ScheduledMessage" ADD COLUMN IF NOT EXISTS "claimedAt" TIMESTAMP(3);
ALTER TABLE "ScheduledMessage" ADD COLUMN IF NOT EXISTS "attemptCount" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "ScheduledMessage" ADD COLUMN IF NOT EXISTS "lastError" TEXT;
CREATE INDEX IF NOT EXISTS "ScheduledMessage_claimedAt_idx" ON "ScheduledMessage"("claimedAt");

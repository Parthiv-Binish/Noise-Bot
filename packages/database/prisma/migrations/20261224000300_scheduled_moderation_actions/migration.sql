CREATE TABLE IF NOT EXISTS "ScheduledAction" (
  "id" TEXT NOT NULL,
  "guildId" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "targetId" TEXT NOT NULL,
  "actorId" TEXT NOT NULL,
  "executeAt" TIMESTAMP(3) NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "lastError" TEXT,
  "metadata" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completedAt" TIMESTAMP(3),
  CONSTRAINT "ScheduledAction_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "ScheduledAction_guildId_status_executeAt_idx" ON "ScheduledAction"("guildId", "status", "executeAt");
CREATE INDEX IF NOT EXISTS "ScheduledAction_targetId_kind_status_idx" ON "ScheduledAction"("targetId", "kind", "status");

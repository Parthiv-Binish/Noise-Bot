CREATE TABLE IF NOT EXISTS "ModerationCase" (
  "id" TEXT NOT NULL,
  "caseNumber" SERIAL NOT NULL,
  "guildId" TEXT NOT NULL,
  "targetId" TEXT NOT NULL,
  "moderatorId" TEXT NOT NULL,
  "type" TEXT NOT NULL,
  "reason" TEXT NOT NULL,
  "metadata" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ModerationCase_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "ModerationCase_caseNumber_key"
  ON "ModerationCase"("caseNumber");
CREATE INDEX IF NOT EXISTS "ModerationCase_guildId_targetId_createdAt_idx"
  ON "ModerationCase"("guildId", "targetId", "createdAt");
CREATE INDEX IF NOT EXISTS "ModerationCase_guildId_type_createdAt_idx"
  ON "ModerationCase"("guildId", "type", "createdAt");

CREATE TABLE IF NOT EXISTS "AuditEvent" (
  "id" TEXT NOT NULL,
  "guildId" TEXT NOT NULL,
  "actorId" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "targetId" TEXT,
  "metadata" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AuditEvent_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "AuditEvent_guildId_createdAt_idx"
  ON "AuditEvent"("guildId", "createdAt");

CREATE TABLE IF NOT EXISTS "GuildSettings" (
  "guildId" TEXT NOT NULL,
  "automod" JSONB,
  "tempVoiceLobbyId" TEXT,
  "tempVoiceCategoryId" TEXT,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "GuildSettings_pkey" PRIMARY KEY ("guildId")
);
CREATE TABLE IF NOT EXISTS "ScheduledMessage" (
  "id" TEXT NOT NULL,
  "guildId" TEXT NOT NULL,
  "channelId" TEXT NOT NULL,
  "content" TEXT NOT NULL,
  "sendAt" TIMESTAMP(3) NOT NULL,
  "sentAt" TIMESTAMP(3),
  "createdBy" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ScheduledMessage_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "ScheduledMessage_guildId_sendAt_sentAt_idx" ON "ScheduledMessage"("guildId", "sendAt", "sentAt");

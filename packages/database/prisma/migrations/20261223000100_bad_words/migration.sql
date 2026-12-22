CREATE TABLE "BadWord" (
  "id" TEXT NOT NULL,
  "guildId" TEXT NOT NULL,
  "word" TEXT NOT NULL,
  "language" TEXT NOT NULL DEFAULT 'custom',
  "createdBy" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "BadWord_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "BadWord_guildId_word_key" ON "BadWord"("guildId", "word");
CREATE INDEX "BadWord_guildId_createdAt_idx" ON "BadWord"("guildId", "createdAt");

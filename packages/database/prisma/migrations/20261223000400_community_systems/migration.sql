CREATE TABLE "CommunityItem" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "title" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "creatorId" TEXT NOT NULL,
    "targetId" TEXT,
    "channelId" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CommunityItem_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "CommunityVote" (
    "id" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "choice" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CommunityVote_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "XpProfile" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "xp" INTEGER NOT NULL DEFAULT 0,
    "level" INTEGER NOT NULL DEFAULT 0,
    "messages" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "XpProfile_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "CommunityItem_guildId_kind_status_createdAt_idx" ON "CommunityItem"("guildId","kind","status","createdAt");
CREATE INDEX "CommunityItem_guildId_creatorId_createdAt_idx" ON "CommunityItem"("guildId","creatorId","createdAt");
CREATE INDEX "CommunityItem_channelId_idx" ON "CommunityItem"("channelId");
CREATE UNIQUE INDEX "CommunityVote_itemId_userId_key" ON "CommunityVote"("itemId","userId");
CREATE INDEX "CommunityVote_itemId_choice_idx" ON "CommunityVote"("itemId","choice");
CREATE UNIQUE INDEX "XpProfile_guildId_userId_key" ON "XpProfile"("guildId","userId");
CREATE INDEX "XpProfile_guildId_xp_idx" ON "XpProfile"("guildId","xp");
ALTER TABLE "CommunityVote" ADD CONSTRAINT "CommunityVote_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "CommunityItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

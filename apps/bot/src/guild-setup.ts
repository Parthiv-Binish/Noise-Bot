import { ChannelType, PermissionFlagsBits, type Guild, type TextChannel } from "discord.js";
import { Prisma, type PrismaClient } from "@prisma/client";

const publicSpecs = [
  { name: "welcome", topic: "Welcome and getting started.", readOnly: true },
  { name: "rules", topic: "Community rules and safety.", readOnly: true },
  { name: "announcements", topic: "Official server announcements.", readOnly: true },
  { name: "bot-commands", topic: "Noise Bot slash command help.", readOnly: false },
  { name: "community", topic: "Community chat, celebrations and daily greetings.", readOnly: false },
  { name: "support", topic: "Use /ticket open to create a private support ticket.", readOnly: false }
] as const;

const normalizeName = (value: string) => value.normalize("NFKC").toLocaleLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "");
function nameDistance(a: string, b: string) {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { let previous = row[0]; row[0] = i; for (let j = 1; j <= b.length; j++) { const old = row[j]; row[j] = Math.min(row[j] + 1, row[j - 1] + 1, previous + (a[i - 1] === b[j - 1] ? 0 : 1)); previous = old; } }
  return row[b.length];
}
function findExistingName(guild: Guild, name: string, type: ChannelType) {
  const wanted = normalizeName(name);
  const channels = [...guild.channels.cache.values()].filter(channel => channel.type === type);
  const exact = channels.find(channel => normalizeName(channel.name) === wanted);
  if (exact) return exact;
  return channels.map(channel => ({ channel, distance: nameDistance(wanted, normalizeName(channel.name)) }))
    .filter(item => item.distance <= Math.max(1, Math.floor(wanted.length * 0.22)))
    .sort((a, b) => a.distance - b.distance)[0]?.channel ?? null;
}

const utility: Record<string, string> = {
  welcome: "👋 **Welcome to the server!**\n\nStart with <#RULES>, check announcements, and introduce yourself in the community. Need help? Use `/ticket open`. Have fun and treat everyone with respect.",
  rules: "📜 **Community rules**\n\n1. Respect every member. Harassment, hate speech and targeted abuse are not allowed.\n2. No spam, scams, malicious links or unsolicited advertising.\n3. Keep conversations in the appropriate channels.\n4. Do not share private information.\n5. Follow Discord Terms and Community Guidelines.\n6. Follow moderator instructions.\n\nModerators may remove content or restrict access to keep the community safe.",
  announcements: "📢 **Official announcements**\n\nImportant server updates, events and community notices will be posted here. Enable channel notifications to stay informed.",
  "bot-commands": "🤖 **Noise Bot · Quick guide**\n\n**Members**\n• `/ping` — check bot response\n• `/ticket open` — open private support\n• `/suggest` — submit an idea\n• `/report` — privately report an issue\n• `/poll` — create a poll\n• `/appeal` — appeal a moderation case\n• `/birthday set` — save your birthday\n• `/leaderboard` — view community XP\n\n**Moderators**\n• `/warn`, `/warnings`, `/timeout`, `/kick`, `/ban`, `/tempban`, `/unban`\n• `/lockdown`, `/unlockdown` — emergency text-channel controls\n• `/purge-user` — preview and clean messages\n• `/voice-disconnect` — disconnect a member or clear a voice channel\n• `/vc-access invite` — temporary private voice access\n• `/automod status`, `/badwords list` — inspect filters\n\nUse the web dashboard for server settings, member tools, logs and community management.",
  community: "💬 **Community space**\n\nShare gaming moments, celebrate wins, help other members and keep the conversation friendly. Daily greetings and birthday wishes may appear here.",
  support: "🎫 **Need assistance?**\n\nUse `/ticket open` to create a private support ticket. Only you and the support team can view your ticket.",
  "mod-logs": "🛡️ **Moderation audit channel**\n\nWarnings, timeouts, kicks, bans, AutoMod actions, appeals and ticket events are recorded here. Message contents are not copied into moderation metadata.",
  "server-logs": "⚙️ **Server activity and operations**\n\nChannel, role, member, voice, automation, scheduled-job and bot-worker events are recorded here for staff review.",
  "bot-status": "📡 **Noise Bot status**\n\nWorker startup and operational notices appear here. The dashboard overview also displays the latest database heartbeat."
};

async function getOrCreateText(guild: Guild, name: string, parentId: string, topic: string, readOnly: boolean, botId: string) {
  const existing = findExistingName(guild, name, ChannelType.GuildText) as TextChannel | null;
  if (existing) return existing;
  return guild.channels.create({
    name, type: ChannelType.GuildText, parent: parentId, topic,
    permissionOverwrites: readOnly ? [
      { id: guild.id, deny: [PermissionFlagsBits.SendMessages] },
      { id: botId, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory] }
    ] : undefined
  });
}

export async function ensureGuildSetup(guild: Guild, db: PrismaClient) {
  await guild.channels.fetch();
  const botMember = await guild.members.fetchMe();
  if (!botMember.permissions.has(PermissionFlagsBits.ManageChannels)) {
    console.warn("Noise Bot needs Manage Channels to create utility channels.", guild.id);
    return;
  }
  let publicCategory = findExistingName(guild, "COMMUNITY", ChannelType.GuildCategory);
  if (!publicCategory) publicCategory = await guild.channels.create({ name: "COMMUNITY", type: ChannelType.GuildCategory });
  const roles = await guild.roles.fetch();
  const staffRoles = [...roles.values()].filter(role => !role.managed && role.id !== guild.id && (
    role.permissions.has(PermissionFlagsBits.Administrator) || role.permissions.has(PermissionFlagsBits.ManageGuild) || role.permissions.has(PermissionFlagsBits.ModerateMembers) || role.permissions.has(PermissionFlagsBits.ManageMessages) || role.permissions.has(PermissionFlagsBits.BanMembers) || role.permissions.has(PermissionFlagsBits.KickMembers)
  ));
  let staffCategory = findExistingName(guild, "STAFF LOGS", ChannelType.GuildCategory);
  if (!staffCategory) staffCategory = await guild.channels.create({
    name: "STAFF LOGS", type: ChannelType.GuildCategory,
    permissionOverwrites: [
      { id: guild.id, deny: [PermissionFlagsBits.ViewChannel] },
      { id: botMember.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory] },
      ...staffRoles.map(role => ({ id: role.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory] }))
    ]
  });
  const channelIds: Record<string, string> = {};
  for (const spec of publicSpecs) {
    const channel = await getOrCreateText(guild, spec.name, publicCategory.id, spec.topic, spec.readOnly, botMember.id);
    channelIds[spec.name] = channel.id;
  }
  for (const name of ["mod-logs", "server-logs", "bot-status"]) {
    let channel = findExistingName(guild, name, ChannelType.GuildText) as TextChannel | null;
    if (!channel) channel = await guild.channels.create({ name, type: ChannelType.GuildText, parent: staffCategory.id });
    else if (channel.parentId !== staffCategory.id) await channel.setParent(staffCategory.id, { lockPermissions: false, reason: "Place Noise Bot staff logs in the private staff category" });
    await channel.permissionOverwrites.edit(guild.id, { ViewChannel: false }, { reason: "Keep Noise Bot staff logs private" });
    await channel.permissionOverwrites.edit(botMember.id, { ViewChannel: true, SendMessages: true, ReadMessageHistory: true }, { reason: "Allow Noise Bot to write staff logs" });
    for (const role of staffRoles) await channel.permissionOverwrites.edit(role.id, { ViewChannel: true, ReadMessageHistory: true }, { reason: "Allow moderation staff to view logs" });
    channelIds[name] = channel.id;
  }
  const settings = await db.guildSettings.findUnique({ where: { guildId: guild.id } });
  const config = (settings?.automod ?? {}) as Record<string, unknown>;
  const sentIds = { ...((config.setupMessageIds ?? {}) as Record<string, string>) };
  for (const [key, template] of Object.entries(utility)) {
    const channelId = channelIds[key];
    const channel = await guild.channels.fetch(channelId).catch(() => null);
    if (!channel || !channel.isTextBased() || !("send" in channel)) continue;
    const previousId = sentIds[key];
    const previous = previousId ? await channel.messages.fetch(previousId).catch(() => null) : null;
    if (!previous) {
      const message = template.replace("RULES", channelIds.rules);
      const posted = await channel.send({ content: message, allowedMentions: { parse: [] } });
      sentIds[key] = posted.id;
    }
  }
  const next: Record<string, unknown> = { ...config, setupComplete: true, setupMessageIds: sentIds };
  if (typeof next.enabled !== "boolean") next.enabled = true;
  if (typeof next.antiSpam !== "boolean") next.antiSpam = true;
  if (typeof next.repeatMessage !== "boolean") next.repeatMessage = true;
  if (typeof next.mentionSpam !== "boolean") next.mentionSpam = true;
  if (typeof next.antiRaid !== "boolean") next.antiRaid = true;
  if (typeof next.blockLinks !== "boolean") next.blockLinks = false;
  if (typeof next.maxMessages !== "number") next.maxMessages = 5;
  if (typeof next.windowSeconds !== "number") next.windowSeconds = 5;
  if (typeof next.maxRepeats !== "number") next.maxRepeats = 3;
  if (typeof next.maxMentions !== "number") next.maxMentions = 5;
  if (typeof next.communityDailyEnabled !== "boolean") next.communityDailyEnabled = true;
  if (!next.communityChannelId) next.communityChannelId = channelIds.community;
  if (!next.communityMorningTime) next.communityMorningTime = "08:00";
  if (!next.communityEveningTime) next.communityEveningTime = "19:00";
  await db.guildSettings.upsert({
    where: { guildId: guild.id },
    create: { guildId: guild.id, automod: JSON.parse(JSON.stringify(next)) as Prisma.InputJsonObject },
    update: { automod: JSON.parse(JSON.stringify(next)) as Prisma.InputJsonObject }
  });
  await db.auditEvent.create({ data: {
    guildId: guild.id, actorId: botMember.id, action: "SERVER_SETUP_RECONCILED",
    metadata: { channels: channelIds, setupComplete: true }
  } }).catch(error => console.error("Server setup audit failed", error));
  console.log("Noise Bot utility channels verified for " + guild.name, channelIds);
}
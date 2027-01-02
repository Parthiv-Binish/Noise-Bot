import "dotenv/config";
import { handleVcAccess, expireVcAccess } from "./vc-access.js";
import { ensureVcAccessPanel, handleVcRoleButton, handleVcRoleVoiceState, VC_ACCESS_BUTTON_ID } from "./vc-role-access.js";
import { startDashboardControls } from "./dashboard-controls.js";
import { ensureGuildSetup } from "./guild-setup.js";
import { ensureControlCentre, handleControlCentre } from "./control-centre.js";
import { createServer } from "node:http";
import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  EmbedBuilder,
  Client,
  Events,
  GatewayIntentBits,
  Message,
  PermissionFlagsBits,
  TextChannel
} from "discord.js";
import { Prisma, PrismaClient } from "@prisma/client";
import { commandDefinitions } from "./commands.js";
import { BUILTIN_BADWORD_COUNT, findBlockedTerm, getBuiltinBlockedWords } from "./badwords.js";

const prisma = new PrismaClient();
const token = process.env.DISCORD_TOKEN;
if (!token) throw new Error("DISCORD_TOKEN is required");

client.on("error", (error) => {
  console.error("Discord client error (contained; process remains online)", error);
});

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    ...(process.env.ENABLE_MESSAGE_CONTENT_INTENT === "true" ? [GatewayIntentBits.MessageContent] : []),
    ...(process.env.ENABLE_GUILD_MEMBERS_INTENT === "true" ? [GatewayIntentBits.GuildMembers] : []),
    GatewayIntentBits.GuildVoiceStates
  ]
});
const FOURTEEN_DAYS = 14 * 24 * 60 * 60 * 1000;
const normalizeDiscordChannelName = (value: string) => value.normalize("NFKC").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "");
function channelNameDistance(a: string, b: string) {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { let previous = row[0]; row[0] = i; for (let j = 1; j <= b.length; j++) { const old = row[j]; row[j] = Math.min(row[j] + 1, row[j - 1] + 1, previous + (a[i - 1] === b[j - 1] ? 0 : 1)); previous = old; } }
  return row[b.length];
}

async function recordCase(
  guildId: string,
  targetId: string,
  moderatorId: string,
  type: string,
  reason: string,
  metadata?: Record<string, unknown>
) {
  const result = await prisma.moderationCase.create({
    data: { guildId, targetId, moderatorId, type, reason, metadata: metadata as Prisma.InputJsonObject | undefined }
  });
  await prisma.auditEvent.create({
    data: {
      guildId,
      actorId: moderatorId,
      targetId,
      action: type,
      metadata: { caseNumber: result.caseNumber, ...(metadata ?? {}) } as Prisma.InputJsonObject
    }
  });
  await sendModerationLog(await client.guilds.fetch(guildId), type, targetId, moderatorId, reason, result.caseNumber).catch((error) => console.error("Case log delivery failed", error));
  return result;
}

async function findModerationLogChannel(guild: import("discord.js").Guild) {
  const configuredId = process.env.MOD_LOG_CHANNEL_ID;
  if (configuredId) {
    const configured = await guild.channels.fetch(configuredId).catch((error) => {
      console.error("Could not fetch MOD_LOG_CHANNEL_ID channel", error);
      return null;
    });
    if (configured && configured.isTextBased() && "send" in configured) return configured;
  }
  const channels = await guild.channels.fetch().catch((error) => {
    console.error("Could not fetch guild channels for moderation logging", error);
    return null;
  });
  const normalize = (value: string) => value.normalize("NFKC").toLowerCase().replace(/[\\uFE0E\\uFE0F]/g, "").replace(/[^a-z0-9]+/g, "");
  const expected = normalize("🛠〢ᴍᴏᴅꜱ-logs");
  const candidates = channels ? [...channels.values()] : [...guild.channels.cache.values()];
  const found = candidates.find((item) => item && item.isTextBased() && "send" in item && (
    normalize(item.name) === expected ||
    (normalize(item.name).includes("mods") && normalize(item.name).includes("logs")) ||
    (normalize(item.name).includes("mod") && normalize(item.name).includes("logs"))
  ));
  if (!found) console.error("Moderation log channel not found. Expected 🛠〢ᴍᴏᴅꜱ-logs; set MOD_LOG_CHANNEL_ID to the channel ID.", { guildId: guild.id, channelNames: candidates.filter(Boolean).map((item) => item!.name) });
  return found ?? null;
}

async function sendModerationLog(guild: import("discord.js").Guild, action: string, targetId: string, moderatorId: string, reason: string, caseNumber: number) {
  const logChannel = await findModerationLogChannel(guild);
  if (!logChannel || !logChannel.isTextBased() || !("send" in logChannel)) return;
  const embed = new EmbedBuilder()
    .setColor(action === "WARN" ? 0xF1C40F : 0xE74C3C)
    .setTitle("Moderation · " + action.replaceAll("_", " "))
    .addFields(
      { name: "Member", value: "<@!" + targetId + "> (`" + targetId + "`)", inline: true },
      { name: "Moderator", value: "<@!" + moderatorId + "> (`" + moderatorId + "`)", inline: true },
      { name: "Case", value: "#" + caseNumber, inline: true },
      { name: "Reason", value: reason.slice(0, 1024) || "No reason provided" }
    )
    .setTimestamp();
  await logChannel.send({ embeds: [embed], allowedMentions: { parse: [] } });
}


async function createTicketTranscript(guild: import("discord.js").Guild, channel: TextChannel, ticketId: string, title: string) {
  const messages: import("discord.js").Message[] = [];
  let before: string | undefined;
  for (let page = 0; page < 5; page++) {
    const batch = await channel.messages.fetch({ limit: 100, ...(before ? { before } : {}) });
    if (!batch.size) break;
    messages.push(...batch.values());
    before = batch.last()?.id;
    if (batch.size < 100 || !before) break;
  }
  messages.sort((a, b) => a.createdTimestamp - b.createdTimestamp);
  const lines = messages.map(message => {
    const files = [...message.attachments.values()].map(file => "[Attachment: " + file.name + "] " + file.url).join(" ");
    return "[" + new Date(message.createdTimestamp).toISOString() + "] " + message.author.tag + " (" + message.author.id + "): " + (message.cleanContent || "[no text]") + (files ? " " + files : "");
  });
  const transcript = "Noise Bot ticket transcript\nTicket: " + ticketId + "\nSubject: " + title + "\nChannel: " + channel.name + " (" + channel.id + ")\nMessages included: " + messages.length + "\n\n" + lines.join("\n");
  const file = new AttachmentBuilder(Buffer.from(transcript.slice(0, 180_000), "utf8"), { name: "ticket-" + ticketId + ".txt" });
  const allChannels = await guild.channels.fetch().catch(() => null);
  const destination = allChannels ? allChannels.find((item): item is TextChannel => Boolean(item && item.type === ChannelType.GuildText && item.name === "server-logs")) : undefined;
  const target: TextChannel = destination ?? channel;
  const posted = await target.send({ content: "**Ticket transcript archived** · " + title + " · <#" + channel.id + "> · " + messages.length + " messages.", files: [file], allowedMentions: { parse: [] } });
  return { messageId: posted.id, messageCount: messages.length, channelId: target.id };
}
async function sendBotActionLog(guild: import("discord.js").Guild, action: string, actorId: string, details: string, targetId?: string) {
  const allChannels = await guild.channels.fetch().catch(() => null);
  const destinationName = action.startsWith("BOT_") ? "bot-status" : "server-logs";
  const serverLog = allChannels ? [...allChannels.values()].find(item => item && item.name === destinationName && item.isTextBased() && "send" in item) : null;
  const channel = serverLog ?? await findModerationLogChannel(guild);
  if (!channel || !channel.isTextBased() || !("send" in channel)) return;
  const embed = new EmbedBuilder().setColor(0x5865F2).setTitle("Noise Bot · " + action.replaceAll("_", " ")).setDescription(details.slice(0, 4000)).addFields(
    { name: "Performed by", value: actorId === "system" ? "Discord event (actor not resolved)" : actorId === client.user?.id ? "Noise Bot" : "<@!" + actorId + ">", inline: true },
    ...(targetId ? [{ name: "Target", value: "<@!" + targetId + ">", inline: true }] : [])
  ).setTimestamp();
  await channel.send({ embeds: [embed], allowedMentions: { parse: [] } });
}

function hasPermission(interaction: { memberPermissions: { has: (permission: bigint) => boolean } | null }, permission: bigint) {
  return Boolean(interaction.memberPermissions?.has(permission));
}

async function canModerateTarget(guildId: string, actorId: string, targetId: string) {
  const [guild, actor, target] = await Promise.all([
    client.guilds.fetch(guildId),
    client.guilds.fetch(guildId).then((g) => g.members.fetch(actorId)),
    client.guilds.fetch(guildId).then((g) => g.members.fetch(targetId))
  ]);
  if (target.id === actorId || target.user.bot) return { allowed: false, reason: "You cannot moderate yourself or a bot." };
  if (actorId !== guild.ownerId && target.roles.highest.comparePositionTo(actor.roles.highest) >= 0) {
    return { allowed: false, reason: "Your highest role must be above the target member's highest role." };
  }
  return { allowed: true, reason: "" };
}


const spamWindows = new Map<string, number[]>();
const repeatedMessages = new Map<string, { value: string; count: number; timestamp: number }>();
const temporaryVoiceChannels = new Set<string>();
const customWordCache = new Map<string, { words: string[]; loadedAt: number }>();
async function getCustomBlockedWords(guildId: string): Promise<string[]> {
  const cached = customWordCache.get(guildId);
  if (!cached || Date.now() - cached.loadedAt > 20_000) {
    try {
      const rows = await prisma.badWord.findMany({ where: { guildId }, select: { word: true } });
      const words = rows.map(row => row.word);
      customWordCache.set(guildId, { words, loadedAt: Date.now() });
      return words;
    } catch (error) { console.error("Custom profanity dictionary refresh failed", error); }
  }
  return customWordCache.get(guildId)?.words ?? [];
}

const xpCooldown = new Map<string, number>();
client.on(Events.MessageCreate, async (message) => {
  if (!message.guild || message.author.bot || message.webhookId || message.content.trim().length < 2) return;
  const key = message.guild.id + ":" + message.author.id;
  const now = Date.now();
  if ((xpCooldown.get(key) ?? 0) > now) return;
  xpCooldown.set(key, now + 60_000);
  try {
    const gained = 10 + Math.floor(Math.random() * 6);
    const profile = await prisma.xpProfile.upsert({
      where: { guildId_userId: { guildId: message.guild.id, userId: message.author.id } },
      create: { guildId: message.guild.id, userId: message.author.id, xp: gained, messages: 1 },
      update: { xp: { increment: gained }, messages: { increment: 1 } }
    });
    const level = Math.floor(Math.sqrt(profile.xp / 100));
    if (level > profile.level) {
      await prisma.xpProfile.update({ where: { id: profile.id }, data: { level } });
      await message.channel.send({ content: "🎉 <@" + message.author.id + "> reached **Level " + level + "**! Keep it up.", allowedMentions: { users: [message.author.id] } }).catch(() => undefined);
    }
    if (xpCooldown.size > 20_000) for (const [entry, until] of xpCooldown) if (until < now) xpCooldown.delete(entry);
  } catch (error) { console.error("XP tracking failed", error); }
});

client.on(Events.MessageCreate, async (message) => {
  if (!message.guild || message.author.bot || message.webhookId) return;
  try {
    const settings = await prisma.guildSettings.findUnique({ where: { guildId: message.guild.id } });
    const config = (settings?.automod ?? {}) as {
      enabled?: boolean; bannedWords?: string[]; blockLinks?: boolean;
      antiSpam?: boolean; maxMessages?: number; windowSeconds?: number;
      repeatMessage?: boolean; maxRepeats?: number; mentionSpam?: boolean; maxMentions?: number;
    };
    if (!config.enabled) return;
    if (message.member?.permissions.has(PermissionFlagsBits.Administrator) || message.member?.permissions.has(PermissionFlagsBits.ManageMessages)) return;
    const content = message.content.toLowerCase();
    const customWords = await getCustomBlockedWords(message.guild.id);
    const blockedTerm = findBlockedTerm(message.content, [...(config.bannedWords ?? []), ...customWords]);
    const banned = blockedTerm !== null;
    const link = config.blockLinks === true && /https?:\/\/|www\.|discord\.gg\/|discord\.com\/invite\//i.test(message.content);
    const mentionSpam = config.mentionSpam === true && (message.mentions.users.size + message.mentions.roles.size) > Math.max(3, config.maxMentions ?? 5);
    const key = message.guild.id + ":" + message.author.id;
    const now = Date.now();
    const windowMs = Math.max(2, config.windowSeconds ?? 5) * 1000;
    const history = (spamWindows.get(key) ?? []).filter((time) => now - time < windowMs);
    history.push(now);
    spamWindows.set(key, history);
    if (spamWindows.size > 10_000) { for (const [entryKey, times] of spamWindows) if (!times.length || now - times[times.length - 1] > 60_000) spamWindows.delete(entryKey); }
    const spam = config.antiSpam === true && history.length > Math.max(2, config.maxMessages ?? 5);
    const normalized = content.replace(/\s+/g, " ").trim();
    const previous = repeatedMessages.get(key);
    const repeatCount = previous && previous.value === normalized && now - previous.timestamp < 30_000 ? previous.count + 1 : 1;
    repeatedMessages.set(key, { value: normalized, count: repeatCount, timestamp: now });
    if (repeatedMessages.size > 10_000) {
      for (const [entryKey, entry] of repeatedMessages) if (now - entry.timestamp > 60_000) repeatedMessages.delete(entryKey);
    }
    const repeated = config.repeatMessage === true && normalized.length > 0 && repeatCount >= Math.max(2, config.maxRepeats ?? 3);
    if (!banned && !link && !spam && !repeated && !mentionSpam) return;
    await message.delete().catch(() => undefined);
    const reason = banned ? "Blocked word (" + (blockedTerm ?? "built-in/custom") + ")" : link ? "Blocked link" : mentionSpam ? "Mention spam" : repeated ? "Repeated message" : "Anti-spam";
    await recordCase(message.guild.id, message.author.id, client.user?.id ?? "0", "AUTOMOD_DELETE", reason, {
      channelId: message.channelId, rule: reason
    }).catch((error) => console.error("Automod audit failed", error));
  } catch (error) {
    console.error("Automod processing failed", error);
  }
});

const recentJoins = new Map<string, number[]>();
client.on(Events.GuildMemberAdd, async (member) => {
  try {
    const settings = await prisma.guildSettings.findUnique({ where: { guildId: member.guild.id } });
    const config = (settings?.automod ?? {}) as { welcomeEnabled?: boolean; welcomeRules?: string; antiRaid?: boolean; autoRoleId?: string };
    await sendBotActionLog(member.guild, "MEMBER_JOINED", "system", "New member joined: " + member.user.tag + " (" + member.id + ").", member.id).catch(() => undefined);
    const now = Date.now();
    const joins = (recentJoins.get(member.guild.id) ?? []).filter((time) => now - time < 30_000);
    joins.push(now);
    recentJoins.set(member.guild.id, joins);
    if (config.antiRaid === true && joins.length >= 8) {
      await sendBotActionLog(member.guild, "ANTI_RAID_JOIN_BURST", client.user?.id ?? "0", "Join burst detected: " + joins.length + " members joined within 30 seconds. No automatic bans or kicks were applied.", member.id).catch(() => undefined);
    }
    if (config.autoRoleId) {
      const role = await member.guild.roles.fetch(config.autoRoleId).catch(() => null);
      if (role?.editable && !role.managed) {
        await member.roles.add(role, "Configured Noise Bot automatic join role").catch((error) => console.error("Automatic join role assignment failed", error));
        await sendBotActionLog(member.guild, "AUTO_ROLE_ASSIGNED", client.user?.id ?? "0", "Assigned automatic join role " + role.name + " to " + member.user.tag + ".", member.id).catch(() => undefined);
      }
    }
    if (config.welcomeEnabled !== true || !config.welcomeRules?.trim()) return;
    const message = [
      `Welcome to **${member.guild.name}**, ${member.user.username}!`,
      "",
      "Please read and follow our server rules:",
      config.welcomeRules.trim(),
      "",
      "If you have questions, please contact a moderator."
    ].join("\n");
    await member.send({ content: message, allowedMentions: { parse: [] } });
    await sendBotActionLog(member.guild, "WELCOME_DM_SENT", client.user?.id ?? "0", "Welcome rules DM delivered to " + member.user.tag + ".", member.id).catch((error) => console.error("Welcome DM log failed", error));
  } catch (error) {
    console.warn(`Member join automation failed for ${member.id}.`, error);
  }
});

client.on(Events.GuildMemberUpdate, (oldMember, newMember) => {
  const added = newMember.roles.cache.filter(role => !oldMember.roles.cache.has(role.id)).map(role => role.name);
  const removed = oldMember.roles.cache.filter(role => !newMember.roles.cache.has(role.id)).map(role => role.name);
  if (added.length || removed.length) {
    void sendBotActionLog(newMember.guild, "MEMBER_ROLES_UPDATED", "system", newMember.user.tag + " · Added: " + (added.join(", ") || "none") + " · Removed: " + (removed.join(", ") || "none"), newMember.id).catch(() => undefined);
  }
  if (oldMember.communicationDisabledUntilTimestamp !== newMember.communicationDisabledUntilTimestamp) {
    const until = newMember.communicationDisabledUntilTimestamp;
    void sendBotActionLog(newMember.guild, until ? "MEMBER_TIMEOUT_SET" : "MEMBER_TIMEOUT_REMOVED", "system", newMember.user.tag + (until ? " timed out until " + new Date(until).toISOString() : " timeout removed") + ".", newMember.id).catch(() => undefined);
  }
});
client.on(Events.GuildMemberRemove, async (member) => {
  await sendBotActionLog(member.guild, "MEMBER_LEFT", "system", "Member left: " + member.user.tag + " (" + member.id + ").", member.id).catch((error) => console.error("Member leave log failed", error));
});


client.on(Events.ChannelCreate, channel => {
  if (!("guild" in channel)) return;
  void sendBotActionLog(channel.guild, "CHANNEL_CREATED", "system", "Channel created: " + channel.name + " (" + channel.id + ").").catch(() => undefined);
});
client.on(Events.ChannelDelete, channel => {
  if (!("guild" in channel)) return;
  void sendBotActionLog(channel.guild, "CHANNEL_DELETED", "system", "Channel deleted: " + channel.name + " (" + channel.id + ").").catch(() => undefined);
});
client.on(Events.ChannelUpdate, (_oldChannel, newChannel) => {
  if (!("guild" in newChannel)) return;
  void sendBotActionLog(newChannel.guild, "CHANNEL_UPDATED", "system", "Channel settings updated: " + newChannel.name + " (" + newChannel.id + ").").catch(() => undefined);
});
client.on(Events.GuildRoleCreate, role => {
  void sendBotActionLog(role.guild, "ROLE_CREATED", "system", "Role created: " + role.name + " (" + role.id + ").").catch(() => undefined);
});
client.on(Events.GuildRoleDelete, role => {
  void sendBotActionLog(role.guild, "ROLE_DELETED", "system", "Role deleted: " + role.name + " (" + role.id + ").").catch(() => undefined);
});
client.on(Events.GuildRoleUpdate, (_oldRole, newRole) => {
  void sendBotActionLog(newRole.guild, "ROLE_UPDATED", "system", "Role updated: " + newRole.name + " (" + newRole.id + ").").catch(() => undefined);
});
client.on(Events.GuildBanAdd, ban => {
  void sendBotActionLog(ban.guild, "MEMBER_BANNED", "system", "Discord ban event for " + ban.user.tag + " (" + ban.user.id + ").", ban.user.id).catch(() => undefined);
});
client.on(Events.GuildBanRemove, ban => {
  void sendBotActionLog(ban.guild, "MEMBER_UNBANNED", "system", "Discord unban event for " + ban.user.tag + " (" + ban.user.id + ").", ban.user.id).catch(() => undefined);
});
client.on(Events.MessageDelete, async (message) => {
  if (!message.guild || message.author?.bot) return;
  await sendBotActionLog(message.guild, "MESSAGE_DELETED", "system", "Message deleted · Channel <#" + message.channelId + "> · Message ID " + message.id + ".", message.author?.id).catch(() => undefined);
});

client.on(Events.MessageUpdate, async (oldMessage, newMessage) => {
  if (!newMessage.guild || newMessage.author?.bot) return;
  await sendBotActionLog(newMessage.guild, "MESSAGE_EDITED", "system", "Message edited · Channel <#" + newMessage.channelId + "> · Message ID " + newMessage.id + ".", newMessage.author?.id).catch(() => undefined);
});


client.on(Events.VoiceStateUpdate, async (oldState, newState) => {
  await handleVcRoleVoiceState(oldState, newState);
  try {
    if (oldState.channelId !== newState.channelId) {
      const member = newState.member ?? oldState.member;
      const from = oldState.channelId ? "<#" + oldState.channelId + ">" : "not connected";
      const to = newState.channelId ? "<#" + newState.channelId + ">" : "disconnected";
      if (member) await sendBotActionLog(newState.guild, "VOICE_CHANNEL_CHANGED", "system", member.user.tag + " moved from " + from + " to " + to + ".", member.id).catch(() => undefined);
    }
    if (oldState.serverMute !== newState.serverMute || oldState.serverDeaf !== newState.serverDeaf) {
      const member = newState.member ?? oldState.member;
      if (member) await sendBotActionLog(newState.guild, "VOICE_STATE_UPDATED", "system", member.user.tag + " server mute=" + newState.serverMute + ", server deaf=" + newState.serverDeaf + ".", member.id).catch(() => undefined);
    }
    if (newState.guild && newState.channelId && newState.channelId !== oldState.channelId) {
      const settings = await prisma.guildSettings.findUnique({ where: { guildId: newState.guild.id } });
      if (settings?.tempVoiceLobbyId && newState.channelId === settings.tempVoiceLobbyId) {
        const member = newState.member;
        if (!member) return;
        const channel = await newState.guild.channels.create({
          name: (member.displayName + "'s room").slice(0, 100),
          type: ChannelType.GuildVoice,
          ...(settings.tempVoiceCategoryId ? { parent: settings.tempVoiceCategoryId } : {}),
          permissionOverwrites: [
            { id: member.id, allow: [PermissionFlagsBits.Connect, PermissionFlagsBits.ManageChannels] }
          ]
        });
        temporaryVoiceChannels.add(channel.id);
        await sendBotActionLog(newState.guild, "TEMP_VOICE_CREATED", client.user?.id ?? "0", "Created temporary voice channel <#" + channel.id + "> for " + member.user.tag + ".", member.id).catch((error) => console.error("Temp voice log failed", error));
        await member.voice.setChannel(channel).catch(async () => {
          temporaryVoiceChannels.delete(channel.id);
          await channel.delete().catch(() => undefined);
        });
      }
    }
    if (oldState.channelId && temporaryVoiceChannels.has(oldState.channelId)) {
      const oldChannel = oldState.channel;
      if (oldChannel && oldChannel.members.size === 0) {
        temporaryVoiceChannels.delete(oldChannel.id);
        await oldChannel.delete().catch(() => undefined);
        await sendBotActionLog(oldState.guild, "TEMP_VOICE_DELETED", client.user?.id ?? "0", "Deleted empty temporary voice channel " + oldChannel.name + " (" + oldChannel.id + ").").catch((error) => console.error("Temp voice deletion log failed", error));
      }
    }
  } catch (error) {
    console.error("Temporary voice channel handler failed", error);
  }
});


async function updateWorkerHeartbeats() {
  const heartbeat = new Date().toISOString();
  for (const guild of client.guilds.cache.values()) {
    try {
      await prisma.$executeRaw`INSERT INTO "GuildSettings" ("guildId", "automod", "updatedAt")
        VALUES (${guild.id}, jsonb_build_object('workerHeartbeatAt', ${heartbeat}), NOW())
        ON CONFLICT ("guildId") DO UPDATE SET "automod" = jsonb_set(COALESCE("GuildSettings"."automod", '{}'::jsonb), '{workerHeartbeatAt}', to_jsonb(${heartbeat}::text), true), "updatedAt" = NOW()`;
    } catch (error) { console.error("Worker heartbeat update failed for " + guild.id, error); }
  }
}
async function dispatchDailyCommunityMessages() {
  const now = new Date();
  for (const guild of client.guilds.cache.values()) {
    try {
      const settings = await prisma.guildSettings.findUnique({ where: { guildId: guild.id } });
      const config = (settings?.automod ?? {}) as Record<string, any>;
      if (!config.communityDailyEnabled || !config.communityChannelId) continue;
      const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(now);
      const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
      const [hour, minute] = parts.split(":").map(Number);
      const nowMinutes = hour * 60 + minute;
      const clock = String(hour).padStart(2, "0") + ":" + String(minute).padStart(2, "0");
      const channel = await guild.channels.fetch(config.communityChannelId).catch(() => null);
      if (!channel || !channel.isTextBased() || !("send" in channel)) continue;
      const sent = { ...(config.communityLastSent ?? {}) } as Record<string, string>;
      let changed = false;
      const withinGrace = (time: string) => { const [h, m] = time.split(":").map(Number); const elapsed = nowMinutes - (h * 60 + m); return elapsed >= 0 && elapsed <= 60; };
      if (clock >= String(config.communityMorningTime || "08:00") && sent.morning !== today) {
        if (withinGrace(String(config.communityMorningTime || "08:00"))) {
          await channel.send({ content: "☀️ **Good morning, everyone!**\n\nA fresh day, a fresh start. Stay positive, support one another, and make today a good one. Have an amazing day, community! ❤️", allowedMentions: { parse: [] } });
          await sendBotActionLog(guild, "COMMUNITY_GREETING_SENT", client.user?.id ?? "0", "Morning greeting delivered to <#" + channel.id + ">").catch(() => undefined);
        }
        sent.morning = today; changed = true;
      }
      if (clock >= String(config.communityEveningTime || "19:00") && sent.evening !== today) {
        if (withinGrace(String(config.communityEveningTime || "19:00"))) {
          await channel.send({ content: "🌙 **Good evening, everyone!**\n\nHope your day went well. Take a moment to relax, appreciate the little wins, and keep spreading good vibes. Have a peaceful evening! ❤️", allowedMentions: { parse: [] } });
          await sendBotActionLog(guild, "COMMUNITY_GREETING_SENT", client.user?.id ?? "0", "Evening greeting delivered to <#" + channel.id + ">").catch(() => undefined);
        }
        sent.evening = today; changed = true;
      }
      if (changed) {
        const next = { ...config, communityLastSent: sent };
        await prisma.guildSettings.update({ where: { guildId: guild.id }, data: { automod: JSON.parse(JSON.stringify(next)) as Prisma.InputJsonObject } });
      }
      const birthdays = (config.memberBirthdays ?? {}) as Record<string, string>;
      const birthdaySent = { ...(config.birthdayLastSent ?? {}) } as Record<string, string>;
      const [month, day] = today.slice(5).split("-");
      for (const [userId, birthday] of Object.entries(birthdays)) {
        if (birthday !== month + "-" + day || birthdaySent[userId] === today) continue;
        await channel.send({ content: "🎂🎉 **Happy Birthday, <@" + userId + ">!**\n\nThe whole community wishes you happiness, good health, success, and an unforgettable year ahead. Have an amazing birthday! ❤️", allowedMentions: { users: [userId] } });
        await sendBotActionLog(guild, "BIRTHDAY_MESSAGE_SENT", client.user?.id ?? "0", "Birthday wish posted for member " + userId + " in <#" + channel.id + ">.", userId).catch(() => undefined);
        birthdaySent[userId] = today;
        const next = { ...config, birthdayLastSent: birthdaySent };
        await prisma.guildSettings.update({ where: { guildId: guild.id }, data: { automod: JSON.parse(JSON.stringify(next)) as Prisma.InputJsonObject } });
      }
    } catch (error) { console.error("Daily community message scheduler failed for " + guild.id, error); }
  }
}

async function dispatchScheduledMessages() {
  const now = new Date();
  const staleBefore = new Date(Date.now() - 120_000);
  const due = await prisma.scheduledMessage.findMany({
    where: { sentAt: null, sendAt: { lte: now }, OR: [{ claimedAt: null }, { claimedAt: { lt: staleBefore } }] },
    orderBy: { sendAt: "asc" }, take: 10
  });
  for (const job of due) {
    const claim = await prisma.scheduledMessage.updateMany({
      where: { id: job.id, sentAt: null, OR: [{ claimedAt: null }, { claimedAt: { lt: staleBefore } }] },
      data: { claimedAt: new Date(), attemptCount: { increment: 1 }, lastError: null }
    });
    if (!claim.count) continue;
    try {
      const channel = await client.channels.fetch(job.channelId);
      if (!channel || !channel.isTextBased() || !("send" in channel)) throw new Error("Scheduled destination is unavailable or is not a text channel.");
      const sentMessage = await channel.send({ content: job.content, allowedMentions: { parse: [] } });
      const jobGuild = await client.guilds.fetch(job.guildId).catch(() => null);
      if (jobGuild) await sendBotActionLog(jobGuild, "SCHEDULED_POST_SENT", client.user?.id ?? "0", "Scheduled post sent to <#" + job.channelId + "> · Message ID " + sentMessage.id + ".").catch((error) => console.error("Scheduled post log failed", error));
      if (channel.type === ChannelType.GuildAnnouncement) await sentMessage.crosspost().catch((error) => console.error("Announcement crosspost failed", job.id, error));
      if (job.repeatEveryMinutes) {
        await prisma.scheduledMessage.update({ where: { id: job.id }, data: { sendAt: new Date(Date.now() + job.repeatEveryMinutes * 60_000), claimedAt: null, attemptCount: 0, lastError: null } });
      } else {
        await prisma.scheduledMessage.update({ where: { id: job.id }, data: { sentAt: new Date(), claimedAt: null, lastError: null } });
      }
    } catch (error) {
      const attempt = job.attemptCount + 1;
      const delay = Math.min(6 * 60 * 60_000, 30_000 * (2 ** Math.min(attempt, 10)));
      const reason = error instanceof Error ? error.message : "Scheduled delivery failed.";
      await prisma.scheduledMessage.update({ where: { id: job.id }, data: { sendAt: new Date(Date.now() + delay), claimedAt: null, lastError: reason.slice(0, 1000) } }).catch(updateError => console.error("Could not reschedule failed message", job.id, updateError));
      console.error("Scheduled message delivery failed; retry scheduled", job.id, reason);
    }
  }
}

let scheduledActionBusy = false;
async function dispatchScheduledActions() {
  if (scheduledActionBusy) return;
  scheduledActionBusy = true;
  try {
    const due = await prisma.scheduledAction.findMany({
      where: { status: { in: ["PENDING", "PROCESSING"] }, executeAt: { lte: new Date() } },
      orderBy: { executeAt: "asc" }, take: 25
    });
    for (const job of due) {
      await prisma.scheduledAction.update({ where: { id: job.id }, data: { status: "PROCESSING", attempts: { increment: 1 } } });
      try {
        const guild = await client.guilds.fetch(job.guildId);
        if (job.kind !== "TEMP_UNBAN") throw new Error("Unsupported scheduled moderation action.");
        const ban = await guild.bans.fetch(job.targetId).catch(() => null);
        if (ban) await guild.members.unban(job.targetId, "Temporary ban duration expired.");
        await prisma.scheduledAction.update({ where: { id: job.id }, data: { status: "COMPLETED", completedAt: new Date(), lastError: null } });
        await recordCase(guild.id, job.targetId, client.user?.id ?? "0", "TEMP_UNBAN", "Temporary ban duration expired.", { scheduledActionId: job.id, banExisted: Boolean(ban) }).catch(error => console.error("Temporary unban case logging failed", error));
        await sendBotActionLog(guild, "TEMP_BAN_EXPIRED", client.user?.id ?? "0", "Temporary ban expired for user " + job.targetId + ".", job.targetId).catch(() => undefined);
      } catch (error) {
        const attempts = job.attempts + 1;
        const message = error instanceof Error ? error.message : "Scheduled moderation action failed.";
        const terminal = attempts >= 10;
        const delay = Math.min(6 * 60 * 60_000, 30_000 * (2 ** Math.min(attempts, 10)));
        await prisma.scheduledAction.update({ where: { id: job.id }, data: { status: terminal ? "FAILED" : "PENDING", executeAt: terminal ? job.executeAt : new Date(Date.now() + delay), lastError: message.slice(0, 1000) } }).catch(updateError => console.error("Scheduled action retry update failed", job.id, updateError));
        console.error("Scheduled moderation action failed", job.id, message);
      }
    }
  } catch (error) { console.error("Scheduled moderation worker failed", error); }
  finally { scheduledActionBusy = false; }
}
async function dispatchGiveaways() {
  const open = await prisma.communityItem.findMany({ where: { kind: "GIVEAWAY", status: "OPEN" }, take: 50 });
  for (const giveaway of open) {
    const meta = giveaway.metadata as { endsAt?: string } | null;
    if (!meta?.endsAt || new Date(meta.endsAt).getTime() > Date.now()) continue;
    try {
      const entries = await prisma.communityVote.findMany({ where: { itemId: giveaway.id, choice: "ENTER" }, select: { userId: true } });
      const winner = entries.length ? entries[Math.floor(Math.random() * entries.length)].userId : null;
      await prisma.communityItem.update({ where: { id: giveaway.id }, data: { status: "ENDED", metadata: { ...(meta as Record<string, unknown>), winnerId: winner, entryCount: entries.length } as Prisma.InputJsonObject } });
      const channel = giveaway.channelId ? await client.channels.fetch(giveaway.channelId).catch(() => null) : null;
      if (channel && channel.isTextBased() && "send" in channel) {
        await channel.send({ content: winner ? "🎉 Giveaway ended! Congratulations <@" + winner + "> — you won **" + giveaway.title + "**! (" + entries.length + " entries)" : "🎁 Giveaway ended with no entries: **" + giveaway.title + "**.", allowedMentions: { users: winner ? [winner] : [] } });
      }
      const guild = await client.guilds.fetch(giveaway.guildId).catch(() => null);
      if (guild) await sendBotActionLog(guild, "GIVEAWAY_ENDED", client.user?.id ?? "0", "Giveaway ended: " + giveaway.title + " · Entries " + entries.length + (winner ? " · Winner " + winner : " · No entries")).catch(() => undefined);
    } catch (error) { console.error("Giveaway completion failed", giveaway.id, error); }
  }
}

client.on(Events.GuildCreate, async (guild) => {
  console.log(`Noise Bot joined guild ${guild.name} (${guild.id})`);
  await ensureGuildSetup(guild, prisma).catch(error => console.error("Automatic server setup failed", guild.id, error));
  const application = client.application;
  if (application) {
    try {
      await application.commands.set(commandDefinitions, guild.id);
      console.log(`Registered slash commands for guild ${guild.id}.`);
    } catch (error) {
      console.error(`Guild command registration failed for ${guild.id}`, error);
    }
  }
});

client.once(Events.ClientReady, async (readyClient) => {
  console.log(`Noise Bot online as ${readyClient.user.tag} · Application ID ${readyClient.application.id}`);
  for (const guild of readyClient.guilds.cache.values()) await sendBotActionLog(guild, "BOT_ONLINE", readyClient.user.id, "Noise Bot connected and background workers are starting.").catch(() => undefined);
  console.log(`Connected guilds: ${readyClient.guilds.cache.map((guild) => `${guild.name} (${guild.id})`).join(", ") || "none"}`);
  try {
    await prisma.$connect();
    console.log("Moderation database connected.");
  } catch (error) {
    console.error("Moderation database connection failed; moderation persistence is unavailable.", error);
  }
  for (const guild of readyClient.guilds.cache.values()) {
    console.log("Starting VC access panel setup", { guildId: guild.id, guildName: guild.name });
    await ensureVcAccessPanel(guild).then(result => {
      console.log("VC access panel setup finished", { guildId: guild.id, success: result });
    }).catch(error => console.error("VC access panel setup failed", { guildId: guild.id, error }));
    await ensureGuildSetup(guild, prisma).catch(error => console.error("Automatic server setup failed", guild.id, error));
    await ensureControlCentre(guild, prisma).catch(error => console.error("Control centre setup failed", guild.id, error));
  }
  await updateWorkerHeartbeats();
  setInterval(() => { void expireVcAccess(client).catch((error) => console.error("VC expiry tick failed", error)); void dispatchScheduledMessages().catch((error) => console.error("Scheduler tick failed", error)); void dispatchDailyCommunityMessages().catch((error) => console.error("Community scheduler tick failed", error)); void dispatchGiveaways().catch((error) => console.error("Giveaway scheduler tick failed", error)); void dispatchScheduledActions().catch((error) => console.error("Scheduled moderation tick failed", error)); void updateWorkerHeartbeats().catch((error) => console.error("Worker heartbeat tick failed", error)); }, 30_000);
  try {
    const configuredGuildId = process.env.DISCORD_GUILD_ID;
    const singleGuildId = readyClient.guilds.cache.size === 1 ? readyClient.guilds.cache.first()?.id : undefined;
    const guildId = configuredGuildId || singleGuildId;
    if (guildId) await readyClient.application.commands.set(commandDefinitions, guildId);
    else await readyClient.application.commands.set(commandDefinitions);
    console.log(`Registered ${commandDefinitions.length} slash commands${guildId ? " for the configured guild" : " globally"}.`);
  } catch (error) {
    console.error("Slash command registration failed", error);
  }
});

client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.inGuild() || !interaction.guild) return;
  const guild = interaction.guild;
  const KING_ADMIN_ROLE_ID = "1000446645131034704";
  const STAFF_MOD_ROLE_IDS = new Set(["1158651399173841006","1006777907051507743","1162415323207704627","1000644337069195264","1004038152471707688"]);
  if (interaction.isChatInputCommand()) {
    const actor = await guild.members.fetch(interaction.user.id).catch(() => null);
    const roleIds = new Set(actor?.roles.cache.keys() ?? []);
    const kingAdmin = roleIds.has(KING_ADMIN_ROLE_ID);
    const staffMod = kingAdmin || [...STAFF_MOD_ROLE_IDS].some(id => roleIds.has(id));
    const kingOnlyCommands = new Set(["automod","badwords","welcome","announce","create-channel","create-role","tempvoice","role","schedule-post","community","duty-panel","role-panel"]);
    const staffCommands = new Set(["voice-disconnect","vc-access","timeout","kick","ban","unban","untimeout","tempban","purge-user","lockdown","unlockdown","warn","warnings","mod-note"]);
    if (kingOnlyCommands.has(interaction.commandName) && !kingAdmin) {
      await interaction.reply({ content: "Only the King Admin role can use this server-management command.", ephemeral: true });
      return;
    }
    if (staffCommands.has(interaction.commandName) && !staffMod) {
      await interaction.reply({ content: "This command is restricted to Staff & Mods and King Admin.", ephemeral: true });
      return;
    }
  }
  if (await handleControlCentre(interaction, prisma).catch(error => { console.error("Control centre interaction failed", error); return false; })) return;
  if (interaction.isButton() && interaction.customId === VC_ACCESS_BUTTON_ID) { await handleVcRoleButton(interaction); return; }
  if (interaction.isButton() && interaction.customId.startsWith("moderator-duty:")) {
    if (!hasPermission(interaction, PermissionFlagsBits.ModerateMembers)) {
      await interaction.reply({ content: "Only moderators with Moderate Members permission can change duty status.", ephemeral: true });
      return;
    }
    const [, status, onDutyRoleId, offDutyRoleId] = interaction.customId.split(":");
    if (!onDutyRoleId || !offDutyRoleId || onDutyRoleId === offDutyRoleId) {
      await interaction.reply({ content: "This duty panel is misconfigured. Ask an administrator to repost it.", ephemeral: true });
      return;
    }
    try {
      const [onDutyRole, offDutyRole, member, botMember] = await Promise.all([
        guild.roles.fetch(onDutyRoleId), guild.roles.fetch(offDutyRoleId),
        guild.members.fetch(interaction.user.id), guild.members.fetchMe()
      ]);
      if (!onDutyRole || !offDutyRole || !onDutyRole.editable || !offDutyRole.editable ||
          !botMember.permissions.has(PermissionFlagsBits.ManageRoles)) {
        await interaction.reply({ content: "I cannot manage one or both duty roles. Check Manage Roles and ensure both roles are below my highest role.", ephemeral: true });
        return;
      }
      const goingOnDuty = status === "on";
      const addRole = goingOnDuty ? onDutyRole : offDutyRole;
      const removeRole = goingOnDuty ? offDutyRole : onDutyRole;
      await member.roles.add(addRole, "Moderator duty status changed from duty panel");
      await member.roles.remove(removeRole, "Moderator duty status changed from duty panel");
      await prisma.auditEvent.create({ data: {
        guildId: guild.id, actorId: interaction.user.id, targetId: interaction.user.id,
        action: goingOnDuty ? "MODERATOR_ON_DUTY" : "MODERATOR_OFF_DUTY",
        metadata: { addedRoleId: addRole.id, removedRoleId: removeRole.id, source: "duty-panel" }
      } }).catch((error) => console.error("Moderator duty audit failed", error));
      await sendBotActionLog(guild, goingOnDuty ? "MODERATOR_ON_DUTY" : "MODERATOR_OFF_DUTY", interaction.user.id, "Moderator changed duty status.").catch((error) => console.error("Duty log failed", error));
      await interaction.reply({ content: goingOnDuty ? "You are now **On Duty**." : "You are now **Off Duty**.", ephemeral: true });
    } catch (error) {
      console.error("Moderator duty toggle failed", error);
      if (!interaction.replied) await interaction.reply({ content: "Could not update your duty status. Please try again or contact an administrator.", ephemeral: true }).catch(() => undefined);
    }
    return;
  }
  if (interaction.isButton() && interaction.customId.startsWith("self-role:")) {
    const roleId = interaction.customId.slice("self-role:".length);
    try {
      const settings = await prisma.guildSettings.findUnique({ where: { guildId: guild.id } });
      if (!(settings?.selfRoleIds ?? []).includes(roleId)) {
        await interaction.reply({ content: "This role is no longer available for self-service.", ephemeral: true });
        return;
      }
      const role = await guild.roles.fetch(roleId);
      if (!role || role.managed || !role.editable) {
        await interaction.reply({ content: "I cannot assign that role. Check my role hierarchy and permissions.", ephemeral: true });
        return;
      }
      const member = await guild.members.fetch(interaction.user.id);
      const removing = member.roles.cache.has(roleId);
      if (removing) await member.roles.remove(roleId, "Self-service role panel");
      else await member.roles.add(roleId, "Self-service role panel");
      await prisma.auditEvent.create({ data: {
        guildId: guild.id, actorId: interaction.user.id, targetId: interaction.user.id,
        action: removing ? "SELF_ROLE_REMOVE" : "SELF_ROLE_ADD",
        metadata: { roleId, roleName: role.name, source: "button-panel" }
      } }).catch((error) => console.error("Self-role panel audit failed", error));
      await sendBotActionLog(guild, removing ? "SELF_ROLE_REMOVE" : "SELF_ROLE_ADD", interaction.user.id, "Self-service role " + (removing ? "removed: " : "added: ") + role.name).catch((error) => console.error("Self-role log failed", error));
      await interaction.reply({ content: removing ? `Removed **${role.name}** from your roles.` : `Added **${role.name}** to your roles.`, ephemeral: true });
    } catch (error) {
      console.error("Self-role panel interaction failed", error);
      if (!interaction.replied) await interaction.reply({ content: "Could not update your role. Check permissions and try again.", ephemeral: true }).catch(() => undefined);
    }
    return;
  }
  if (interaction.isButton() && interaction.customId.startsWith("ticket-claim:")) {
    const itemId = interaction.customId.slice("ticket-claim:".length);
    try {
      const ticket = await prisma.communityItem.findFirst({ where: { id: itemId, guildId: guild.id, kind: "TICKET", status: "OPEN" } });
      if (!ticket || ticket.channelId !== interaction.channelId) { await interaction.reply({ content: "This ticket is closed or unavailable.", ephemeral: true }); return; }
      const member = await guild.members.fetch(interaction.user.id);
      const supportRoleId = process.env.TICKET_SUPPORT_ROLE_ID;
      const staffCanClaim = [PermissionFlagsBits.ManageGuild, PermissionFlagsBits.ManageChannels, PermissionFlagsBits.ManageMessages, PermissionFlagsBits.ModerateMembers, PermissionFlagsBits.BanMembers, PermissionFlagsBits.KickMembers].some(permission => member.permissions.has(permission)) || Boolean(supportRoleId && member.roles.cache.has(supportRoleId));
      if (!staffCanClaim) { await interaction.reply({ content: "Only support staff can claim tickets.", ephemeral: true }); return; }
      const metadata = (ticket.metadata ?? {}) as Record<string, unknown>;
      const claimedBy = typeof metadata.claimedBy === "string" ? metadata.claimedBy : "";
      if (claimedBy && claimedBy !== interaction.user.id) { await interaction.reply({ content: "This ticket is already claimed by <@" + claimedBy + ">.", ephemeral: true }); return; }
      const nextClaim = claimedBy === interaction.user.id ? null : interaction.user.id;
      await prisma.communityItem.update({ where: { id: ticket.id }, data: { metadata: { ...metadata, claimedBy: nextClaim, claimedAt: nextClaim ? new Date().toISOString() : null } as Prisma.InputJsonValue } });
      await sendBotActionLog(guild, nextClaim ? "TICKET_CLAIMED" : "TICKET_UNCLAIMED", interaction.user.id, (nextClaim ? "Ticket claimed: " : "Ticket unclaimed: ") + ticket.title, ticket.creatorId).catch(() => undefined);
      await interaction.reply({ content: nextClaim ? "You have claimed this ticket." : "You released this ticket.", ephemeral: true });
    } catch (error) { console.error("Ticket claim failed", error); if (!interaction.replied) await interaction.reply({ content: "Could not update ticket assignment.", ephemeral: true }).catch(() => undefined); }
    return;
  }
  if (interaction.isButton() && interaction.customId.startsWith("ticket-close:")) {
    const itemId = interaction.customId.slice("ticket-close:".length);
    try {
      const ticket = await prisma.communityItem.findFirst({ where: { id: itemId, guildId: guild.id, kind: "TICKET", status: "OPEN" } });
      if (!ticket || ticket.channelId !== interaction.channelId) { await interaction.reply({ content: "This ticket is already closed or unavailable.", ephemeral: true }); return; }
      if (ticket.creatorId !== interaction.user.id && !hasPermission(interaction, PermissionFlagsBits.ManageChannels)) { await interaction.reply({ content: "Only the ticket creator or a moderator can close this ticket.", ephemeral: true }); return; }
      const channel = await guild.channels.fetch(interaction.channelId);
      let transcriptMeta: Record<string, unknown> = {};
      if (channel && channel.type === ChannelType.GuildText) {
        const transcript = await createTicketTranscript(guild, channel, ticket.id, ticket.title).catch(error => { console.error("Ticket transcript export failed", error); return null; });
        if (transcript) transcriptMeta = { transcriptMessageId: transcript.messageId, transcriptChannelId: transcript.channelId, transcriptMessageCount: transcript.messageCount, transcriptCreatedAt: new Date().toISOString() };
        await channel.permissionOverwrites.edit(ticket.creatorId, { SendMessages: false }).catch(() => undefined);
        await channel.setName(("closed-" + channel.name).slice(0, 100)).catch(() => undefined);
      }
      await prisma.communityItem.update({ where: { id: ticket.id }, data: { status: "CLOSED", metadata: { ...((ticket.metadata ?? {}) as Record<string, unknown>), ...transcriptMeta } as Prisma.InputJsonValue as Prisma.InputJsonValue } });
      await interaction.reply({ content: "Ticket closed. A transcript was archived for staff review.", ephemeral: true });
      await sendBotActionLog(guild, "TICKET_CLOSED", interaction.user.id, "Ticket closed: " + ticket.title, ticket.creatorId).catch(() => undefined);
    } catch (error) { console.error("Ticket close failed", error); if (!interaction.replied) await interaction.reply({ content: "Could not close this ticket.", ephemeral: true }).catch(() => undefined); }
    return;
  }
  if (interaction.isButton() && interaction.customId.startsWith("giveaway-enter:")) {
    const itemId = interaction.customId.slice("giveaway-enter:".length);
    try {
      const giveaway = await prisma.communityItem.findFirst({ where: { id: itemId, guildId: guild.id, kind: "GIVEAWAY", status: "OPEN" } });
      const meta = giveaway?.metadata as { endsAt?: string } | null;
      if (!giveaway || !meta?.endsAt || new Date(meta.endsAt).getTime() <= Date.now()) { await interaction.reply({ content: "This giveaway has ended.", ephemeral: true }); return; }
      await prisma.communityVote.upsert({ where: { itemId_userId: { itemId, userId: interaction.user.id } }, create: { itemId, userId: interaction.user.id, choice: "ENTER" }, update: { choice: "ENTER" } });
      await interaction.reply({ content: "You're entered in the giveaway. Good luck!", ephemeral: true });
    } catch (error) { console.error("Giveaway entry failed", error); if (!interaction.replied) await interaction.reply({ content: "Could not enter this giveaway.", ephemeral: true }).catch(() => undefined); }
    return;
  }
  if (interaction.isButton() && interaction.customId.startsWith("poll:")) {
    const [, itemId, choice] = interaction.customId.split(":");
    if (!itemId || !choice) return;
    try {
      const poll = await prisma.communityItem.findFirst({ where: { id: itemId, guildId: guild.id, kind: "POLL", status: "OPEN" } });
      if (!poll) { await interaction.reply({ content: "This poll is closed or unavailable.", ephemeral: true }); return; }
      await prisma.communityVote.upsert({ where: { itemId_userId: { itemId, userId: interaction.user.id } }, create: { itemId, userId: interaction.user.id, choice }, update: { choice } });
      await interaction.reply({ content: "Vote recorded. You can change it by choosing another option.", ephemeral: true });
    } catch (error) { console.error("Poll vote failed", error); if (!interaction.replied) await interaction.reply({ content: "Could not record your vote.", ephemeral: true }).catch(() => undefined); }
    return;
  }
  if (!interaction.isChatInputCommand()) return;
  const actorId = interaction.user.id;

  try {
    if (interaction.commandName === "ticket") {
      const sub = interaction.options.getSubcommand();
      if (sub === "open") {
        await interaction.deferReply({ ephemeral: true });
        const subject = interaction.options.getString("subject", true).trim();
        const details = interaction.options.getString("details", true).trim();
        const supportRoleId = process.env.TICKET_SUPPORT_ROLE_ID;
        const supportRole = supportRoleId ? await guild.roles.fetch(supportRoleId).catch(() => null) : null;
        const allRoles = await guild.roles.fetch();
        const staffRoles = [...allRoles.values()].filter(role => !role.managed && role.id !== guild.id && (role.permissions.has(PermissionFlagsBits.Administrator) || role.permissions.has(PermissionFlagsBits.ManageGuild) || role.permissions.has(PermissionFlagsBits.ManageChannels) || role.permissions.has(PermissionFlagsBits.ModerateMembers) || role.permissions.has(PermissionFlagsBits.ManageMessages) || role.permissions.has(PermissionFlagsBits.BanMembers) || role.permissions.has(PermissionFlagsBits.KickMembers)));
        const staffRoleIds = new Set(staffRoles.map(role => role.id));
        if (supportRole) staffRoleIds.add(supportRole.id);
        const safeName = subject.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 35) || "support";
        const channel = await guild.channels.create({
          name: "ticket-" + safeName, type: ChannelType.GuildText,
          permissionOverwrites: [
            { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
            { id: interaction.user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.AttachFiles] },
            { id: client.user!.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.ManageChannels] },
            ...[...staffRoleIds].map(id => ({ id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory] }))
          ], reason: "Support ticket opened by " + interaction.user.tag
        });
        try {
          const ticket = await prisma.communityItem.create({ data: { guildId: guild.id, kind: "TICKET", status: "OPEN", title: subject, content: details, creatorId: interaction.user.id, channelId: channel.id } });
          const row = new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId("ticket-claim:" + ticket.id).setLabel("Claim ticket").setStyle(ButtonStyle.Primary), new ButtonBuilder().setCustomId("ticket-close:" + ticket.id).setLabel("Close ticket").setStyle(ButtonStyle.Danger));
          await channel.send({ content: "<@" + interaction.user.id + "> " + (supportRole ? "<@&" + supportRole.id + ">" : "Support team") + "\n**" + subject + "**\n" + details, components: [row], allowedMentions: { users: [interaction.user.id], roles: supportRole ? [supportRole.id] : [] } });
          await sendBotActionLog(guild, "TICKET_OPENED", interaction.user.id, "Ticket created: <#" + channel.id + "> · " + subject, interaction.user.id).catch(() => undefined);
          await interaction.editReply("Your private support ticket is ready: <#" + channel.id + ">.");
        } catch (error) { await channel.delete("Ticket setup failed").catch(() => undefined); throw error; }
      } else {
        const ticket = await prisma.communityItem.findFirst({ where: { guildId: guild.id, channelId: interaction.channelId, kind: "TICKET", status: "OPEN" } });
        if (!ticket) { await interaction.reply({ content: "This channel is not an open Noise ticket.", ephemeral: true }); return; }
        if (ticket.creatorId !== interaction.user.id && !hasPermission(interaction, PermissionFlagsBits.ManageChannels)) { await interaction.reply({ content: "Only the ticket creator or a moderator can close this ticket.", ephemeral: true }); return; }
        const channel = await guild.channels.fetch(interaction.channelId);
        let transcriptMeta: Record<string, unknown> = {};
        if (channel && channel.type === ChannelType.GuildText) {
          const transcript = await createTicketTranscript(guild, channel, ticket.id, ticket.title).catch(error => { console.error("Ticket transcript export failed", error); return null; });
          if (transcript) transcriptMeta = { transcriptMessageId: transcript.messageId, transcriptChannelId: transcript.channelId, transcriptMessageCount: transcript.messageCount, transcriptCreatedAt: new Date().toISOString() };
          await channel.permissionOverwrites.edit(ticket.creatorId, { SendMessages: false }).catch(() => undefined);
          await channel.setName(("closed-" + channel.name).slice(0, 100)).catch(() => undefined);
        }
        await prisma.communityItem.update({ where: { id: ticket.id }, data: { status: "CLOSED", metadata: { ...((ticket.metadata ?? {}) as Record<string, unknown>), ...transcriptMeta } as Prisma.InputJsonValue } });
        await interaction.reply("Ticket closed. A transcript was archived for staff review.");
        await sendBotActionLog(guild, "TICKET_CLOSED", interaction.user.id, "Ticket closed: " + ticket.title, ticket.creatorId).catch(() => undefined);
      }
      return;
    }
    if (interaction.commandName === "mod-note") {
      if (!hasPermission(interaction, PermissionFlagsBits.ManageMessages)) { await interaction.reply({ content: "Manage Messages permission is required.", ephemeral: true }); return; }
      const target = interaction.options.getUser("member", true);
      const note = interaction.options.getString("note", true).trim();
      const record = await prisma.communityItem.create({ data: { guildId: guild.id, kind: "MOD_NOTE", title: "Moderator note", content: note, creatorId: actorId, targetId: target.id, status: "OPEN" } });
      await prisma.auditEvent.create({ data: { guildId: guild.id, actorId, targetId: target.id, action: "MODERATOR_NOTE_ADDED", metadata: { itemId: record.id } } }).catch(() => undefined);
      await sendBotActionLog(guild, "MODERATOR_NOTE_ADDED", actorId, "A private staff note was added for <@" + target.id + ">.", target.id).catch(() => undefined);
      await interaction.reply({ content: "Private moderator note saved to the staff dashboard.", ephemeral: true });
      return;
    }
    if (interaction.commandName === "suggest" || interaction.commandName === "report") {
      const isReport = interaction.commandName === "report";
      const content = interaction.options.getString(isReport ? "details" : "suggestion", true).trim();
      const target = isReport ? interaction.options.getUser("member") : null;
      const item = await prisma.communityItem.create({ data: { guildId: guild.id, kind: isReport ? "REPORT" : "SUGGESTION", title: isReport ? "Member report" : "Community suggestion", content, creatorId: interaction.user.id, targetId: target?.id ?? null, metadata: { sourceChannelId: interaction.channelId } } });
      await prisma.auditEvent.create({ data: { guildId: guild.id, actorId: interaction.user.id, targetId: target?.id ?? null, action: isReport ? "MEMBER_REPORT_SUBMITTED" : "SUGGESTION_SUBMITTED", metadata: { itemId: item.id } } }).catch(() => undefined);
      await sendBotActionLog(guild, isReport ? "MEMBER_REPORT_SUBMITTED" : "SUGGESTION_SUBMITTED", interaction.user.id, (isReport ? "Private report" : "Suggestion") + " received · Record " + item.id, target?.id).catch(() => undefined);
      await interaction.reply({ content: isReport ? "Your report has been sent privately to moderators." : "Your suggestion has been submitted. Thank you!", ephemeral: true });
      return;
    }
    if (interaction.commandName === "poll") {
      const question = interaction.options.getString("question", true).trim();
      const options = [interaction.options.getString("option_a", true).trim(), interaction.options.getString("option_b", true).trim(), interaction.options.getString("option_c")?.trim()].filter((v): v is string => Boolean(v));
      const item = await prisma.communityItem.create({ data: { guildId: guild.id, kind: "POLL", status: "OPEN", title: question, content: options.join("\n"), creatorId: interaction.user.id, channelId: interaction.channelId, metadata: { options } } });
      const embed = new EmbedBuilder().setColor(0x5865F2).setTitle("📊 " + question).setDescription(options.map((option, index) => String.fromCharCode(65 + index) + ". " + option).join("\n")).setFooter({ text: "Vote below · You can change your vote" }).setTimestamp();
      const row = new ActionRowBuilder<ButtonBuilder>().addComponents(options.map((option, index) => new ButtonBuilder().setCustomId("poll:" + item.id + ":" + String.fromCharCode(65 + index)).setLabel(option.slice(0, 80)).setStyle(ButtonStyle.Secondary)));
      await interaction.reply({ embeds: [embed], components: [row] });
      await sendBotActionLog(guild, "POLL_CREATED", interaction.user.id, "Poll created: " + question).catch(() => undefined);
      return;
    }
    if (interaction.commandName === "appeal") {
      const caseNumber = interaction.options.getInteger("case_number", true);
      const reason = interaction.options.getString("reason", true).trim();
      const moderationCase = await prisma.moderationCase.findFirst({ where: { guildId: guild.id, caseNumber } });
      if (!moderationCase || moderationCase.targetId !== actorId) {
        await interaction.reply({ content: "You can only appeal a moderation case recorded against your own account.", ephemeral: true }); return;
      }
      const existing = await prisma.communityItem.findFirst({ where: { guildId: guild.id, kind: "APPEAL", creatorId: actorId, status: "OPEN", metadata: { path: ["caseNumber"], equals: caseNumber } } });
      if (existing) { await interaction.reply({ content: "You already have an open appeal for this case.", ephemeral: true }); return; }
      const appeal = await prisma.communityItem.create({ data: { guildId: guild.id, kind: "APPEAL", title: "Appeal for case #" + caseNumber, content: reason, creatorId: actorId, targetId: moderationCase.targetId, metadata: { caseNumber } } });
      await sendBotActionLog(guild, "MODERATION_APPEAL_SUBMITTED", actorId, "Appeal submitted for case #" + caseNumber + " · Record " + appeal.id, actorId).catch(() => undefined);
      await interaction.reply({ content: "Your appeal has been submitted for moderator review.", ephemeral: true });
      return;
    }
    if (interaction.commandName === "giveaway") {
      const prize = interaction.options.getString("prize", true).trim();
      const duration = interaction.options.getInteger("duration", true);
      const endsAt = new Date(Date.now() + duration * 60_000);
      const item = await prisma.communityItem.create({ data: { guildId: guild.id, kind: "GIVEAWAY", status: "OPEN", title: prize, content: prize, creatorId: actorId, channelId: interaction.channelId, metadata: { endsAt: endsAt.toISOString() } } });
      const embed = new EmbedBuilder().setColor(0xF1C40F).setTitle("🎁 Giveaway").setDescription("**Prize:** " + prize + "\n**Ends:** <t:" + Math.floor(endsAt.getTime()/1000) + ":R>\nClick below to enter.").setTimestamp();
      const row = new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId("giveaway-enter:" + item.id).setLabel("Enter giveaway").setStyle(ButtonStyle.Success));
      await interaction.reply({ embeds: [embed], components: [row] });
      await sendBotActionLog(guild, "GIVEAWAY_CREATED", actorId, "Giveaway created: " + prize + " · Ends " + endsAt.toISOString()).catch(() => undefined);
      return;
    }
    if (interaction.commandName === "leaderboard") {
      const leaders = await prisma.xpProfile.findMany({ where: { guildId: guild.id }, orderBy: [{ xp: "desc" }, { updatedAt: "asc" }], take: 10 });
      const lines = await Promise.all(leaders.map(async (entry, index) => { const user = await client.users.fetch(entry.userId).catch(() => null); return (index + 1) + ". " + (user?.username ?? entry.userId) + " — Level " + entry.level + " · " + entry.xp + " XP"; }));
      await interaction.reply({ content: "**🏆 Server XP Leaderboard**\n" + (lines.join("\n") || "No XP earned yet. Chat to start climbing!"), ephemeral: false });
      return;
    }
    if (interaction.commandName === "vc-access") { await handleVcAccess(interaction, client); return; }
    if (interaction.commandName === "community") {
      if (!hasPermission(interaction, PermissionFlagsBits.ManageGuild)) {
        await interaction.reply({ content: "You need Manage Server permission.", ephemeral: true }); return;
      }
      const sub = interaction.options.getSubcommand();
      const current = await prisma.guildSettings.findUnique({ where: { guildId: guild.id } });
      const config = (current?.automod ?? {}) as Record<string, any>;
      if (sub === "setup-daily") {
        const channel = interaction.options.getChannel("channel", true);
        const morningInput = interaction.options.getString("morning") ?? "08:00";
        const eveningInput = interaction.options.getString("evening") ?? "19:00";
        const valid = (value: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
        const morning = valid(morningInput) ? morningInput : "08:00";
        let evening = valid(eveningInput) ? eveningInput : "19:00";
        if (morning === evening) evening = morning === "08:00" ? "19:00" : "08:00";
        const next = { ...config, communityDailyEnabled: true, communityChannelId: channel.id, communityMorningTime: morning, communityEveningTime: evening };
        await prisma.guildSettings.upsert({ where: { guildId: guild.id }, create: { guildId: guild.id, automod: JSON.parse(JSON.stringify(next)) as Prisma.InputJsonObject }, update: { automod: JSON.parse(JSON.stringify(next)) as Prisma.InputJsonObject } });
        await interaction.reply({ content: "Daily greetings enabled in <#" + channel.id + "> at **" + morning + "** and **" + evening + "** India time. Birthday wishes will also be posted there when a saved birthday matches.", ephemeral: true }); return;
      }
      if (sub === "disable-daily") {
        const next = { ...config, communityDailyEnabled: false };
        await prisma.guildSettings.upsert({ where: { guildId: guild.id }, create: { guildId: guild.id, automod: JSON.parse(JSON.stringify(next)) as Prisma.InputJsonObject }, update: { automod: JSON.parse(JSON.stringify(next)) as Prisma.InputJsonObject } });
        await interaction.reply({ content: "Automatic morning/evening greetings and birthday announcements are disabled.", ephemeral: true }); return;
      }
      const custom = interaction.options.getString("message")?.trim();
      const text = custom ? "💖 **A little appreciation for our community**\n\n" + custom : "💖 **A big shout-out to our community!**\n\nThank you to everyone who makes this community special — the people who chat, help others, welcome newcomers, share laughs, support events, and keep the good vibes alive. Every one of you helps make this server what it is. We appreciate you. Stay awesome, community! ❤️";
      await guild.channels.fetch(interaction.options.getChannel("channel")?.id ?? interaction.channelId).then(async (ch) => { if (ch?.isTextBased() && "send" in ch) await ch.send({ content: text, allowedMentions: { parse: [] } }); });
      await interaction.reply({ content: "Appreciation message posted.", ephemeral: true }); return;
    }
    if (interaction.commandName === "birthday") {
      const sub = interaction.options.getSubcommand();
      const current = await prisma.guildSettings.findUnique({ where: { guildId: guild.id } });
      const config = (current?.automod ?? {}) as Record<string, any>;
      const birthdays = { ...((config.memberBirthdays ?? {}) as Record<string, string>) };
      if (sub === "set") {
        const month = interaction.options.getInteger("month", true);
        const day = interaction.options.getInteger("day", true);
        const maxDay = new Date(2024, month, 0).getDate();
        if (day > maxDay) { await interaction.reply({ content: "That date is not valid for the selected month.", ephemeral: true }); return; }
        birthdays[actorId] = String(month).padStart(2, "0") + "-" + String(day).padStart(2, "0");
      } else if (sub === "remove") {
        delete birthdays[actorId];
      } else {
        if (!hasPermission(interaction, PermissionFlagsBits.ManageGuild)) { await interaction.reply({ content: "Only server managers can post a birthday wish for another member.", ephemeral: true }); return; }
        const member = interaction.options.getUser("member", true);
        const channel = await guild.channels.fetch(interaction.options.getChannel("channel")?.id ?? interaction.channelId);
        if (channel?.isTextBased() && "send" in channel) await channel.send({ content: "🎂🎉 **Happy Birthday, " + member.toString() + "!**\n\nWishing you happiness, success, good health, and an amazing year ahead. Have a fantastic day from all of us in the community! ❤️", allowedMentions: { users: [member.id] } });
        await interaction.reply({ content: "Birthday wish posted.", ephemeral: true }); return;
      }
      const next = { ...config, memberBirthdays: birthdays };
      await prisma.guildSettings.upsert({ where: { guildId: guild.id }, create: { guildId: guild.id, automod: JSON.parse(JSON.stringify(next)) as Prisma.InputJsonObject }, update: { automod: JSON.parse(JSON.stringify(next)) as Prisma.InputJsonObject } });
      await interaction.reply({ content: sub === "set" ? "Your birthday has been saved. When daily community messages are enabled, Noise Bot will post a birthday wish on your day in the configured channel. Only month and day are stored." : "Your saved birthday has been removed.", ephemeral: true }); return;
    }

    if (interaction.commandName === "tempvoice") {
      if (!hasPermission(interaction, PermissionFlagsBits.ManageChannels)) {
        await interaction.reply({ content: "You need Manage Channels permission.", ephemeral: true });
        return;
      }
      const subcommand = interaction.options.getSubcommand();
      const current = await prisma.guildSettings.findUnique({ where: { guildId: guild.id } });
      if (subcommand === "configure") {
        const lobby = interaction.options.getChannel("lobby", true);
        const category = interaction.options.getChannel("category");
        await prisma.guildSettings.upsert({
          where: { guildId: guild.id },
          create: { guildId: guild.id, tempVoiceLobbyId: lobby.id, tempVoiceCategoryId: category?.id ?? null },
          update: { tempVoiceLobbyId: lobby.id, tempVoiceCategoryId: category?.id ?? null }
        });
        await sendBotActionLog(guild, "TEMP_VOICE_CONFIGURED", actorId, "Temporary voice lobby configured: <#" + lobby.id + ">." + (category ? " Category: <#" + category.id + ">." : "")).catch((error) => console.error("Temp voice config log failed", error));
        await interaction.reply({ content: `Temporary voice rooms enabled. Lobby: <#${lobby.id}>.${category ? ` Category: <#${category.id}>.` : ""}`, ephemeral: true });
        return;
      }
      if (subcommand === "disable") {
        await prisma.guildSettings.upsert({
          where: { guildId: guild.id }, create: { guildId: guild.id },
          update: { tempVoiceLobbyId: null, tempVoiceCategoryId: null }
        });
        await sendBotActionLog(guild, "TEMP_VOICE_DISABLED", actorId, "Disabled automatic temporary voice room creation.").catch((error) => console.error("Temp voice disable log failed", error));
        await interaction.reply({ content: "Temporary voice room creation is now disabled.", ephemeral: true });
        return;
      }
      await interaction.reply({
        content: `Temporary voice lobby: ${current?.tempVoiceLobbyId ? `<#${current.tempVoiceLobbyId}>` : "Disabled"}\nCategory: ${current?.tempVoiceCategoryId ? `<#${current.tempVoiceCategoryId}>` : "None"}`,
        ephemeral: true
      });
      return;
    }

    if (interaction.commandName === "role") {
      if (!hasPermission(interaction, PermissionFlagsBits.ManageRoles)) {
        await interaction.reply({ content: "You need Manage Roles permission.", ephemeral: true });
        return;
      }
      const subcommand = interaction.options.getSubcommand();
      const targetUser = interaction.options.getUser("member", true);
      const roleOption = interaction.options.getRole("role", true);
      const [member, actor, botMember, role] = await Promise.all([
        guild.members.fetch(targetUser.id), guild.members.fetch(actorId), guild.members.fetchMe(),
        guild.roles.fetch(roleOption.id)
      ]);
      if (!role || role.managed || !role.editable || !botMember.permissions.has(PermissionFlagsBits.ManageRoles)) {
        await interaction.reply({ content: "I cannot manage that role. Check my Manage Roles permission and role hierarchy.", ephemeral: true });
        return;
      }
      if (actorId !== guild.ownerId && role.comparePositionTo(actor.roles.highest) >= 0) {
        await interaction.reply({ content: "Your highest role must be above the role you want to manage.", ephemeral: true });
        return;
      }
      if (member.id === guild.ownerId || (actorId !== guild.ownerId && member.roles.highest.comparePositionTo(actor.roles.highest) >= 0)) {
        await interaction.reply({ content: "You cannot manage a member with an equal or higher role.", ephemeral: true });
        return;
      }
      if (subcommand === "add") {
        await member.roles.add(role, `Role assigned by ${interaction.user.tag}`);
      } else {
        await member.roles.remove(role, `Role removed by ${interaction.user.tag}`);
      }
      await prisma.auditEvent.create({ data: {
        guildId: guild.id, actorId, targetId: member.id,
        action: subcommand === "add" ? "ROLE_ASSIGNED" : "ROLE_REMOVED",
        metadata: { roleId: role.id, roleName: role.name, source: "slash-command" }
      } }).catch((error) => console.error("Role action audit failed", error));
      await sendBotActionLog(guild, subcommand === "add" ? "ROLE_ASSIGNED" : "ROLE_REMOVED", actorId, role.name + " " + (subcommand === "add" ? "assigned to " : "removed from ") + member.user.tag, member.id).catch((error) => console.error("Role log failed", error));
      await interaction.reply({ content: `${subcommand === "add" ? "Assigned" : "Removed"} **${role.name}** ${subcommand === "add" ? "to" : "from"} <@${member.id}>.`, ephemeral: true });
      return;
    }

    if (interaction.commandName === "schedule-post") {
      if (!hasPermission(interaction, PermissionFlagsBits.ManageGuild)) {
        await interaction.reply({ content: "You need Manage Server permission to schedule posts.", ephemeral: true });
        return;
      }
      const channelOption = interaction.options.getChannel("channel", true);
      const channel = await guild.channels.fetch(channelOption.id);
      const content = interaction.options.getString("message", true).trim();
      const sendAt = new Date(interaction.options.getString("send_at", true));
      const repeat = interaction.options.getString("repeat") ?? "none";
      const repeatEveryMinutes = repeat === "hourly" ? 60 : repeat === "daily" ? 1440 : repeat === "weekly" ? 10080 : null;
      if (!channel || !channel.isTextBased() || !("send" in channel) || !Number.isFinite(sendAt.getTime()) ||
          sendAt.getTime() < Date.now() + 60_000 || sendAt.getTime() > Date.now() + 365 * 86_400_000) {
        await interaction.reply({ content: "Choose a text channel and a valid future date/time (at least 1 minute and within 1 year).", ephemeral: true });
        return;
      }
      const job = await prisma.scheduledMessage.create({
        data: { guildId: guild.id, channelId: channel.id, content, sendAt, repeatEveryMinutes, createdBy: actorId }
      });
      await prisma.auditEvent.create({ data: {
        guildId: guild.id, actorId, action: "SCHEDULED_POST_CREATED",
        metadata: { scheduleId: job.id, channelId: channel.id, sendAt: sendAt.toISOString(), repeatEveryMinutes }
      } }).catch((error) => console.error("Scheduled post audit failed", error));
      await sendBotActionLog(guild, "SCHEDULED_POST_CREATED", actorId, "Scheduled a post for <#" + channel.id + "> at " + sendAt.toISOString() + " (" + repeat + ").").catch((error) => console.error("Schedule log failed", error));
      await interaction.reply({ content: `Post scheduled for <t:${Math.floor(sendAt.getTime()/1000)}:F> in <#${channel.id}>.`, ephemeral: true });
      return;
    }

    if (interaction.commandName === "welcome") {
      if (!hasPermission(interaction, PermissionFlagsBits.ManageGuild)) {
        await interaction.reply({ content: "You need Manage Server permission to configure welcome messages.", ephemeral: true });
        return;
      }
      const subcommand = interaction.options.getSubcommand();
      const current = await prisma.guildSettings.findUnique({ where: { guildId: guild.id } });
      const config = (current?.automod ?? {}) as Record<string, unknown>;
      if (subcommand === "set-auto-role" || subcommand === "disable-auto-role") {
        const roleId = subcommand === "set-auto-role" ? interaction.options.getRole("role", true).id : null;
        if (roleId) {
          const [role, botMember] = await Promise.all([guild.roles.fetch(roleId), guild.members.fetchMe()]);
          if (!role || role.managed || !role.editable || !botMember.permissions.has(PermissionFlagsBits.ManageRoles)) {
            await interaction.reply({ content: "I cannot assign that role. Check Manage Roles and ensure the role is below my highest role.", ephemeral: true }); return;
          }
        }
        const next = { ...config, autoRoleId: roleId };
        await prisma.guildSettings.upsert({ where: { guildId: guild.id }, create: { guildId: guild.id, automod: JSON.parse(JSON.stringify(next)) as Prisma.InputJsonObject }, update: { automod: JSON.parse(JSON.stringify(next)) as Prisma.InputJsonObject } });
        await sendBotActionLog(guild, roleId ? "AUTO_ROLE_CONFIGURED" : "AUTO_ROLE_DISABLED", actorId, roleId ? "Automatic join role set to <@&" + roleId + ">." : "Automatic join role disabled.").catch(() => undefined);
        await interaction.reply({ content: roleId ? "New members will receive <@&" + roleId + "> when they join." : "Automatic join role assignment disabled.", ephemeral: true });
        return;
      }

      if (subcommand === "set-rules") {
        const rules = interaction.options.getString("rules", true).trim();
        if (!rules) {
          await interaction.reply({ content: "Enter the server rules to send to new members.", ephemeral: true });
          return;
        }
        const next = { ...config, welcomeEnabled: true, welcomeRules: rules };
        await prisma.guildSettings.upsert({
          where: { guildId: guild.id },
          create: { guildId: guild.id, automod: JSON.parse(JSON.stringify(next)) as Prisma.InputJsonObject },
          update: { automod: JSON.parse(JSON.stringify(next)) as Prisma.InputJsonObject }
        });
        await prisma.auditEvent.create({ data: {
          guildId: guild.id, actorId, action: "WELCOME_RULES_UPDATED",
          metadata: { enabled: true, rulesLength: rules.length }
        } }).catch((error) => console.error("Welcome rules audit failed", error));
        await sendBotActionLog(guild, "WELCOME_RULES_UPDATED", actorId, "Welcome rule DMs enabled/updated. Rules length: " + rules.length).catch((error) => console.error("Welcome config log failed", error));
        await interaction.reply({ content: "Welcome rule DMs are now **enabled**. New members will receive these rules by DM.", ephemeral: true });
        return;
      }
      if (subcommand === "disable") {
        const next = { ...config, welcomeEnabled: false };
        await prisma.guildSettings.upsert({
          where: { guildId: guild.id },
          create: { guildId: guild.id, automod: JSON.parse(JSON.stringify(next)) as Prisma.InputJsonObject },
          update: { automod: JSON.parse(JSON.stringify(next)) as Prisma.InputJsonObject }
        });
        await sendBotActionLog(guild, "WELCOME_RULES_DISABLED", actorId, "Disabled welcome rule DMs.").catch((error) => console.error("Welcome disable log failed", error));
        await interaction.reply({ content: "Welcome rule DMs are now **disabled**.", ephemeral: true });
        return;
      }
      if (subcommand === "status") {
        await interaction.reply({
          content: `Welcome DMs: **${config.welcomeEnabled === true ? "Enabled" : "Disabled"}**\nRules configured: **${typeof config.welcomeRules === "string" && config.welcomeRules.trim() ? "Yes" : "No"}**`,
          ephemeral: true
        });
        return;
      }
    }

    if (interaction.commandName === "announce") {
      if (!hasPermission(interaction, PermissionFlagsBits.ManageGuild)) {
        await interaction.reply({ content: "You need Manage Server permission to send announcements.", ephemeral: true });
        return;
      }
      const channelOption = interaction.options.getChannel("channel", true);
      const channel = await guild.channels.fetch(channelOption.id);
      const content = interaction.options.getString("message", true).trim();
      if (!channel || !channel.isTextBased() || !("send" in channel)) {
        await interaction.reply({ content: "Choose a text or announcement channel.", ephemeral: true });
        return;
      }
      await interaction.deferReply({ ephemeral: true });
      const sent = await channel.send({ content, allowedMentions: { parse: [] } });
      if (channel.type === ChannelType.GuildAnnouncement) {
        await sent.crosspost().catch((error) => console.error("Announcement crosspost failed", error));
      }
      await prisma.auditEvent.create({ data: {
        guildId: guild.id, actorId, action: "ANNOUNCEMENT_SENT",
        metadata: { channelId: channel.id, messageId: sent.id }
      } }).catch((error) => console.error("Announcement audit failed", error));
      await sendBotActionLog(guild, "ANNOUNCEMENT_SENT", actorId, "Announcement sent to <#" + channel.id + "> · Message ID " + sent.id).catch((error) => console.error("Announcement log failed", error));
      await interaction.editReply("Announcement sent successfully.");
      return;
    }

    if (interaction.commandName === "create-channel") {
      if (!hasPermission(interaction, PermissionFlagsBits.ManageChannels)) {
        await interaction.reply({ content: "You need Manage Channels permission.", ephemeral: true });
        return;
      }
      const rawName = interaction.options.getString("name", true).trim();
      const name = rawName.normalize("NFKC").toLowerCase().replace(/[^a-z0-9-_]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "").slice(0, 100);
      if (!name) { await interaction.reply({ content: "Invalid channel name.", ephemeral: true }); return; }
      await guild.channels.fetch();
      const existing = guild.channels.cache.find(channel => normalizeDiscordChannelName(channel.name) === normalizeDiscordChannelName(name));
      if (existing) { await interaction.reply({ content: "A channel with this name already exists: <#" + existing.id + ">. No duplicate was created.", ephemeral: true }); return; }
      const normalized = normalizeDiscordChannelName(name);
      const similar = [...guild.channels.cache.values()].filter(channel => channel.type === type).map(channel => ({ channel, distance: channelNameDistance(normalized, normalizeDiscordChannelName(channel.name)) })).filter(item => item.distance <= Math.max(1, Math.floor(normalized.length * 0.22))).sort((a, b) => a.distance - b.distance)[0];
      if (similar) { await interaction.reply({ content: "Possible typo or duplicate: <#" + similar.channel.id + "> is very similar to **" + similar.channel.name + "**. Check it before creating another channel.", ephemeral: true }); return; }
      const kind = interaction.options.getString("type", true);
      const type = kind === "voice" ? ChannelType.GuildVoice : kind === "announcement" ? ChannelType.GuildAnnouncement : kind === "category" ? ChannelType.GuildCategory : ChannelType.GuildText;
      const created = await guild.channels.create({ name, type });
      await sendBotActionLog(guild, "CHANNEL_CREATED", actorId, "Created channel " + created.name + " (" + created.id + "), type: " + type + ".").catch((error) => console.error("Channel creation log failed", error));
      await interaction.reply({ content: `Created channel <#${created.id}>.`, ephemeral: true });
      return;
    }

    if (interaction.commandName === "create-role") {
      if (!hasPermission(interaction, PermissionFlagsBits.ManageRoles)) {
        await interaction.reply({ content: "You need Manage Roles permission.", ephemeral: true });
        return;
      }
      const name = interaction.options.getString("name", true).trim();
      const role = await guild.roles.create({ name, reason: `Created by ${interaction.user.tag} using Noise Bot` });
      await sendBotActionLog(guild, "ROLE_CREATED", actorId, "Created role " + role.name + " (" + role.id + ").").catch((error) => console.error("Role creation log failed", error));
      await interaction.reply({ content: `Created role **${role.name}** (${role.id}).`, ephemeral: true });
      return;
    }

        if (interaction.commandName === "badwords") {
      if (!hasPermission(interaction, PermissionFlagsBits.ManageGuild)) { await interaction.reply({ content: "You need Manage Server permission to manage the profanity filter.", ephemeral: true }); return; }
      const sub = interaction.options.getSubcommand();
      const word = (interaction.options.getString("word") ?? "").trim().normalize("NFKC").toLocaleLowerCase().replace(/\s+/g, " ");
      const custom = await prisma.badWord.findMany({ where: { guildId: guild.id }, orderBy: { word: "asc" } });
      if (sub === "list") {
        const sections = [
          "**Built-in multilingual terms (" + BUILTIN_BADWORD_COUNT + ")**\n" + getBuiltinBlockedWords().join(", "),
          "**Custom server terms (" + custom.length + ")**\n" + (custom.map(entry => entry.word + " [" + entry.language + "]").join(", ") || "None")
        ];
        const pages: string[] = [];
        for (const section of sections) {
          let page = "";
          for (const token of section.split(/(?<=, )/)) {
            if ((page + token).length > 1700) { if (page) pages.push(page); page = token; }
            else page += token;
          }
          if (page) pages.push(page);
        }
        await interaction.reply({ content: pages[0] ?? "No blocked terms configured.", ephemeral: true });
        for (const page of pages.slice(1)) await interaction.followUp({ content: page, ephemeral: true });
        return;
      }
      if (sub === "search") {
        const builtIn = findBlockedTerm(word) !== null;
        const customMatch = custom.some(entry => entry.word === word);
        await interaction.reply({ content: builtIn || customMatch ? "`" + word + "` is in the blocked filter." : "`" + word + "` is not currently blocked.", ephemeral: true }); return;
      }
      if (!word || word.length > 80 || !/^[\p{L}\p{N} ]+$/u.test(word)) { await interaction.reply({ content: "Use letters, numbers and spaces only (maximum 80 characters).", ephemeral: true }); return; }
      if (sub === "add") {
        const language = interaction.options.getString("language") ?? "custom";
        try { await prisma.badWord.create({ data: { guildId: guild.id, word, language, createdBy: actorId } });
          customWordCache.delete(guild.id);
          await prisma.auditEvent.create({ data: { guildId: guild.id, actorId, action: "BADWORD_ADDED", metadata: { word, language } } });
          await sendBotActionLog(guild, "BADWORD_ADDED", actorId, "Added a custom blocked term for language " + language + ".", actorId).catch(() => undefined);
          await interaction.reply({ content: "Added `" + word + "` to the server filter.", ephemeral: true });
        } catch { await interaction.reply({ content: "That word is already in the custom filter.", ephemeral: true }); }
        return;
      }
      if (sub === "remove") {
        const removed = await prisma.badWord.deleteMany({ where: { guildId: guild.id, word } });
        if (removed.count) { customWordCache.delete(guild.id); await prisma.auditEvent.create({ data: { guildId: guild.id, actorId, action: "BADWORD_REMOVED", metadata: { word } } }); await sendBotActionLog(guild, "BADWORD_REMOVED", actorId, "Removed a custom blocked term.", actorId).catch(() => undefined); }
        await interaction.reply({ content: removed.count ? "Removed `" + word + "` from the custom filter." : "That custom word was not found. Built-in words cannot be removed.", ephemeral: true }); return;
      }
    }

    if (interaction.commandName === "automod") {
      if (!hasPermission(interaction, PermissionFlagsBits.ManageGuild)) {
        await interaction.reply({ content: "You need Manage Server permission to configure automatic moderation.", ephemeral: true });
        return;
      }
      const subcommand = interaction.options.getSubcommand();
      const current = await prisma.guildSettings.findUnique({ where: { guildId: guild.id } });
      const config = (current?.automod ?? {}) as {
        enabled?: boolean; bannedWords?: string[]; blockLinks?: boolean;
        antiSpam?: boolean; maxMessages?: number; windowSeconds?: number;
        repeatMessage?: boolean; maxRepeats?: number; mentionSpam?: boolean; maxMentions?: number; antiRaid?: boolean;
      };
      const words = Array.isArray(config.bannedWords)
        ? config.bannedWords.filter((word): word is string => typeof word === "string" && word.trim().length > 0)
        : [];
      const saveConfig = async (next: typeof config) => {
        await prisma.guildSettings.upsert({
          where: { guildId: guild.id },
          create: { guildId: guild.id, automod: JSON.parse(JSON.stringify(next)) as Prisma.InputJsonObject },
          update: { automod: JSON.parse(JSON.stringify(next)) as Prisma.InputJsonObject }
        });
        await prisma.auditEvent.create({
          data: {
            guildId: guild.id, actorId, action: "AUTOMOD_SETTINGS_UPDATED",
            metadata: { operation: subcommand, wordCount: (next.bannedWords ?? []).length }
          }
        }).catch((error) => console.error("Automod settings audit failed", error));
        await sendBotActionLog(guild, "AUTOMOD_SETTINGS_UPDATED", actorId, "Automatic moderation configuration changed: " + subcommand + ". Blocked words: " + (next.bannedWords ?? []).length).catch((error) => console.error("Automod settings log failed", error));
      };

      if (subcommand === "mention-enable" || subcommand === "mention-disable" || subcommand === "raid-enable" || subcommand === "raid-disable") {
        const next = { ...config,
          mentionSpam: subcommand === "mention-enable" ? true : subcommand === "mention-disable" ? false : config.mentionSpam,
          antiRaid: subcommand === "raid-enable" ? true : subcommand === "raid-disable" ? false : config.antiRaid
        };
        await saveConfig(next);
        await interaction.reply({ content: subcommand.startsWith("mention-") ? "Mention-spam protection " + (next.mentionSpam ? "enabled" : "disabled") + "." : "Join-burst raid alerts " + (next.antiRaid ? "enabled" : "disabled") + ".", ephemeral: true });
        return;
      }

      if (subcommand === "enable" || subcommand === "disable") {
        const enabled = subcommand === "enable";
        await saveConfig({ ...config, enabled, bannedWords: words });
        await interaction.reply({
          content: enabled
            ? "Automatic moderation is now **enabled**. Blocked words will be deleted automatically."
            : "Automatic moderation is now **disabled**. Messages will no longer be filtered.",
          ephemeral: true
        });
        return;
      }

      if (subcommand === "add-word" || subcommand === "add") {
        const word = interaction.options.getString("word", true).trim().toLowerCase().replace(/\s+/g, " ");
        if (!word || word.length > 80) {
          await interaction.reply({ content: "Enter a word or phrase between 1 and 80 characters.", ephemeral: true });
          return;
        }
        if (words.includes(word)) {
          await interaction.reply({ content: "That word or phrase is already on the blocked list.", ephemeral: true });
          return;
        }
        if (words.length >= 100) {
          await interaction.reply({ content: "The blocked list is full (100 entries). Remove an entry before adding another.", ephemeral: true });
          return;
        }
        const nextWords = [...words, word];
        await saveConfig({ ...config, bannedWords: nextWords });
        await interaction.reply({
          content: `Added \`${word}\` to the blocked list. Current entries: **${nextWords.length}**. Filter status: **${config.enabled ? "Enabled" : "Disabled"}**. Use \`/automod enable\` to activate it.`,
          ephemeral: true
        });
        return;
      }

      if (subcommand === "remove-word" || subcommand === "remove") {
        const word = interaction.options.getString("word", true).trim().toLowerCase().replace(/\s+/g, " ");
        const nextWords = words.filter((entry) => entry !== word);
        if (nextWords.length === words.length) {
          await interaction.reply({ content: "That exact word or phrase is not in the blocked list.", ephemeral: true });
          return;
        }
        await saveConfig({ ...config, bannedWords: nextWords });
        await interaction.reply({ content: `Removed \`${word}\`. Remaining entries: **${nextWords.length}**.`, ephemeral: true });
        return;
      }

      if (subcommand === "list-words" || subcommand === "list") {
        const listing = words.length
          ? words.map((word, index) => `${index + 1}. \`${word}\``).join("\n")
          : "No blocked words configured.";
        await interaction.reply({ content: `**Custom blocked words (${words.length}/100)**\n${listing}\n\nBuilt-in multilingual profanity pack: **${BUILTIN_BADWORD_COUNT} terms** (English, Malayalam script/Manglish, Hindi/Hinglish, Tamil and Telugu).`, ephemeral: true });
        return;
      }

      if (subcommand === "status") {
        await interaction.reply({
          content: [
            "**Noise Bot AutoMod Status**",
            `Filter: **${config.enabled ? "Enabled" : "Disabled"}**`,
            `Built-in multilingual terms: **${BUILTIN_BADWORD_COUNT}**`,
            `Custom blocked words: **${words.length}**`,
            `Link filter: **${config.blockLinks ? "Enabled" : "Disabled"}**`,
            `Anti-spam: **${config.antiSpam ? "Enabled" : "Disabled"}**`,
            `Repeated messages: **${config.repeatMessage ? "Enabled" : "Disabled"}**`
          ].join("\n"),
          ephemeral: true
        });
        return;
      }
    }

    if (interaction.commandName === "duty-panel") {
      if (!hasPermission(interaction, PermissionFlagsBits.ManageRoles)) {
        await interaction.reply({ content: "You need Manage Roles permission to post the moderator duty panel.", ephemeral: true });
        return;
      }
      const destination = interaction.options.getChannel("channel", true);
      const onDutyRoleId = interaction.options.getRole("on_duty_role", true).id;
      const offDutyRoleId = interaction.options.getRole("off_duty_role", true).id;
      if (onDutyRoleId === offDutyRoleId) {
        await interaction.reply({ content: "Choose two different roles for On Duty and Off Duty.", ephemeral: true });
        return;
      }
      const [onDutyRole, offDutyRole, botMember] = await Promise.all([
        guild.roles.fetch(onDutyRoleId), guild.roles.fetch(offDutyRoleId), guild.members.fetchMe()
      ]);
      if (!onDutyRole || !offDutyRole || onDutyRole.managed || offDutyRole.managed ||
          !onDutyRole.editable || !offDutyRole.editable ||
          !botMember.permissions.has(PermissionFlagsBits.ManageRoles)) {
        await interaction.reply({ content: "I cannot assign these roles. Give me Manage Roles and move my bot role above both duty roles.", ephemeral: true });
        return;
      }
      const buttons = new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder().setCustomId(`moderator-duty:on:${onDutyRole.id}:${offDutyRole.id}`).setLabel("Go On Duty").setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId(`moderator-duty:off:${onDutyRole.id}:${offDutyRole.id}`).setLabel("Go Off Duty").setStyle(ButtonStyle.Secondary)
      );
      await (destination as TextChannel).send({
        content: "**Moderator Duty Status**\nUse the buttons below to update your status. Only members with the Discord **Moderate Members** permission can use this panel. Your On Duty and Off Duty roles will be switched automatically.",
        components: [buttons], allowedMentions: { parse: [] }
      });
      await interaction.reply({ content: "Moderator duty panel posted.", ephemeral: true });
      return;
    }
    if (interaction.commandName === "role-panel") {
      if (!hasPermission(interaction, PermissionFlagsBits.ManageRoles)) {
        await interaction.reply({ content: "You need Manage Roles permission.", ephemeral: true });
        return;
      }
      const destination = interaction.options.getChannel("channel", true);
      if (destination.type !== ChannelType.GuildText && destination.type !== ChannelType.GuildAnnouncement) {
        await interaction.reply({ content: "Choose a text or announcement channel.", ephemeral: true });
        return;
      }
      const settings = await prisma.guildSettings.findUnique({ where: { guildId: guild.id } });
      const roleIds = (settings?.selfRoleIds ?? []).slice(0, 25);
      const roles = (await Promise.all(roleIds.map((id) => guild.roles.fetch(id).catch(() => null))))
        .filter((role): role is NonNullable<typeof role> => Boolean(role && !role.managed && role.editable));
      if (!roles.length) {
        await interaction.reply({ content: "No assignable self-service roles are configured. Configure them in the dashboard first.", ephemeral: true });
        return;
      }
      const rows: ActionRowBuilder<ButtonBuilder>[] = [];
      for (let i = 0; i < roles.length; i += 5) {
        const row = new ActionRowBuilder<ButtonBuilder>();
        for (const role of roles.slice(i, i + 5)) {
          row.addComponents(new ButtonBuilder().setCustomId("self-role:" + role.id).setLabel(role.name.slice(0, 80)).setStyle(ButtonStyle.Secondary));
        }
        rows.push(row);
      }
      const heading = interaction.options.getString("title")?.trim() || "Choose your server roles";
      await (destination as TextChannel).send({ content: heading, components: rows, allowedMentions: { parse: [] } });
      await sendBotActionLog(guild, "SELF_ROLE_PANEL_POSTED", actorId, "Posted self-service role panel in <#" + destination.id + "> with " + roles.length + " roles.").catch((error) => console.error("Role panel log failed", error));
      await interaction.reply({ content: "Self-service role panel posted.", ephemeral: true });
      return;
    }
    if (interaction.commandName === "self-role") {
      const roleId = interaction.options.getString("role_id", true).trim();
      if (!/^\d{17,20}$/.test(roleId)) {
        await interaction.reply({ content: "Enter a valid role ID.", ephemeral: true });
        return;
      }
      const settings = await prisma.guildSettings.findUnique({ where: { guildId: guild.id } });
      const allowedRoles = settings?.selfRoleIds ?? [];
      if (!allowedRoles.includes(roleId)) {
        await interaction.reply({ content: "That role is not enabled for self-service.", ephemeral: true });
        return;
      }
      const role = await guild.roles.fetch(roleId);
      if (!role || role.managed || !role.editable) {
        await interaction.reply({ content: "I cannot assign that role. Check my role hierarchy and permissions.", ephemeral: true });
        return;
      }
      const member = await guild.members.fetch(actorId);
      const removing = member.roles.cache.has(roleId);
      if (removing) await member.roles.remove(roleId, "Self-service role toggle");
      else await member.roles.add(roleId, "Self-service role toggle");
      await prisma.auditEvent.create({ data: {
        guildId: guild.id, actorId, targetId: actorId,
        action: removing ? "SELF_ROLE_REMOVE" : "SELF_ROLE_ADD",
        metadata: { roleId, roleName: role.name }
      } }).catch((error) => console.error("Self-role audit failed", error));
      await sendBotActionLog(guild, removing ? "SELF_ROLE_REMOVE" : "SELF_ROLE_ADD", actorId, "Self-service role " + (removing ? "removed: " : "added: ") + role.name, actorId).catch((error) => console.error("Self-role log failed", error));
      await interaction.reply({ content: removing ? `Removed **${role.name}** from your roles.` : `Added **${role.name}** to your roles.`, ephemeral: true });
      return;
    }

    if (interaction.commandName === "voice-disconnect") {
      if (!hasPermission(interaction, PermissionFlagsBits.MoveMembers)) {
        await interaction.reply({ content: "You need Move Members permission to disconnect users from voice channels.", ephemeral: true });
        return;
      }

      const selectedChannel = interaction.options.getChannel("channel", true);
      const channel = await guild.channels.fetch(selectedChannel.id);
      if (!channel || (channel.type !== ChannelType.GuildVoice && channel.type !== ChannelType.GuildStageVoice)) {
        await interaction.reply({ content: "Select a voice or stage channel.", ephemeral: true });
        return;
      }
      const reason = interaction.options.getString("reason")?.trim() || "Voice channel moderation";
      const botMember = await guild.members.fetchMe();
      if (!botMember.permissionsIn(channel).has(PermissionFlagsBits.MoveMembers)) {
        await interaction.reply({ content: "I need the Move Members permission in that voice channel.", ephemeral: true });
        return;
      }

      const targetUser = interaction.options.getUser("member");
      if (targetUser) {
        const target = await guild.members.fetch(targetUser.id).catch(() => null);
        if (!target) {
          await interaction.reply({ content: "That member is not in this server.", ephemeral: true });
          return;
        }
        if (target.voice.channelId !== channel.id) {
          await interaction.reply({ content: "That member is not connected to the selected voice channel.", ephemeral: true });
          return;
        }
        const eligibility = await canModerateTarget(guild.id, actorId, target.id);
        if (!eligibility.allowed) {
          await interaction.reply({ content: eligibility.reason, ephemeral: true });
          return;
        }
        if (target.roles.highest.comparePositionTo(botMember.roles.highest) >= 0) {
          await interaction.reply({ content: "I cannot move this member because their highest role is not below my highest role.", ephemeral: true });
          return;
        }
        await target.voice.setChannel(null, reason);
        const entry = await recordCase(guild.id, target.id, actorId, "VOICE_DISCONNECT", reason, {
          channelId: channel.id, channelName: channel.name, source: "slash-command"
        });
        const logChannel = guild.channels.cache.find((candidate) =>
          candidate.name === "🛠〢ᴍᴏᴅꜱ-logs" && candidate.isTextBased() && "send" in candidate
        );
        if (logChannel && logChannel.isTextBased() && "send" in logChannel) {
          await logChannel.send({ content: `🔊 **Voice disconnect**\nMember: <@${target.id}>\nChannel: <#${channel.id}>\nModerator: <@${actorId}>\nReason: ${reason}\nCase: #${entry.caseNumber}` }).catch(() => undefined);
        }
        await interaction.reply({ content: `Disconnected <@${target.id}> from <#${channel.id}> · Case #${entry.caseNumber}`, ephemeral: true });
        return;
      }

      const actorMember = await guild.members.fetch(actorId);
      const members = [...channel.members.values()].filter((member) =>
        member.id !== actorId &&
        member.id !== guild.ownerId &&
        !member.user.bot &&
        member.roles.highest.comparePositionTo(actorMember.roles.highest) < 0 &&
        member.roles.highest.comparePositionTo(botMember.roles.highest) < 0
      );
      if (!members.length) {
        await interaction.reply({ content: "There are no eligible members to disconnect from that channel.", ephemeral: true });
        return;
      }

      const buttons = new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder().setCustomId("voice-disconnect-confirm").setLabel("Disconnect everyone").setStyle(ButtonStyle.Danger),
        new ButtonBuilder().setCustomId("voice-disconnect-cancel").setLabel("Cancel").setStyle(ButtonStyle.Secondary)
      );
      await interaction.reply({
        content: `**Confirm voice disconnect**\nChannel: <#${channel.id}>\nEligible members: **${members.length}**\nYourself, the server owner and bots are excluded.\nReason: ${reason}\nThis will disconnect everyone listed above. Confirm within 30 seconds.`,
        components: [buttons],
        ephemeral: true
      });
      const reply = await interaction.fetchReply();
      const collector = reply.createMessageComponentCollector({
        time: 30_000,
        max: 1,
        filter: (button) => button.user.id === actorId
      });
      collector.on("collect", async (button) => {
        if (button.customId === "voice-disconnect-cancel") {
          await button.update({ content: "Voice disconnect cancelled. No members were moved.", components: [] });
          return;
        }
        await button.update({ content: "Disconnecting members…", components: [] });
        let disconnected = 0;
        let failed = 0;
        for (const member of members) {
          if (member.voice.channelId !== channel.id) continue;
          try {
            await member.voice.setChannel(null, reason);
            disconnected++;
            await recordCase(guild.id, member.id, actorId, "VOICE_DISCONNECT", reason, {
              channelId: channel.id, channelName: channel.name, source: "slash-command-bulk"
            });
          } catch (error) {
            failed++;
            console.error(`Could not disconnect member ${member.id} from voice channel ${channel.id}`, error);
          }
        }
        const logChannel = guild.channels.cache.find((candidate) =>
          candidate.name === "🛠〢ᴍᴏᴅꜱ-logs" && candidate.isTextBased() && "send" in candidate
        );
        if (logChannel && logChannel.isTextBased() && "send" in logChannel) {
          await logChannel.send({ content: `🔊 **Bulk voice disconnect**\nChannel: <#${channel.id}>\nModerator: <@${actorId}>\nDisconnected: **${disconnected}** · Failed: **${failed}**\nReason: ${reason}` }).catch(() => undefined);
        }
        await button.editReply({ content: `Voice disconnect complete · Disconnected: **${disconnected}** · Failed: **${failed}** · Channel: <#${channel.id}>`, components: [] });
      });
      collector.on("end", async (collected) => {
        if (!collected.size) {
          await interaction.editReply({ content: "Confirmation expired. No members were disconnected.", components: [] }).catch(() => undefined);
        }
      });
      return;
    }

    if (interaction.commandName === "ping") {
      await interaction.reply({ content: `Pong · ${client.ws.ping}ms`, ephemeral: true });
      return;
    }

    if (interaction.commandName === "warn" || interaction.commandName === "warnings") {
      if (!hasPermission(interaction, PermissionFlagsBits.ModerateMembers)) {
        await interaction.reply({ content: "You need Moderate Members permission.", ephemeral: true });
        return;
      }
      const target = interaction.options.getUser("member", true);
      if (interaction.commandName === "warnings") {
        const cases = await prisma.moderationCase.findMany({
          where: { guildId: guild.id, targetId: target.id, type: "WARN" },
          orderBy: { createdAt: "desc" },
          take: 50
        });
        const activeCases = cases.filter(entry => { const meta = entry.metadata as { expiresAt?: string } | null; return !meta?.expiresAt || new Date(meta.expiresAt).getTime() > Date.now(); }).slice(0, 10);
        const rows = activeCases.map(entry => { const meta = entry.metadata as { expiresAt?: string } | null; const expiry = meta?.expiresAt ? " · expires <t:" + Math.floor(new Date(meta.expiresAt).getTime() / 1000) + ":R>" : ""; return "• #" + entry.caseNumber + " · <t:" + Math.floor(entry.createdAt.getTime() / 1000) + ":R>" + expiry + " · " + entry.reason; });
        await interaction.reply({ content: rows.length ? "Active warnings for <@" + target.id + ">:\n" + rows.join("\n") : "No active warnings found.", ephemeral: true });
        return;
      }
      const eligibility = await canModerateTarget(guild.id, actorId, target.id);
      if (!eligibility.allowed) {
        await interaction.reply({ content: eligibility.reason, ephemeral: true });
        return;
      }
      const reason = interaction.options.getString("reason", true);
      const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60_000);
      const entry = await recordCase(guild.id, target.id, actorId, "WARN", reason, { expiresAt: expiresAt.toISOString(), expiryDays: 30 });
      const settings = await prisma.guildSettings.findUnique({ where: { guildId: guild.id } });
      const config = (settings?.automod ?? {}) as Record<string, unknown>;
      let escalationMessage = "";
      if (config.warningEscalationEnabled === true) {
        const recent = await prisma.moderationCase.findMany({ where: { guildId: guild.id, targetId: target.id, type: "WARN", createdAt: { gte: new Date(Date.now() - 30 * 24 * 60 * 60_000) } }, orderBy: { createdAt: "desc" }, take: 50 });
        const activeCount = recent.filter(item => { const meta = item.metadata as { expiresAt?: string } | null; return !meta?.expiresAt || new Date(meta.expiresAt).getTime() > Date.now(); }).length;
        const threshold = Math.min(10, Math.max(2, Number(config.warningThreshold) || 3));
        const timeoutMinutes = Math.min(1440, Math.max(1, Number(config.warningTimeoutMinutes) || 10));
        if (activeCount >= threshold) {
          const member = await guild.members.fetch(target.id).catch(() => null);
          if (member?.moderatable) {
            try {
              await member.timeout(timeoutMinutes * 60_000, "Automatic escalation after " + activeCount + " active warnings in 30 days.");
              const timeoutCase = await recordCase(guild.id, target.id, client.user?.id ?? "0", "AUTO_TIMEOUT", "Automatic escalation after " + activeCount + " active warnings.", { warningCount: activeCount, threshold, timeoutMinutes });
              escalationMessage = " Automatic escalation applied: timeout for " + timeoutMinutes + " minute(s) · Case #" + timeoutCase.caseNumber + ".";
              await sendBotActionLog(guild, "WARNING_ESCALATION", client.user?.id ?? "0", "Automatic timeout applied after " + activeCount + " active warnings.", target.id).catch(() => undefined);
            } catch (error) {
              escalationMessage = " Escalation threshold reached, but the timeout failed. Check bot permissions and role hierarchy.";
              await sendBotActionLog(guild, "WARNING_ESCALATION_FAILED", client.user?.id ?? "0", error instanceof Error ? error.message : "Timeout failed.", target.id).catch(() => undefined);
            }
          } else { escalationMessage = " Escalation threshold reached, but the bot could not timeout this member because of permissions or role hierarchy."; }
        }
      }
      let dmSent = false;
      try {
        await target.send({
          embeds: [new EmbedBuilder()
            .setColor(0xF1C40F)
            .setTitle("⚠️ Official server warning · Case #" + entry.caseNumber)
            .setDescription("You have received a warning in **" + guild.name + "**.")
            .addFields(
              { name: "Reason", value: reason.slice(0, 1024) },
              { name: "Issued by", value: "<@!" + actorId + ">", inline: true },
              { name: "Case number", value: "#" + entry.caseNumber, inline: true }
            )
            .setFooter({ text: "Please follow the server rules. Contact the moderation team if you believe this was issued in error." })
            .setTimestamp()],
          allowedMentions: { parse: [] }
        });
        dmSent = true;
      } catch (error) {
        console.warn("Could not DM warning to member " + target.id + "; their DMs may be closed.", error);
      }
      await interaction.reply({
        content: "Warning recorded for <@!" + target.id + "> · Case #" + entry.caseNumber + ". " + (dmSent ? "The member was notified by DM." : "The warning DM could not be delivered; the case is still recorded.") + escalationMessage,
        ephemeral: true
      });
      return;
    }

    if (interaction.commandName === "tempban") {
      if (!hasPermission(interaction, PermissionFlagsBits.BanMembers)) { await interaction.reply({ content: "You need Ban Members permission.", ephemeral: true }); return; }
      const target = interaction.options.getUser("member", true);
      const reason = interaction.options.getString("reason", true);
      const minutes = interaction.options.getInteger("minutes", true);
      const eligibility = await canModerateTarget(guild.id, actorId, target.id);
      if (!eligibility.allowed) { await interaction.reply({ content: eligibility.reason, ephemeral: true }); return; }
      const member = await guild.members.fetch(target.id);
      const botMember = await guild.members.fetchMe();
      if (!member.bannable || !botMember.permissions.has(PermissionFlagsBits.BanMembers)) { await interaction.reply({ content: "I cannot ban this member. Check my Ban Members permission and role hierarchy.", ephemeral: true }); return; }
      const executeAt = new Date(Date.now() + minutes * 60_000);
      const job = await prisma.scheduledAction.create({ data: { guildId: guild.id, kind: "TEMP_UNBAN", targetId: target.id, actorId, executeAt, metadata: { reason, durationMinutes: minutes } } });
      try { await member.ban({ reason: reason + " · Temporary ban for " + minutes + " minute(s)", deleteMessageSeconds: 0 }); }
      catch (error) { await prisma.scheduledAction.update({ where: { id: job.id }, data: { status: "FAILED", lastError: error instanceof Error ? error.message : "Ban failed." } }); throw error; }
      const entry = await recordCase(guild.id, target.id, actorId, "TEMP_BAN", reason, { durationMinutes: minutes, unbanAt: executeAt.toISOString(), scheduledActionId: job.id });
      await sendBotActionLog(guild, "TEMP_BAN_CREATED", actorId, "Temporarily banned " + target.tag + " for " + minutes + " minute(s). Automatic unban scheduled.", target.id).catch(() => undefined);
      await interaction.reply({ content: "Temporarily banned <@" + target.id + "> for " + minutes + " minute(s). Automatic unban is scheduled for <t:" + Math.floor(executeAt.getTime() / 1000) + ":F> · Case #" + entry.caseNumber + ".", ephemeral: true });
      return;
    }

    if (interaction.commandName === "lockdown") {
      if (!hasPermission(interaction, PermissionFlagsBits.ManageChannels)) { await interaction.reply({ content: "Manage Channels permission is required.", ephemeral: true }); return; }
      const botMember = await guild.members.fetchMe();
      if (!botMember.permissions.has(PermissionFlagsBits.ManageChannels)) { await interaction.reply({ content: "I need Manage Channels permission to lock text channels.", ephemeral: true }); return; }
      const existing = await prisma.auditEvent.findMany({ where: { guildId: guild.id, action: "SERVER_LOCKDOWN_ACTIVE" }, orderBy: { createdAt: "desc" }, take: 10 });
      if (existing.some(row => ["pending", "active"].includes(String((row.metadata as {status?:string} | null)?.status)))) { await interaction.reply({ content: "A server lockdown is already active. Use /unlockdown to restore the saved permissions.", ephemeral: true }); return; }
      await interaction.deferReply({ ephemeral: true });
      const channels = await guild.channels.fetch();
      if (!channels) throw new Error("Could not fetch server channels for lockdown.");
      const textChannels = [...channels.values()].filter((channel): channel is TextChannel | import("discord.js").NewsChannel => Boolean(channel && (channel.type === ChannelType.GuildText || channel.type === ChannelType.GuildAnnouncement)));
      const snapshot = textChannels.map(channel => {
        const overwrite = channel.permissionOverwrites.cache.get(guild.id);
        const sendState = overwrite?.allow.has(PermissionFlagsBits.SendMessages) ? "allow" : overwrite?.deny.has(PermissionFlagsBits.SendMessages) ? "deny" : "inherit";
        return { channelId: channel.id, sendState };
      });
      const reason = interaction.options.getString("reason")?.trim() || "Emergency server lockdown";
      const record = await prisma.auditEvent.create({ data: { guildId: guild.id, actorId, action: "SERVER_LOCKDOWN_ACTIVE", metadata: { status: "pending", reason, snapshot } } });
      try {
        for (const item of snapshot) {
          const channel = channels.get(item.channelId);
          if (channel && (channel.type === ChannelType.GuildText || channel.type === ChannelType.GuildAnnouncement)) await channel.permissionOverwrites.edit(guild.id, { SendMessages: false }, { reason });
        }
        await prisma.auditEvent.update({ where: { id: record.id }, data: { metadata: { status: "active", reason, snapshot, startedAt: new Date().toISOString() } } });
        await sendBotActionLog(guild, "SERVER_LOCKDOWN_STARTED", actorId, "Emergency lockdown enabled across " + snapshot.length + " text channels. Reason: " + reason).catch(() => undefined);
        await interaction.editReply("Server lockdown enabled. @everyone can no longer send messages in " + snapshot.length + " text channels. Use /unlockdown to restore previous permissions.");
      } catch (error) {
        for (const item of snapshot) {
          const channel = channels.get(item.channelId);
          if (!channel || (channel.type !== ChannelType.GuildText && channel.type !== ChannelType.GuildAnnouncement)) continue;
          const value = item.sendState === "allow" ? true : item.sendState === "deny" ? false : null;
          await channel.permissionOverwrites.edit(guild.id, { SendMessages: value }, { reason: "Rollback incomplete server lockdown" }).catch(() => undefined);
        }
        await prisma.auditEvent.update({ where: { id: record.id }, data: { metadata: { status: "failed", reason, snapshot } } });
        throw error;
      }
      return;
    }

    if (interaction.commandName === "unlockdown") {
      if (!hasPermission(interaction, PermissionFlagsBits.ManageChannels)) { await interaction.reply({ content: "Manage Channels permission is required.", ephemeral: true }); return; }
      await interaction.deferReply({ ephemeral: true });
      const records = await prisma.auditEvent.findMany({ where: { guildId: guild.id, action: "SERVER_LOCKDOWN_ACTIVE" }, orderBy: { createdAt: "desc" }, take: 20 });
      const active = records.find(row => ["pending", "active"].includes(String((row.metadata as {status?:string} | null)?.status)));
      if (!active) { await interaction.editReply("No active Noise Bot lockdown was found."); return; }
      const metadata = active.metadata as { status?: string; snapshot?: Array<{channelId:string;sendState:string}> };
      const channels = await guild.channels.fetch();
      if (!channels) throw new Error("Could not fetch server channels to restore lockdown.");
      let restored = 0;
      for (const item of metadata.snapshot ?? []) {
        const channel = channels.get(item.channelId);
        if (!channel || (channel.type !== ChannelType.GuildText && channel.type !== ChannelType.GuildAnnouncement)) continue;
        const value = item.sendState === "allow" ? true : item.sendState === "deny" ? false : null;
        await channel.permissionOverwrites.edit(guild.id, { SendMessages: value }, { reason: "Noise Bot lockdown ended" });
        const overwrite = channel.permissionOverwrites.cache.get(guild.id);
        if (overwrite && overwrite.allow.bitfield === 0n && overwrite.deny.bitfield === 0n) await overwrite.delete("Restore original lockdown permissions");
        restored++;
      }
      await prisma.auditEvent.update({ where: { id: active.id }, data: { action: "SERVER_LOCKDOWN_ENDED", metadata: { ...metadata, status: "ended", restored, endedAt: new Date().toISOString() } } });
      await sendBotActionLog(guild, "SERVER_LOCKDOWN_ENDED", actorId, "Lockdown ended. Restored @everyone send-message permissions in " + restored + " text channels.").catch(() => undefined);
      await interaction.editReply("Lockdown ended. Previous @everyone send-message permissions restored in " + restored + " channels.");
      return;
    }
    if (interaction.commandName === "unban") {
      if (!hasPermission(interaction, PermissionFlagsBits.BanMembers)) { await interaction.reply({ content: "You need Ban Members permission.", ephemeral: true }); return; }
      const userId = interaction.options.getString("user_id", true).trim();
      const reason = interaction.options.getString("reason", true);
      if (!/^\d{17,20}$/.test(userId)) { await interaction.reply({ content: "Enter a valid Discord user ID.", ephemeral: true }); return; }
      const ban = await guild.bans.fetch(userId).catch(() => null);
      if (!ban) { await interaction.reply({ content: "That user is not currently banned.", ephemeral: true }); return; }
      await guild.members.unban(userId, reason);
      const entry = await recordCase(guild.id, userId, actorId, "UNBAN", reason);
      await interaction.reply({ content: "Ban removed for <@" + userId + "> · Case #" + entry.caseNumber, ephemeral: true });
      return;
    }
    if (interaction.commandName === "untimeout") {
      if (!hasPermission(interaction, PermissionFlagsBits.ModerateMembers)) { await interaction.reply({ content: "You need Moderate Members permission.", ephemeral: true }); return; }
      const target = interaction.options.getUser("member", true);
      const eligibility = await canModerateTarget(guild.id, actorId, target.id);
      if (!eligibility.allowed) { await interaction.reply({ content: eligibility.reason, ephemeral: true }); return; }
      const member = await guild.members.fetch(target.id);
      if (!member.isCommunicationDisabled()) { await interaction.reply({ content: "This member does not currently have an active timeout.", ephemeral: true }); return; }
      if (!member.moderatable) { await interaction.reply({ content: "I cannot remove this timeout. Check my permissions and role hierarchy.", ephemeral: true }); return; }
      const reason = interaction.options.getString("reason", true);
      await member.timeout(null, reason);
      const entry = await recordCase(guild.id, target.id, actorId, "UNTIMEOUT", reason);
      await interaction.reply({ content: "Timeout removed for <@" + target.id + "> · Case #" + entry.caseNumber, ephemeral: true });
      return;
    }

    if (["timeout", "kick", "ban"].includes(interaction.commandName)) {
      const permission = interaction.commandName === "timeout"
        ? PermissionFlagsBits.ModerateMembers
        : interaction.commandName === "kick" ? PermissionFlagsBits.KickMembers : PermissionFlagsBits.BanMembers;
      if (!hasPermission(interaction, permission)) {
        await interaction.reply({ content: "You do not have the required moderation permission.", ephemeral: true });
        return;
      }

      const target = interaction.options.getUser("member", true);
      const eligibility = await canModerateTarget(guild.id, actorId, target.id);
      if (!eligibility.allowed) {
        await interaction.reply({ content: eligibility.reason, ephemeral: true });
        return;
      }

      const member = await guild.members.fetch(target.id);
      const reason = interaction.options.getString("reason", true);
      if (interaction.commandName === "timeout") {
        if (!member.moderatable) {
          await interaction.reply({ content: "I cannot timeout this member. Check my permissions and role hierarchy.", ephemeral: true });
          return;
        }
        const minutes = interaction.options.getInteger("minutes", true);
        await member.timeout(minutes * 60_000, reason);
      } else if (interaction.commandName === "kick") {
        if (!member.kickable) {
          await interaction.reply({ content: "I cannot kick this member. Check my permissions and role hierarchy.", ephemeral: true });
          return;
        }
        await member.kick(reason);
      } else {
        if (!member.bannable) {
          await interaction.reply({ content: "I cannot ban this member. Check my permissions and role hierarchy.", ephemeral: true });
          return;
        }
        await member.ban({ reason });
      }

      const type = interaction.commandName.toUpperCase();
      const entry = await recordCase(guild.id, target.id, actorId, type, reason);
      await interaction.reply({ content: `${type} completed for <@${target.id}> · Case #${entry.caseNumber}`, ephemeral: true });
      return;
    }

    if (interaction.commandName === "purge-user") {
      if (!hasPermission(interaction, PermissionFlagsBits.ManageMessages)) {
        await interaction.reply({ content: "You need Manage Messages permission.", ephemeral: true });
        return;
      }

      const target = interaction.options.getUser("member", true);
      if (target.bot) {
        await interaction.reply({ content: "Bot messages are excluded.", ephemeral: true });
        return;
      }

      const scope = interaction.options.getString("scope") ?? "channel";
      const scanLimit = interaction.options.getInteger("scan_limit") ?? 1000;
      const afterInput = interaction.options.getString("date_after");
      const beforeInput = interaction.options.getString("date_before");
      const afterTime = afterInput ? Date.parse(afterInput + "T00:00:00.000Z") : undefined;
      const beforeTime = beforeInput ? Date.parse(beforeInput + "T00:00:00.000Z") : undefined;
      if ((afterInput && (!/^\d{4}-\d{2}-\d{2}$/.test(afterInput) || !Number.isFinite(afterTime))) || (beforeInput && (!/^\d{4}-\d{2}-\d{2}$/.test(beforeInput) || !Number.isFinite(beforeTime))) || (afterTime !== undefined && beforeTime !== undefined && afterTime >= beforeTime)) {
        await interaction.reply({ content: "Use valid YYYY-MM-DD dates, with date_after earlier than date_before.", ephemeral: true });
        return;
      }
      const botMember = await guild.members.fetchMe();
      let selectedChannels: TextChannel[] = [];

      if (scope === "server") {
        selectedChannels = guild.channels.cache
          .filter((candidate) => candidate.type === ChannelType.GuildText || candidate.type === ChannelType.GuildAnnouncement)
          .map((candidate) => candidate as TextChannel);
      } else {
        const current = interaction.channel;
        if (!current || (current.type !== ChannelType.GuildText && current.type !== ChannelType.GuildAnnouncement)) {
          await interaction.reply({ content: "Use this command in a server text channel, or select the entire server scope.", ephemeral: true });
          return;
        }
        selectedChannels = [current as TextChannel];
      }

      const requiredChannelPermissions = [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.ReadMessageHistory,
        PermissionFlagsBits.ManageMessages
      ];
      const accessibleChannels = selectedChannels.filter((candidate) =>
        candidate.permissionsFor(botMember)?.has(requiredChannelPermissions)
      );
      let skippedChannels = selectedChannels.length - accessibleChannels.length;
      if (!accessibleChannels.length) {
        await interaction.reply({ content: "I do not have View Channel, Read Message History and Manage Messages in any selected text channel.", ephemeral: true });
        return;
      }

      await interaction.deferReply({ ephemeral: true });
      const matchesByChannel = new Map<TextChannel, Message[]>();
      let scanned = 0;
      let channelsVisited = 0;

      for (const textChannel of accessibleChannels) {
        if (scanned >= scanLimit) break;
        channelsVisited++;
        const channelMatches: Message[] = [];
        let before: string | undefined;
        try {
          while (scanned < scanLimit) {
            const pageLimit = Math.min(100, scanLimit - scanned);
            const page = await textChannel.messages.fetch({ limit: pageLimit, ...(before ? { before } : {}) });
            if (!page.size) break;
            scanned += page.size;
            for (const message of page.values()) if (message.author.id === target.id && (afterTime === undefined || message.createdTimestamp >= afterTime) && (beforeTime === undefined || message.createdTimestamp < beforeTime)) channelMatches.push(message);
            before = page.last()?.id;
            if (!before || page.size < pageLimit) break;
          }
        } catch {
          skippedChannels++;
        }
        if (channelMatches.length) matchesByChannel.set(textChannel, channelMatches);
      }

      const matches = [...matchesByChannel.values()].flat();
      const scanLimitReached = scanned >= scanLimit;
      if (!matches.length) {
        await interaction.editReply(
          `No messages by <@${target.id}> found in ${scanned} scanned messages. Channels skipped: ${skippedChannels}.${scanLimitReached ? " Scan limit reached; increase scan_limit for a wider search." : ""}`
        );
        return;
      }

      const recent = matches.filter((message) => Date.now() - message.createdTimestamp < FOURTEEN_DAYS);
      const old = matches.filter((message) => Date.now() - message.createdTimestamp >= FOURTEEN_DAYS);
      const channelSummary = [...matchesByChannel.entries()]
        .slice(0, 8)
        .map(([textChannel, channelMessages]) => `<#${textChannel.id}>: ${channelMessages.length}`)
        .join(" · ");
      const moreChannels = matchesByChannel.size > 8 ? ` · +${matchesByChannel.size - 8} more channels` : "";
      const buttons = new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder().setCustomId("purge-confirm").setLabel("Confirm deletion").setStyle(ButtonStyle.Danger),
        new ButtonBuilder().setCustomId("purge-cancel").setLabel("Cancel").setStyle(ButtonStyle.Secondary)
      );
      await interaction.editReply({
        content: `**Cleanup preview**\nTarget: <@${target.id}> · Scope: ${scope === "server" ? "Entire server" : "This channel"}\nChannels scanned: ${accessibleChannels.length - (skippedChannels > 0 ? skippedChannels : 0)} · Channels skipped: ${skippedChannels}\nMessages scanned: ${scanned} · Matched: ${matches.length}\nRecent: ${recent.length} · Older than 14 days: ${old.length}\n${channelSummary}${moreChannels}\n${scanLimitReached ? "Scan limit reached; some older messages may remain. " : ""}\nThis cannot be undone. Confirm within 30 seconds.`,
        components: [buttons]
      });

      const reply = await interaction.fetchReply();
      const collector = reply.createMessageComponentCollector({
        time: 30_000,
        max: 1,
        filter: (button) => button.user.id === actorId
      });
      collector.on("collect", async (button) => {
        if (button.customId === "purge-cancel") {
          await button.update({ content: "Cleanup cancelled. No messages deleted.", components: [] });
          return;
        }
        await button.update({ content: "Cleanup running…", components: [] });
        let deleted = 0;
        let failed = 0;
        for (const [textChannel, channelMessages] of matchesByChannel) {
          const recentMessages = channelMessages.filter((message) => Date.now() - message.createdTimestamp < FOURTEEN_DAYS);
          const oldMessages = channelMessages.filter((message) => Date.now() - message.createdTimestamp >= FOURTEEN_DAYS);
          for (let index = 0; index < recentMessages.length; index += 100) {
            const group = recentMessages.slice(index, index + 100);
            try {
              if (group.length === 1) {
                await group[0]!.delete();
                deleted++;
              } else {
                const result = await textChannel.bulkDelete(group, true);
                deleted += result.size;
                failed += group.length - result.size;
              }
            } catch {
              failed += group.length;
            }
          }
          for (const message of oldMessages) {
            try {
              await message.delete();
              deleted++;
            } catch {
              failed++;
            }
          }
        }
        await recordCase(guild.id, target.id, actorId, "PURGE_USER", "Confirmed user-message cleanup", {
          scope, channelsScanned: channelsVisited, channelsSkipped: skippedChannels,
          scanned, matched: matches.length, deleted, failed, scanLimitReached, dateAfter: afterInput ?? null, dateBefore: beforeInput ?? null
        });
        await button.editReply({
          content: `Cleanup finished · Deleted: **${deleted}** · Failed/skipped: **${failed}** · Scanned: **${scanned}** · Scope: **${scope}**`
        });
      });
      collector.on("end", async (collected) => {
        if (!collected.size) {
          await interaction.editReply({ content: "Confirmation expired or was not completed by the initiating moderator. No messages were deleted.", components: [] }).catch(() => undefined);
        }
      });
      return;
    }
  } catch (error) {
    console.error("Command failed", error);
    const message = "Command failed. Check permissions, role hierarchy and bot logs.";
    if (interaction.deferred || interaction.replied) {
      await interaction.followUp({ content: message, ephemeral: true }).catch(() => undefined);
    } else {
      await interaction.reply({ content: message, ephemeral: true }).catch(() => undefined);
    }
  }
});

async function shutdown() {
  await prisma.$disconnect();
  client.destroy();
  process.exit(0);
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

const healthServer = createServer((request, response) => {
  if (request.url !== "/healthz") {
    response.writeHead(404).end("Not found");
    return;
  }
  const ready = client.isReady();
  response.writeHead(ready ? 200 : 503, { "content-type": "application/json" });
  response.end(JSON.stringify({ status: ready ? "ok" : "starting", discordConnected: ready }));
});
healthServer.listen(Number(process.env.PORT ?? 3000), "0.0.0.0", () => {
  console.log(`Health endpoint listening on port ${process.env.PORT ?? 3000}`);
});

startDashboardControls(client, prisma);
client.login(token);

import "dotenv/config";
import { createServer } from "node:http";
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  Client,
  Events,
  GatewayIntentBits,
  Message,
  PermissionFlagsBits,
  TextChannel
} from "discord.js";
import { Prisma, PrismaClient } from "@prisma/client";
import { commandDefinitions } from "./commands.js";
import { findProfanity, getBuiltinWords } from "./profanity.js";
import { startDashboardControls } from "./dashboard-controls.js";

const prisma = new PrismaClient();
const token = process.env.DISCORD_TOKEN;
if (!token) throw new Error("DISCORD_TOKEN is required");

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    ...(process.env.ENABLE_MEMBER_INTENT === "true" ? [GatewayIntentBits.GuildMembers] : []),
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.GuildVoiceStates,
    GatewayIntentBits.MessageContent
  ]
});
const FOURTEEN_DAYS = 14 * 24 * 60 * 60 * 1000;
const customWordCache = new Map<string, string[]>();
const customWordCacheLoadedAt = new Map<string, number>();

async function getCustomWords(guildId: string): Promise<string[]> {
  if (Date.now() - (customWordCacheLoadedAt.get(guildId) ?? 0) > 20_000) {
    try {
      const rows = await prisma.badWord.findMany({ where: { guildId }, select: { word: true } });
      customWordCache.set(guildId, rows.map((entry) => entry.word));
      customWordCacheLoadedAt.set(guildId, Date.now());
    } catch (error) {
      console.error("Could not refresh custom profanity words", error);
    }
  }
  return customWordCache.get(guildId) ?? [];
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
  return result;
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

client.on(Events.GuildCreate, async (guild) => {
  try {
    const words = await prisma.badWord.findMany({ where: { guildId: guild.id }, select: { word: true } });
    customWordCache.set(guild.id, words.map((entry) => entry.word));
    customWordCacheLoadedAt.set(guild.id, Date.now());
  } catch (error) { console.error("Could not load guild profanity dictionary", error); }
  console.log(`Noise Bot joined guild ${guild.name} (${guild.id})`);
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
  console.log(`Connected guilds: ${readyClient.guilds.cache.map((guild) => `${guild.name} (${guild.id})`).join(", ") || "none"}`);
  try {
    await prisma.$connect();
    console.log("Moderation database connected.");
    const configuredWords = await prisma.badWord.findMany({ select: { guildId: true, word: true } });
    for (const guild of readyClient.guilds.cache.values()) {
      customWordCache.set(guild.id, configuredWords.filter((entry) => entry.guildId === guild.id).map((entry) => entry.word));
      customWordCacheLoadedAt.set(guild.id, Date.now());
    }
  } catch (error) {
    console.error("Moderation database connection failed; moderation persistence is unavailable.", error);
  }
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

client.on(Events.MessageCreate, async (message) => {
  if (!message.guild || message.author.bot || !message.content) return;
  const customWords = await getCustomWords(message.guild.id);
  const matchedTerm = findProfanity(message.content, customWords);
  if (!matchedTerm) return;

  try {
    await message.delete();
    const warning = await message.channel.send({
      content: `⚠️ <@${message.author.id}> Your message was removed because it contained language blocked by this server's multilingual profanity filter.`
    });
    setTimeout(() => { void warning.delete().catch(() => undefined); }, 8_000);

    const logChannel = message.guild.channels.cache.find(
      (channel) => channel.name === "🛠〢ᴍᴏᴅꜱ-logs" && channel.isTextBased() && "send" in channel
    );
    if (logChannel && logChannel.isTextBased() && "send" in logChannel) {
      await logChannel.send({
        content: `🛡️ **AutoMod · Profanity removed**\nMember: <@${message.author.id}> (${message.author.tag})\nChannel: <#${message.channelId}>\nMessage ID: ${message.id}\nMatched term: ||${matchedTerm}||`
      }).catch(() => undefined);
    }
    await recordCase(message.guild.id, message.author.id, client.user!.id, "AUTO_MOD", "Blocked multilingual profanity", {
      channelId: message.channelId,
      messageId: message.id,
      matchedTerm
    }).catch((error) => console.error("Could not record AutoMod case", error));
  } catch (error) {
    console.error("AutoMod could not remove a message. Check Manage Messages permission.", error);
  }
});

client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isChatInputCommand() || !interaction.inGuild() || !interaction.guild) return;
  const guild = interaction.guild;
  const actorId = interaction.user.id;

  try {
    if (interaction.commandName === "badwords") {
      if (!hasPermission(interaction, PermissionFlagsBits.ManageGuild)) {
        await interaction.reply({ content: "You need Manage Server permission to manage the profanity filter.", ephemeral: true });
        return;
      }
      const subcommand = interaction.options.getSubcommand();
      const builtins = getBuiltinWords();
      const custom = await prisma.badWord.findMany({ where: { guildId: guild.id }, orderBy: { word: "asc" } });
      if (subcommand === "list") {
        const sections = [
          "**Built-in English / Malayalam / Manglish words**\n" + builtins.join(", "),
          "**Custom server words**\n" + (custom.map((entry) => entry.word).join(", ") || "None added yet.")
        ];
        const pages: string[] = [];
        for (const section of sections) {
          let current = "";
          for (const item of section.split(/(?<=, )/)) {
            if ((current + item).length > 1700) { if (current) pages.push(current); current = item; }
            else current += item;
          }
          if (current) pages.push(current);
        }
        await interaction.reply({ content: pages[0] ?? "No blocked words configured.", ephemeral: true });
        for (const page of pages.slice(1)) await interaction.followUp({ content: page, ephemeral: true });
        return;
      }
      const word = (interaction.options.getString("word") ?? "").trim().normalize("NFKC").toLocaleLowerCase();
      if (subcommand === "search") {
        const normalized = word.replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/\s+/g, " ");
        const foundBuiltin = builtins.some((entry) => entry.toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/\s+/g, " ") === normalized);
        const foundCustom = custom.some((entry) => entry.word === word);
        await interaction.reply({ content: foundBuiltin || foundCustom ? `🔎 **${word}** is in the blocked-word filter.` : `🔎 **${word}** is not currently in the blocked-word filter.`, ephemeral: true });
        return;
      }
      if (subcommand === "add") {
        if (!word || !/^[\p{L}\p{N} ]+$/u.test(word)) {
          await interaction.reply({ content: "Use letters, numbers and spaces only.", ephemeral: true });
          return;
        }
        const language = interaction.options.getString("language") ?? "custom";
        try {
          await prisma.badWord.create({ data: { guildId: guild.id, word, language, createdBy: actorId } });
          customWordCache.set(guild.id, [...(customWordCache.get(guild.id) ?? []), word]);
          customWordCacheLoadedAt.set(guild.id, Date.now());
          await interaction.reply({ content: `Added **${word}** to this server's profanity filter.`, ephemeral: true });
        } catch {
          await interaction.reply({ content: "That word is already in the custom filter.", ephemeral: true });
        }
        return;
      }
      if (subcommand === "remove") {
        const removed = await prisma.badWord.deleteMany({ where: { guildId: guild.id, word } });
        if (removed.count) {
          customWordCache.set(guild.id, (customWordCache.get(guild.id) ?? []).filter((entry) => entry !== word));
          customWordCacheLoadedAt.set(guild.id, Date.now());
          await interaction.reply({ content: `Removed **${word}** from the custom filter. Built-in words cannot be removed.`, ephemeral: true });
        } else {
          await interaction.reply({ content: "That word is not in the custom filter. Built-in words cannot be removed.", ephemeral: true });
        }
        return;
      }
    }

    if (interaction.commandName === "voice-disconnect") {
      if (!hasPermission(interaction, PermissionFlagsBits.MoveMembers)) {
        await interaction.reply({ content: "You need Move Members permission to disconnect users from voice channels.", ephemeral: true });
        return;
      }

      const channel = interaction.options.getChannel("channel", true);
      if (channel.type !== ChannelType.GuildVoice && channel.type !== ChannelType.GuildStageVoice) {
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
          await logChannel.send({ content: `🔊 **Voice disconnect**\\nMember: <@${target.id}>\\nChannel: <#${channel.id}>\\nModerator: <@${actorId}>\\nReason: ${reason}\\nCase: #${entry.caseNumber}` }).catch(() => undefined);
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
        content: `**Confirm voice disconnect**\\nChannel: <#${channel.id}>\\nEligible members: **${members.length}**\\nYourself, the server owner and bots are excluded.\\nReason: ${reason}\\nThis will disconnect everyone listed above. Confirm within 30 seconds.`,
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
          await logChannel.send({ content: `🔊 **Bulk voice disconnect**\\nChannel: <#${channel.id}>\\nModerator: <@${actorId}>\\nDisconnected: **${disconnected}** · Failed: **${failed}**\\nReason: ${reason}` }).catch(() => undefined);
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
          take: 10
        });
        const rows = cases.map((entry) => `• #${entry.caseNumber} · <t:${Math.floor(entry.createdAt.getTime() / 1000)}:R> · ${entry.reason}`);
        await interaction.reply({ content: rows.length ? `Recent warnings for <@${target.id}>:\n${rows.join("\n")}` : "No warnings found.", ephemeral: true });
        return;
      }
      const eligibility = await canModerateTarget(guild.id, actorId, target.id);
      if (!eligibility.allowed) {
        await interaction.reply({ content: eligibility.reason, ephemeral: true });
        return;
      }
      const reason = interaction.options.getString("reason", true);
      const entry = await recordCase(guild.id, target.id, actorId, "WARN", reason);
      await interaction.reply({ content: `Warning recorded for <@${target.id}> · Case #${entry.caseNumber}`, ephemeral: true });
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
            for (const message of page.values()) if (message.author.id === target.id) channelMatches.push(message);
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
          scanned, matched: matches.length, deleted, failed, scanLimitReached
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

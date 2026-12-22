import { ChannelType, PermissionFlagsBits, SlashCommandBuilder } from "discord.js";

const moderator = PermissionFlagsBits.ModerateMembers;
const manageMessages = PermissionFlagsBits.ManageMessages;

export const commandDefinitions = [
  new SlashCommandBuilder()
    .setName("automod")
    .setDescription("Manage Noise Bot automatic moderation.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((s) => s.setName("enable").setDescription("Enable automatic moderation."))
    .addSubcommand((s) => s.setName("disable").setDescription("Disable automatic moderation."))
    .addSubcommand((s) => s.setName("add-word").setDescription("Add a blocked word or phrase.")
      .addStringOption((o) => o.setName("word").setDescription("Word or phrase to block").setRequired(true).setMaxLength(80)))
    .addSubcommand((s) => s.setName("remove-word").setDescription("Remove a blocked word or phrase.")
      .addStringOption((o) => o.setName("word").setDescription("Exact word or phrase to remove").setRequired(true).setMaxLength(80)))
    .addSubcommand((s) => s.setName("list-words").setDescription("Show the current blocked words."))
    .addSubcommand((s) => s.setName("status").setDescription("Show automatic moderation status.")),

  new SlashCommandBuilder()
    .setName("ping")
    .setDescription("Check Noise Bot response."),
  new SlashCommandBuilder()
    .setName("warn")
    .setDescription("Record a member warning.")
    .setDefaultMemberPermissions(moderator)
    .addUserOption((o) => o.setName("member").setDescription("Member to warn").setRequired(true))
    .addStringOption((o) => o.setName("reason").setDescription("Reason").setRequired(true).setMaxLength(500)),
  new SlashCommandBuilder()
    .setName("warnings")
    .setDescription("View a member's recent warnings.")
    .setDefaultMemberPermissions(moderator)
    .addUserOption((o) => o.setName("member").setDescription("Member to inspect").setRequired(true)),
  new SlashCommandBuilder()
    .setName("timeout")
    .setDescription("Temporarily prevent a member from interacting.")
    .setDefaultMemberPermissions(moderator)
    .addUserOption((o) => o.setName("member").setDescription("Member to timeout").setRequired(true))
    .addIntegerOption((o) => o.setName("minutes").setDescription("Duration (1–40320 minutes)").setMinValue(1).setMaxValue(40320).setRequired(true))
    .addStringOption((o) => o.setName("reason").setDescription("Reason").setRequired(true).setMaxLength(500)),
  new SlashCommandBuilder()
    .setName("untimeout")
    .setDescription("Remove an active timeout from a member.")
    .setDefaultMemberPermissions(moderator)
    .addUserOption((o) => o.setName("member").setDescription("Member to untimeout").setRequired(true))
    .addStringOption((o) => o.setName("reason").setDescription("Reason").setRequired(true).setMaxLength(500)),
  new SlashCommandBuilder()
    .setName("unban")
    .setDescription("Remove a member ban by Discord user ID.")
    .setDefaultMemberPermissions(PermissionFlagsBits.BanMembers)
    .addStringOption((o) => o.setName("user_id").setDescription("Banned user Discord ID").setRequired(true))
    .addStringOption((o) => o.setName("reason").setDescription("Reason").setRequired(true).setMaxLength(500)),
  new SlashCommandBuilder()
    .setName("kick")
    .setDescription("Remove a member from this server.")
    .setDefaultMemberPermissions(PermissionFlagsBits.KickMembers)
    .addUserOption((o) => o.setName("member").setDescription("Member to kick").setRequired(true))
    .addStringOption((o) => o.setName("reason").setDescription("Reason").setRequired(true).setMaxLength(500)),
  new SlashCommandBuilder()
    .setName("ban")
    .setDescription("Ban a member from this server.")
    .setDefaultMemberPermissions(PermissionFlagsBits.BanMembers)
    .addUserOption((o) => o.setName("member").setDescription("Member to ban").setRequired(true))
    .addStringOption((o) => o.setName("reason").setDescription("Reason").setRequired(true).setMaxLength(500)),
  new SlashCommandBuilder()
    .setName("duty-panel")
    .setDescription("Post a moderator On Duty / Off Duty button panel.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageRoles)
    .addChannelOption((o) => o.setName("channel").setDescription("Text channel for the duty panel").addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement).setRequired(true))
    .addRoleOption((o) => o.setName("on_duty_role").setDescription("Existing On Duty role").setRequired(true))
    .addRoleOption((o) => o.setName("off_duty_role").setDescription("Existing Off Duty role").setRequired(true)),
  new SlashCommandBuilder()
    .setName("role-panel")
    .setDescription("Post buttons for members to choose approved self-service roles.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageRoles)
    .addChannelOption((o) => o.setName("channel").setDescription("Text or announcement channel for the role panel").addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement).setRequired(true))
    .addStringOption((o) => o.setName("title").setDescription("Panel heading").setMaxLength(200)),
  new SlashCommandBuilder()
    .setName("self-role")
    .setDescription("Toggle a server-approved self-service role.")
    .addStringOption((o) => o.setName("role_id").setDescription("Role ID from the approved self-service role list").setRequired(true)),
  new SlashCommandBuilder()
    .setName("purge-user")
    .setDescription("Preview then delete a member's messages in this channel or across the server.")
    .setDefaultMemberPermissions(manageMessages)
    .addUserOption((o) => o.setName("member").setDescription("Member whose messages will be removed").setRequired(true))
    .addStringOption((o) => o.setName("scope").setDescription("Where to scan for the member's messages").addChoices({ name: "This channel", value: "channel" }, { name: "Entire server", value: "server" }))
    .addIntegerOption((o) => o.setName("scan_limit").setDescription("Total messages to inspect (1–5000)").setMinValue(1).setMaxValue(5000))
    .addStringOption((o) => o.setName("date_after").setDescription("Only messages on or after this date (YYYY-MM-DD)").setMaxLength(10))
    .addStringOption((o) => o.setName("date_before").setDescription("Only messages before this date (YYYY-MM-DD)").setMaxLength(10))
].map((command) => command.toJSON());

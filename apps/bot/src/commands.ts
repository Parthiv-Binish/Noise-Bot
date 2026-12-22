import { ChannelType, PermissionFlagsBits, SlashCommandBuilder } from "discord.js";

const moderator = PermissionFlagsBits.ModerateMembers;
const manageMessages = PermissionFlagsBits.ManageMessages;

export const commandDefinitions = [
  new SlashCommandBuilder()
    .setName("badwords")
    .setDescription("Manage the server's multilingual profanity filter.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((s) => s.setName("list").setDescription("Show the built-in and custom blocked words."))
    .addSubcommand((s) => s.setName("add").setDescription("Add a word to this server's filter.")
      .addStringOption((o) => o.setName("word").setDescription("Word or phrase to block").setRequired(true).setMaxLength(80))
      .addStringOption((o) => o.setName("language").setDescription("Word language").addChoices(
        { name: "Malayalam", value: "malayalam" }, { name: "Manglish", value: "manglish" }, { name: "English", value: "english" }, { name: "Other", value: "custom" })))
    .addSubcommand((s) => s.setName("remove").setDescription("Remove a custom word from this server's filter.")
      .addStringOption((o) => o.setName("word").setDescription("Exact custom word or phrase").setRequired(true).setMaxLength(80)))
    .addSubcommand((s) => s.setName("search").setDescription("Check whether a word is in the filter.")
      .addStringOption((o) => o.setName("word").setDescription("Word to search for").setRequired(true).setMaxLength(80))),
  new SlashCommandBuilder()
    .setName("ping")
    .setDescription("Check Noise Bot response."),
  new SlashCommandBuilder()
    .setName("voice-disconnect")
    .setDescription("Disconnect one member or everyone from a selected voice channel.")
    .setDefaultMemberPermissions(PermissionFlagsBits.MoveMembers)
    .addChannelOption((o) => o.setName("channel").setDescription("Voice or stage channel to disconnect from").addChannelTypes(ChannelType.GuildVoice, ChannelType.GuildStageVoice).setRequired(true))
    .addUserOption((o) => o.setName("member").setDescription("Specific member; leave empty to disconnect everyone in the channel"))
    .addStringOption((o) => o.setName("reason").setDescription("Reason for the disconnect").setMaxLength(500)),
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
    .setName("purge-user")
    .setDescription("Preview then delete a member's messages in this channel or across the server.")
    .setDefaultMemberPermissions(manageMessages)
    .addUserOption((o) => o.setName("member").setDescription("Member whose messages will be removed").setRequired(true))
    .addStringOption((o) => o.setName("scope").setDescription("Where to scan for the member's messages").addChoices({ name: "This channel", value: "channel" }, { name: "Entire server", value: "server" }))
    .addIntegerOption((o) => o.setName("scan_limit").setDescription("Total messages to inspect (1–5000)").setMinValue(1).setMaxValue(5000))
].map((command) => command.toJSON());

import { ChannelType, PermissionFlagsBits, SlashCommandBuilder } from "discord.js";

const moderator = PermissionFlagsBits.ModerateMembers;
const manageMessages = PermissionFlagsBits.ManageMessages;

export const commandDefinitions = [
  new SlashCommandBuilder()
    .setName("voice-disconnect")
    .setDescription("Disconnect one member or everyone from a selected voice channel.")
    .setDefaultMemberPermissions(PermissionFlagsBits.MoveMembers)
    .addChannelOption((o) => o.setName("channel").setDescription("Voice or stage channel to disconnect from").addChannelTypes(ChannelType.GuildVoice, ChannelType.GuildStageVoice).setRequired(true))
    .addUserOption((o) => o.setName("member").setDescription("Specific member; leave empty to disconnect everyone in the channel"))
    .addStringOption((o) => o.setName("reason").setDescription("Reason for the disconnect").setMaxLength(500)),

  new SlashCommandBuilder()
    .setName("vc-join")
    .setDescription("Get a temporary VC access role (maximum 3 members at a time)."),
  new SlashCommandBuilder()
    .setName("vc-leave")
    .setDescription("Release your temporary VC access role and free a slot."),
  new SlashCommandBuilder()
    .setName("vc-access")
    .setDescription("Manage temporary access to a private voice channel.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
    .addSubcommand(s => s.setName("invite").setDescription("Grant temporary voice access.")
      .addChannelOption(o => o.setName("channel").setDescription("Private voice channel").addChannelTypes(ChannelType.GuildVoice).setRequired(true))
      .addUserOption(o => o.setName("member").setDescription("Member to invite").setRequired(true))
      .addIntegerOption(o => o.setName("minutes").setDescription("Duration in minutes (default 15)").setMinValue(1).setMaxValue(1440)))
    .addSubcommand(s => s.setName("remove").setDescription("End temporary voice access now.")
      .addChannelOption(o => o.setName("channel").setDescription("Voice channel").addChannelTypes(ChannelType.GuildVoice).setRequired(true))
      .addUserOption(o => o.setName("member").setDescription("Member to remove").setRequired(true))),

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
    .addSubcommand((s) => s.setName("status").setDescription("Show automatic moderation status."))
    .addSubcommand((s) => s.setName("mention-enable").setDescription("Enable mention-spam protection."))
    .addSubcommand((s) => s.setName("mention-disable").setDescription("Disable mention-spam protection."))
    .addSubcommand((s) => s.setName("raid-enable").setDescription("Enable join-burst raid alerts."))
    .addSubcommand((s) => s.setName("raid-disable").setDescription("Disable join-burst raid alerts.")),

  new SlashCommandBuilder()
    .setName("badwords")
    .setDescription("Manage the multilingual profanity dictionary.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand(s => s.setName("list").setDescription("List built-in and custom blocked terms."))
    .addSubcommand(s => s.setName("add").setDescription("Add a server-specific blocked term.")
      .addStringOption(o => o.setName("word").setDescription("Word or phrase").setRequired(true).setMaxLength(80))
      .addStringOption(o => o.setName("language").setDescription("Language").addChoices(
        {name:"English",value:"english"},{name:"Malayalam",value:"malayalam"},{name:"Manglish",value:"manglish"},{name:"Hindi / Hinglish",value:"hindi"},{name:"Tamil",value:"tamil"},{name:"Telugu",value:"telugu"},{name:"Other",value:"custom"})))
    .addSubcommand(s => s.setName("remove").setDescription("Remove a custom blocked term.")
      .addStringOption(o => o.setName("word").setDescription("Exact custom word or phrase").setRequired(true).setMaxLength(80)))
    .addSubcommand(s => s.setName("search").setDescription("Check whether a term is blocked.")
      .addStringOption(o => o.setName("word").setDescription("Word or phrase").setRequired(true).setMaxLength(80))),
  new SlashCommandBuilder()
    .setName("welcome")
    .setDescription("Configure automatic welcome DMs with server rules.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((s) => s.setName("set-rules").setDescription("Enable welcome DMs and set the rules sent to new members.")
      .addStringOption((o) => o.setName("rules").setDescription("Rules message sent by DM to every new member").setRequired(true).setMaxLength(1800)))
    .addSubcommand((s) => s.setName("disable").setDescription("Stop sending welcome rule DMs."))
    .addSubcommand((s) => s.setName("status").setDescription("Show welcome DM configuration."))
    .addSubcommand((s) => s.setName("set-auto-role").setDescription("Automatically assign a role to new members.")
      .addRoleOption((o) => o.setName("role").setDescription("Role to assign on join").setRequired(true)))
    .addSubcommand((s) => s.setName("disable-auto-role").setDescription("Disable automatic join role assignment.")),
  new SlashCommandBuilder()
    .setName("announce")
    .setDescription("Send a message to a server channel.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addChannelOption((o) => o.setName("channel").setDescription("Destination text or announcement channel").addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement).setRequired(true))
    .addStringOption((o) => o.setName("message").setDescription("Announcement text").setRequired(true).setMaxLength(2000)),
  new SlashCommandBuilder()
    .setName("create-channel")
    .setDescription("Create a server channel.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
    .addStringOption((o) => o.setName("name").setDescription("Channel name").setRequired(true).setMaxLength(100))
    .addStringOption((o) => o.setName("type").setDescription("Channel type").setRequired(true).addChoices(
      { name: "Text", value: "text" }, { name: "Announcement", value: "announcement" },
      { name: "Voice", value: "voice" }, { name: "Category", value: "category" }
    )),
  new SlashCommandBuilder()
    .setName("create-role")
    .setDescription("Create a server role.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageRoles)
    .addStringOption((o) => o.setName("name").setDescription("Role name").setRequired(true).setMaxLength(100)),
  new SlashCommandBuilder()
    .setName("tempvoice")
    .setDescription("Configure temporary voice rooms.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
    .addSubcommand((s) => s.setName("configure").setDescription("Set the voice lobby that creates temporary rooms.")
      .addChannelOption((o) => o.setName("lobby").setDescription("Voice channel members join to create a room").addChannelTypes(ChannelType.GuildVoice).setRequired(true))
      .addChannelOption((o) => o.setName("category").setDescription("Category for created rooms").addChannelTypes(ChannelType.GuildCategory)))
    .addSubcommand((s) => s.setName("disable").setDescription("Disable temporary voice room creation."))
    .addSubcommand((s) => s.setName("status").setDescription("Show temporary voice configuration.")),
  new SlashCommandBuilder()
    .setName("role")
    .setDescription("Assign or remove an existing server role.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageRoles)
    .addSubcommand((s) => s.setName("add").setDescription("Assign a role to a member.")
      .addUserOption((o) => o.setName("member").setDescription("Member").setRequired(true))
      .addRoleOption((o) => o.setName("role").setDescription("Role to assign").setRequired(true)))
    .addSubcommand((s) => s.setName("remove").setDescription("Remove a role from a member.")
      .addUserOption((o) => o.setName("member").setDescription("Member").setRequired(true))
      .addRoleOption((o) => o.setName("role").setDescription("Role to remove").setRequired(true))),
  new SlashCommandBuilder()
    .setName("schedule-post")
    .setDescription("Schedule a message or announcement.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addChannelOption((o) => o.setName("channel").setDescription("Destination text or announcement channel").addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement).setRequired(true))
    .addStringOption((o) => o.setName("message").setDescription("Message content").setRequired(true).setMaxLength(2000))
    .addStringOption((o) => o.setName("send_at").setDescription("ISO date/time, for example 2027-01-01T12:00:00+05:30").setRequired(true).setMaxLength(40))
    .addStringOption((o) => o.setName("repeat").setDescription("Repeat schedule").addChoices(
      { name: "Never", value: "none" }, { name: "Hourly", value: "hourly" },
      { name: "Daily", value: "daily" }, { name: "Weekly", value: "weekly" }
    )),
  new SlashCommandBuilder()
    .setName("community")
    .setDescription("Manage friendly community messages.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((s) => s.setName("setup-daily").setDescription("Enable automatic good morning and evening posts.")
      .addChannelOption((o) => o.setName("channel").setDescription("Channel for daily greetings").addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement).setRequired(true))
      .addStringOption((o) => o.setName("morning").setDescription("Optional morning time (default 08:00 IST)").setRequired(false).setMaxLength(5))
      .addStringOption((o) => o.setName("evening").setDescription("Optional evening time (default 19:00 IST)").setRequired(false).setMaxLength(5)))
    .addSubcommand((s) => s.setName("disable-daily").setDescription("Disable automatic daily greetings."))
    .addSubcommand((s) => s.setName("appreciate").setDescription("Post a community appreciation message.")
      .addChannelOption((o) => o.setName("channel").setDescription("Destination channel (default: current channel)").addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement))
      .addStringOption((o) => o.setName("message").setDescription("Optional personal appreciation").setMaxLength(1500))),
  new SlashCommandBuilder()
    .setName("birthday")
    .setDescription("Manage member birthdays and birthday wishes.")
    .addSubcommand((s) => s.setName("set").setDescription("Save your birthday (month and day only).")
      .addIntegerOption((o) => o.setName("month").setDescription("Birth month (1-12)").setMinValue(1).setMaxValue(12).setRequired(true))
      .addIntegerOption((o) => o.setName("day").setDescription("Birth day").setMinValue(1).setMaxValue(31).setRequired(true)))
    .addSubcommand((s) => s.setName("remove").setDescription("Remove your saved birthday."))
    .addSubcommand((s) => s.setName("wish").setDescription("Post a birthday wish for a member.")
      .addUserOption((o) => o.setName("member").setDescription("Member to celebrate").setRequired(true))
      .addChannelOption((o) => o.setName("channel").setDescription("Destination channel (default: current channel)").addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement))),

  new SlashCommandBuilder()
    .setName("ticket")
    .setDescription("Open or close a private support ticket.")
    .addSubcommand(s => s.setName("open").setDescription("Create a private support ticket.")
      .addStringOption(o => o.setName("subject").setDescription("What do you need help with?").setRequired(true).setMaxLength(100))
      .addStringOption(o => o.setName("details").setDescription("Describe the issue").setRequired(true).setMaxLength(1500)))
    .addSubcommand(s => s.setName("close").setDescription("Close the ticket in this channel.")),
  new SlashCommandBuilder()
    .setName("suggest")
    .setDescription("Submit a suggestion for the community.")
    .addStringOption(o => o.setName("suggestion").setDescription("Your suggestion").setRequired(true).setMaxLength(1500)),
  new SlashCommandBuilder()
    .setName("report")
    .setDescription("Privately report a member or issue to moderators.")
    .addStringOption(o => o.setName("details").setDescription("Describe what happened").setRequired(true).setMaxLength(1500))
    .addUserOption(o => o.setName("member").setDescription("Member involved (optional)")),
  new SlashCommandBuilder()
    .setName("poll")
    .setDescription("Create a simple community poll.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
    .addStringOption(o => o.setName("question").setDescription("Poll question").setRequired(true).setMaxLength(200))
    .addStringOption(o => o.setName("option_a").setDescription("First option").setRequired(true).setMaxLength(80))
    .addStringOption(o => o.setName("option_b").setDescription("Second option").setRequired(true).setMaxLength(80))
    .addStringOption(o => o.setName("option_c").setDescription("Optional third option").setMaxLength(80)),
  new SlashCommandBuilder()
    .setName("appeal")
    .setDescription("Appeal a moderation case.")
    .addIntegerOption(o => o.setName("case_number").setDescription("Case number to appeal").setRequired(true).setMinValue(1))
    .addStringOption(o => o.setName("reason").setDescription("Explain why the case should be reviewed").setRequired(true).setMaxLength(1500)),
  new SlashCommandBuilder()
    .setName("giveaway")
    .setDescription("Create a community giveaway.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addStringOption(o => o.setName("prize").setDescription("Giveaway prize").setRequired(true).setMaxLength(150))
    .addIntegerOption(o => o.setName("duration").setDescription("Duration in minutes (5–10080)").setRequired(true).setMinValue(5).setMaxValue(10080)),
  new SlashCommandBuilder()
    .setName("leaderboard")
    .setDescription("Show the server XP leaderboard."),
  new SlashCommandBuilder()
    .setName("mod-note")
    .setDescription("Add a private moderator note to a member's staff record.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
    .addUserOption(o => o.setName("member").setDescription("Member the note is about").setRequired(true))
    .addStringOption(o => o.setName("note").setDescription("Staff-only note").setRequired(true).setMaxLength(1500)),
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
    .setName("tempban")
    .setDescription("Ban a member temporarily and automatically unban them.")
    .setDefaultMemberPermissions(PermissionFlagsBits.BanMembers)
    .addUserOption(o => o.setName("member").setDescription("Member to ban").setRequired(true))
    .addIntegerOption(o => o.setName("minutes").setDescription("Ban duration in minutes (1–40320)").setMinValue(1).setMaxValue(40320).setRequired(true))
    .addStringOption(o => o.setName("reason").setDescription("Reason for the temporary ban").setRequired(true).setMaxLength(500)),
  new SlashCommandBuilder()
    .setName("lockdown")
    .setDescription("Temporarily prevent @everyone from sending messages in text channels.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
    .addStringOption(o => o.setName("reason").setDescription("Reason for emergency lockdown").setMaxLength(500)),
  new SlashCommandBuilder()
    .setName("unlockdown")
    .setDescription("Restore the @everyone send-message permissions saved by the last lockdown.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels),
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

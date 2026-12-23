import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, ComponentType, PermissionFlagsBits,
  type ButtonInteraction, type Guild, type VoiceState
} from "discord.js";

export const VC_ACCESS_ROLE_ID = "1585235557393506354";
export const VC_ACCESS_PANEL_CHANNEL_ID = "1006555546981236796";
export const VC_ACCESS_ROLE_LIMIT = 3;
export const VC_ACCESS_BUTTON_ID = "vc-role-access:request";

let queue: Promise<unknown> = Promise.resolve();
async function withQueue<T>(task: () => Promise<T>): Promise<T> {
  const next = queue.then(task, task);
  queue = next.then(() => undefined, () => undefined);
  return next;
}

async function roleMemberCount(guild: Guild) {
  const members = await guild.members.fetch();
  return members.filter(member => member.roles.cache.has(VC_ACCESS_ROLE_ID)).size;
}

export async function ensureVcAccessPanel(guild: Guild) {
  console.log("Checking VC access panel destination", { guildId: guild.id, channelId: VC_ACCESS_PANEL_CHANNEL_ID });
  const channel = await guild.channels.fetch(VC_ACCESS_PANEL_CHANNEL_ID).catch(error => {
    console.error("VC access panel channel fetch failed", { guildId: guild.id, channelId: VC_ACCESS_PANEL_CHANNEL_ID, error });
    return null;
  });
  if (!channel) {
    console.error("VC access panel was not posted: configured channel was not found in this server", {
      guildId: guild.id, channelId: VC_ACCESS_PANEL_CHANNEL_ID
    });
    return false;
  }
  if (!channel.isTextBased() || !("send" in channel)) {
    console.error("VC access panel was not posted: configured destination is not a sendable text channel", {
      guildId: guild.id, channelId: channel.id, channelType: channel.type
    });
    return false;
  }

  const botMember = await guild.members.fetchMe();
  const permissions = channel.permissionsFor(botMember);
  const required = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages];
  if (!permissions?.has(required)) {
    console.error("VC access panel was not posted: bot is missing channel permissions", {
      guildId: guild.id, channelId: channel.id,
      canView: Boolean(permissions?.has(PermissionFlagsBits.ViewChannel)),
      canSend: Boolean(permissions?.has(PermissionFlagsBits.SendMessages))
    });
    return false;
  }

  const recent = await channel.messages.fetch({ limit: 50 }).catch(error => {
    console.warn("Could not inspect recent VC panel messages; will still attempt to post", {
      guildId: guild.id, channelId: channel.id, error
    });
    return null;
  });
  if (recent?.some(message => message.author.id === guild.client.user?.id &&
    message.components.some(row => row.type === ComponentType.ActionRow && row.components.some(component => component.type === ComponentType.Button && component.customId === VC_ACCESS_BUTTON_ID)))) {
    console.log("VC access panel already exists", { guildId: guild.id, channelId: channel.id });
    return true;
  }

  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(VC_ACCESS_BUTTON_ID).setLabel("Get VC Access").setStyle(ButtonStyle.Success)
  );
  const posted = await channel.send({
    content: [
      "**Temporary Voice Channel Access**",
      "Press the button below to request access to the private voice channel.",
      "• Maximum **3 members** can hold access at once.",
      "• Your access role is removed automatically when you disconnect from voice.",
      "• If all slots are occupied, try again when someone leaves."
    ].join("\n"),
    components: [row]
  });
  console.log("VC access panel posted successfully", { guildId: guild.id, channelId: channel.id, messageId: posted.id });
  return true;
}

export async function handleVcRoleButton(interaction: ButtonInteraction) {
  const guild = interaction.guild;
  if (!guild) return;
  await interaction.deferReply({ ephemeral: true });
  try {
    await withQueue(async () => {
      const member = await guild.members.fetch(interaction.user.id);
      const role = await guild.roles.fetch(VC_ACCESS_ROLE_ID);
      if (!role) {
        await interaction.editReply("The configured VC access role was not found. Please contact a moderator.");
        return;
      }
      if (member.roles.cache.has(role.id)) {
        await interaction.editReply("You already have VC access. Join the voice channel while your access is active.");
        return;
      }
      const botMember = await guild.members.fetchMe();
      if (!botMember.permissions.has(PermissionFlagsBits.ManageRoles) || role.position >= botMember.roles.highest.position) {
        await interaction.editReply("I cannot assign the VC role. An administrator must grant Manage Roles and move my bot role above the VC access role.");
        return;
      }
      if (await roleMemberCount(guild) >= VC_ACCESS_ROLE_LIMIT) {
        await interaction.editReply("All 3 VC access slots are occupied right now. Please try again after someone disconnects.");
        return;
      }
      await member.roles.add(role, "Temporary VC access requested from button panel");
      await interaction.editReply("VC access granted! Join the private voice channel now. Your role will be removed automatically when you disconnect.");
    });
  } catch (error) {
    console.error("VC access button failed", error);
    await interaction.editReply("I couldn't grant VC access. Please try again or contact a moderator.").catch(() => undefined);
  }
}

export async function handleVcRoleVoiceState(oldState: VoiceState, newState: VoiceState) {
  if (!oldState.channelId || newState.channelId || oldState.channelId === newState.channelId) return;
  const member = newState.member ?? oldState.member;
  if (!member || member.user.bot || !member.roles.cache.has(VC_ACCESS_ROLE_ID)) return;
  try {
    await member.roles.remove(VC_ACCESS_ROLE_ID, "Automatically released VC access after voice disconnect");
  } catch (error) {
    console.error("Automatic VC access role removal failed", { guildId: member.guild.id, memberId: member.id, error });
  }
}

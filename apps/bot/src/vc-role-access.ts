import { PermissionFlagsBits, type ChatInputCommandInteraction, type VoiceState } from "discord.js";
import type { GuildMember } from "discord.js";

export const VC_ACCESS_ROLE_ID = "1585235557393506354";
export const VC_ACCESS_ROLE_LIMIT = 3;

let queue = Promise.resolve();

async function withQueue<T>(task: () => Promise<T>): Promise<T> {
  const next = queue.then(task, task);
  queue = next.then(() => undefined, () => undefined);
  return next;
}

async function roleMemberCount(guild: GuildMember["guild"]) {
  const members = await guild.members.fetch();
  return members.filter(member => member.roles.cache.has(VC_ACCESS_ROLE_ID)).size;
}

export async function handleVcRoleJoin(interaction: ChatInputCommandInteraction) {
  const guild = interaction.guild;
  if (!guild) return;
  await interaction.deferReply({ ephemeral: true });
  try {
    await withQueue(async () => {
      const member = await guild.members.fetch(interaction.user.id);
      const role = await guild.roles.fetch(VC_ACCESS_ROLE_ID);
      if (!role) {
        await interaction.editReply("The configured VC access role was not found in this server.");
        return;
      }
      if (member.roles.cache.has(role.id)) {
        await interaction.editReply("You already have the VC access role. Join the voice channel whenever a slot is available.");
        return;
      }
      const botMember = await guild.members.fetchMe();
      if (!botMember.permissions.has(PermissionFlagsBits.ManageRoles) || role.position >= botMember.roles.highest.position) {
        await interaction.editReply("I cannot assign this role. Please ask an administrator to move my role above the VC access role and grant Manage Roles.");
        return;
      }
      const count = await roleMemberCount(guild);
      if (count >= VC_ACCESS_ROLE_LIMIT) {
        await interaction.editReply("All 3 VC access slots are currently occupied. Try again after someone disconnects.");
        return;
      }
      await member.roles.add(role, "Self-service temporary VC access (maximum 3 holders)");
      await interaction.editReply("VC access granted. You can now join the private voice channel. Your role will be removed automatically when you disconnect.");
    });
  } catch (error) {
    console.error("VC role join failed", error);
    if (interaction.replied || interaction.deferred) await interaction.editReply("I couldn't grant VC access. Please try again or contact a moderator.").catch(() => undefined);
  }
}

export async function handleVcRoleLeave(interaction: ChatInputCommandInteraction) {
  const guild = interaction.guild;
  if (!guild) return;
  await interaction.deferReply({ ephemeral: true });
  try {
    const member = await guild.members.fetch(interaction.user.id);
    if (!member.roles.cache.has(VC_ACCESS_ROLE_ID)) {
      await interaction.editReply("You don't currently have the VC access role.");
      return;
    }
    await member.roles.remove(VC_ACCESS_ROLE_ID, "Member voluntarily released VC access");
    await interaction.editReply("VC access role removed. The slot is now available to another member.");
  } catch (error) {
    console.error("VC role leave failed", error);
    await interaction.editReply("I couldn't remove your VC access role. Please contact a moderator.").catch(() => undefined);
  }
}

export async function handleVcRoleVoiceState(oldState: VoiceState, newState: VoiceState) {
  if (!oldState.channelId || newState.channelId || oldState.channelId === newState.channelId) return;
  const member = newState.member ?? oldState.member;
  if (!member || member.user.bot || !member.roles.cache.has(VC_ACCESS_ROLE_ID)) return;
  try {
    await member.roles.remove(VC_ACCESS_ROLE_ID, "Automatically released VC access after disconnecting");
  } catch (error) {
    console.error("Automatic VC access role removal failed", { guildId: member.guild.id, memberId: member.id, error });
  }
}

import { ChannelType, PermissionFlagsBits, type ChatInputCommandInteraction, type Client, type VoiceChannel, type Guild } from "discord.js";
import { PrismaClient, Prisma } from "@prisma/client";

const db = new PrismaClient();
const ACTIVE = "VC_ACCESS_ACTIVE";
const DONE = "VC_ACCESS_ENDED";
const CONNECT = PermissionFlagsBits.Connect;
async function sendVoiceLog(guild: Guild, action: string, actorId: string, memberId: string, channelId: string) {
  const channels = await guild.channels.fetch().catch(() => null);
  const destination = channels ? [...channels.values()].find(channel => channel && channel.name === "server-logs" && channel.isTextBased() && "send" in channel) : null;
  if (destination && destination.isTextBased() && "send" in destination) {
    await destination.send({ content: "**Noise Bot · " + action.replaceAll("_", " ") + "**\nActor: <@" + actorId + ">\nMember: <@" + memberId + ">\nVoice channel: <#" + channelId + ">", allowedMentions: { parse: [] } }).catch(error => console.error("Voice action log failed", error));
  }
}
let busy = false;

async function finish(guild: Guild, id: string, channelId: string, memberId: string, actorId: string) {
  const channel = await guild.channels.fetch(channelId).catch(() => null);
  if (channel && channel.type === ChannelType.GuildVoice) {
    const overwrite = channel.permissionOverwrites.cache.get(memberId);
    if (overwrite) {
      // Clear only the allow bits this temporary grant created; preserve explicit staff denies and unrelated permissions.
      const changes: { Connect?: null; ViewChannel?: null } = {};
      if (overwrite.allow.has(PermissionFlagsBits.Connect)) changes.Connect = null;
      if (overwrite.allow.has(PermissionFlagsBits.ViewChannel)) changes.ViewChannel = null;
      if (Object.keys(changes).length) await channel.permissionOverwrites.edit(memberId, changes, { reason: "Temporary VC access ended" });
      const updated = channel.permissionOverwrites.cache.get(memberId);
      if (updated && updated.allow.bitfield === 0n && updated.deny.bitfield === 0n) await updated.delete("Temporary VC access ended");
    }
    const member = await guild.members.fetch(memberId).catch(() => null);
    if (member?.voice.channelId === channelId) await member.voice.disconnect("Temporary VC access ended");
  }
  await db.auditEvent.update({ where: { id }, data: { action: DONE } });
  await sendVoiceLog(guild, "VC_ACCESS_ENDED", actorId, memberId, channelId);
}

export async function expireVcAccess(client: Client) {
  if (busy) return;
  busy = true;
  try {
    const rows = await db.auditEvent.findMany({ where: { action: ACTIVE }, take: 1000 });
    for (const row of rows) {
      const meta = row.metadata as { channelId?: string; expiresAt?: number } | null;
      if (!meta?.channelId || !row.targetId || !meta.expiresAt || meta.expiresAt > Date.now()) continue;
      const guild = client.guilds.cache.get(row.guildId);
      if (!guild) continue;
      try { await finish(guild, row.id, meta.channelId, row.targetId, client.user!.id); }
      catch (e) { console.error("VC access expiry failed", e); }
    }
  } finally { busy = false; }
}

export async function handleVcAccess(i: ChatInputCommandInteraction, client: Client) {
  if (!i.guild) return;
  if (!i.memberPermissions?.has(PermissionFlagsBits.ManageChannels)) {
    await i.reply({ content: "Manage Channels permission is required.", ephemeral: true }); return;
  }
  await i.deferReply({ ephemeral: true });
  const guild = i.guild;
  const sub = i.options.getSubcommand();
  const channel = i.options.getChannel("channel", true);
  const member = i.options.getUser("member", true);
  if (channel.type !== ChannelType.GuildVoice || member.bot) {
    await i.editReply("Select a voice channel and a human member."); return;
  }
  const vc = await guild.channels.fetch(channel.id) as VoiceChannel | null;
  if (!vc) { await i.editReply("Voice channel not found."); return; }
  const me = await guild.members.fetchMe();
  if (!vc.permissionsFor(me)?.has(PermissionFlagsBits.ManageRoles) || !vc.permissionsFor(me)?.has(PermissionFlagsBits.MoveMembers)) {
    await i.editReply("I need Manage Roles and Move Members in this voice channel."); return;
  }
  const rows = await db.auditEvent.findMany({ where: { guildId: guild.id, targetId: member.id, action: ACTIVE } });
  const row = rows.find(r => (r.metadata as {channelId?: string} | null)?.channelId === vc.id);
  if (sub === "remove") {
    if (!row) { await i.editReply("No active temporary access for this member."); return; }
    await finish(guild, row.id, vc.id, member.id, i.user.id);
    await i.editReply("Temporary access removed."); return;
  }
  if (row) { await i.editReply("This member already has a temporary grant. Remove it first."); return; }
  if (vc.permissionOverwrites.cache.has(member.id)) {
    await i.editReply("This member already has a channel-specific permission override. Remove or adjust it manually first; I won't overwrite it."); return;
  }
  const minutes = i.options.getInteger("minutes") ?? 15;
  const expiresAt = Date.now() + minutes * 60000;
  // Persist first so a restart can still clean up the grant.
  const lease = await db.auditEvent.create({ data: { guildId: guild.id, actorId: i.user.id, targetId: member.id, action: ACTIVE, metadata: { channelId: vc.id, expiresAt } as Prisma.InputJsonObject } });
  try { await vc.permissionOverwrites.edit(member.id, { Connect: true, ViewChannel: true }, { reason: "Temporary VC access" }); }
  catch (e) { await db.auditEvent.update({ where: { id: lease.id }, data: { action: DONE } }); throw e; }
  await sendVoiceLog(guild, "VC_ACCESS_GRANTED", i.user.id, member.id, vc.id);
  await i.editReply({ content: `Granted <@${member.id}> access to <#${vc.id}> until <t:${Math.floor(expiresAt / 1000)}:R>.`, allowedMentions: { parse: [] } });
}

import { ChannelType, EmbedBuilder, PermissionFlagsBits, type ChatInputCommandInteraction, type Client, type VoiceChannel, type Guild } from "discord.js";
import { PrismaClient, Prisma } from "@prisma/client";

const db = new PrismaClient();
const ACTIVE = "VC_ACCESS_ACTIVE";
const DONE = "VC_ACCESS_ENDED";
const CONNECT = PermissionFlagsBits.Connect;
let busy = false;

async function logVcAction(guild: Guild, actorId: string, action: string, details: string, targetId?: string) {
  const normalize = (value: string) => value.normalize("NFKC").toLowerCase().replace(/[\\uFE0E\\uFE0F]/g, "").replace(/[^a-z0-9]+/g, "");
  const expected = normalize("🛠〢ᴍᴏᴅꜱ-logs");
  const channels = await guild.channels.fetch().catch(() => null);
  const candidates = channels ? [...channels.values()] : [...guild.channels.cache.values()];
  const channel = candidates.find((item) => item && item.isTextBased() && "send" in item && (
    normalize(item.name) === expected ||
    (normalize(item.name).includes("mods") && normalize(item.name).includes("logs")) ||
    (normalize(item.name).includes("mod") && normalize(item.name).includes("logs"))
  ));
  if (!channel || !channel.isTextBased() || !("send" in channel)) {
    console.error("VC action log channel not found in guild", guild.id);
    return;
  }
  const embed = new EmbedBuilder().setColor(0x5865F2).setTitle("Noise Bot · " + action.replaceAll("_", " "))
    .setDescription(details.slice(0, 4000))
    .addFields(
      { name: "Performed by", value: actorId === guild.client.user?.id ? "Noise Bot (automatic)" : "<@!" + actorId + ">", inline: true },
      ...(targetId ? [{ name: "Target", value: "<@!" + targetId + ">", inline: true }] : [])
    ).setTimestamp();
  await channel.send({ embeds: [embed], allowedMentions: { parse: [] } });
}

async function finish(guild: Guild, id: string, channelId: string, memberId: string, actorId: string) {
  const channel = await guild.channels.fetch(channelId).catch(() => null);
  if (channel && channel.type === ChannelType.GuildVoice) {
    const overwrite = channel.permissionOverwrites.cache.get(memberId);
    if (overwrite) {
      // Remove only our temporary Connect grant; preserve any other permissions.
      await channel.permissionOverwrites.edit(memberId, { Connect: null, ViewChannel: null }, { reason: "Temporary VC access ended" });
      const updated = channel.permissionOverwrites.cache.get(memberId);
      if (updated && updated.allow.bitfield === 0n && updated.deny.bitfield === 0n) await updated.delete("Temporary VC access ended");
    }
    const member = await guild.members.fetch(memberId).catch(() => null);
    if (member?.voice.channelId === channelId) await member.voice.disconnect("Temporary VC access ended");
  }
  await db.auditEvent.update({ where: { id }, data: { action: DONE } });
  await logVcAction(guild, actorId, "VC_ACCESS_ENDED", "Temporary access to <#" + channelId + "> was removed or expired.", memberId)
    .catch((error) => console.error("VC access end log failed", error));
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
  await logVcAction(guild, i.user.id, "VC_ACCESS_GRANTED", "Granted temporary access to <#" + vc.id + "> for " + minutes + " minutes; expires <t:" + Math.floor(expiresAt / 1000) + ":F>.", member.id)
    .catch((error) => console.error("VC access grant log failed", error));
  await i.editReply({ content: `Granted <@${member.id}> access to <#${vc.id}> until <t:${Math.floor(expiresAt / 1000)}:R>.`, allowedMentions: { parse: [] } });
}

import { Client, ChannelType, PermissionFlagsBits, Events } from "discord.js";
import { PrismaClient, Prisma } from "@prisma/client";

type Config = { kind: string; channelId: string; memberId: string; roleId: string; minutes: number; message: string; enabled: boolean; time: string; status?: string; until?: number };
export function startDashboardControls(client: Client, db: PrismaClient) {
  const running = new Set<string>();
  const sent = new Map<string, string>();
  let busy = false;
  const json = (value: unknown) => value as Prisma.InputJsonValue;
  async function log(guildId: string, actorId: string, action: string, metadata: unknown) {
    await db.auditEvent.create({ data: { guildId, actorId, action, metadata: json(metadata) } });
    try {
      const guild = await client.guilds.fetch(guildId);
      const channels = await guild.channels.fetch();
      const destination = channels.find(channel => channel?.name === "server-logs" && channel.isTextBased() && "send" in channel);
      if (destination && destination.isTextBased() && "send" in destination) {
        await destination.send({ content: "**Noise Bot · " + action.replaceAll("_", " ") + "**\nActor: <@" + actorId + ">\n" + JSON.stringify(metadata).slice(0, 1200), allowedMentions: { parse: [] } });
      }
    } catch (error) { console.error("Dashboard action Discord log failed", action, error); }
  }
  async function tick() {
    if (busy || !client.isReady()) return;
    busy = true;
    try {
      const jobs = await db.auditEvent.findMany({ where: { action: "DASH_CONTROL" }, orderBy: { createdAt: "asc" }, take: 50 });
      for (const job of jobs) {
        const config = job.metadata as unknown as Config;
        const staleProcessing = config.status === "processing" && job.createdAt.getTime() < Date.now() - 120_000;
        if ((config.status && !staleProcessing) || running.has(job.id)) continue;
        running.add(job.id);
        await db.auditEvent.update({ where: { id: job.id }, data: { metadata: json({ ...config, status: "processing", startedAt: Date.now() }) } });
        let result = "";
        let failed = false;
        try {
          const guild = await client.guilds.fetch(job.guildId);
          const actor = await guild.members.fetch(job.actorId);
          const botMember = await guild.members.fetchMe();
          if (!actor.permissions.has(PermissionFlagsBits.ManageGuild) && !actor.permissions.has(PermissionFlagsBits.Administrator)) throw new Error("Actor no longer has Manage Server permission.");
          const channel = await guild.channels.fetch(config.channelId);
          if (!channel || channel.type !== ChannelType.GuildVoice) throw new Error("Select a valid voice channel in this server.");
          if (config.kind === "voice_disconnect") {
            if (!actor.permissions.has(PermissionFlagsBits.MoveMembers)) throw new Error("Move Members permission required.");
            if (!botMember.permissionsIn(channel).has(PermissionFlagsBits.MoveMembers)) throw new Error("Bot needs Move Members permission in the selected channel.");
            const candidates = config.memberId ? [await guild.members.fetch(config.memberId)] : [...channel.members.values()];
            let disconnected = 0;
            let skipped = 0;
            for (const member of candidates) {
              if (member.voice.channelId !== channel.id || member.user.bot || member.id === guild.ownerId || member.id === actor.id ||
                  member.roles.highest.comparePositionTo(actor.roles.highest) >= 0 || member.roles.highest.comparePositionTo(botMember.roles.highest) >= 0) { skipped++; continue; }
              try { await member.voice.disconnect("Dashboard voice disconnect"); disconnected++; }
              catch (error) { skipped++; console.error("Dashboard voice disconnect failed for " + member.id, error); }
            }
            result = "Disconnected " + disconnected + " member(s); skipped " + skipped + ".";
          } else if (config.kind === "voice_grant") {
            if (!actor.permissions.has(PermissionFlagsBits.ManageChannels)) throw new Error("Manage Channels permission required.");
            if (!botMember.permissionsIn(channel).has(PermissionFlagsBits.ManageChannels)) throw new Error("Bot needs Manage Channels permission in the selected channel.");
            const member = await guild.members.fetch(config.memberId);
            if (member.user.bot || member.id === guild.ownerId) throw new Error("Select a regular server member.");
            if (channel.permissionOverwrites.cache.has(member.id)) throw new Error("Member already has a channel override; it will not be overwritten.");
            const minutes = Math.min(1440, Math.max(1, Math.floor(config.minutes || 30)));
            await channel.permissionOverwrites.create(member, { Connect: true, ViewChannel: true }, { reason: "Temporary dashboard voice access" });
            const until = Date.now() + minutes * 60_000;
            await log(guild.id, job.actorId, "DASH_GRANT", { kind: config.kind, channelId: channel.id, memberId: member.id, minutes, until, status: "active", jobId: job.id });
            result = "Temporary access granted for " + minutes + " minute(s).";
          } else { throw new Error("Unsupported dashboard control."); }
        } catch (error) { failed = true; result = error instanceof Error ? error.message : "Control failed."; }
        await db.auditEvent.update({ where: { id: job.id }, data: { metadata: json({ ...config, status: failed ? "failed" : "finished", result, finishedAt: Date.now() }) } });
        await log(job.guildId, job.actorId, "DASH_RESULT", { kind: config.kind, result, status: failed ? "failed" : "success", jobId: job.id });
        running.delete(job.id);
      }
      const grants = await db.auditEvent.findMany({ where: { action: "DASH_GRANT" }, orderBy: { createdAt: "asc" }, take: 1000 });
      for (const grant of grants) {
        const config = grant.metadata as unknown as Config;
        if (config.status !== "active" || !config.until || config.until > Date.now()) continue;
        try {
          const guild = await client.guilds.fetch(grant.guildId);
          const channel = await guild.channels.fetch(config.channelId);
          if (channel?.type === ChannelType.GuildVoice) {
            const overwrite = channel.permissionOverwrites.cache.get(config.memberId);
            if (overwrite) {
              const changes: { Connect?: null; ViewChannel?: null } = {};
              if (overwrite.allow.has(PermissionFlagsBits.Connect)) changes.Connect = null;
              if (overwrite.allow.has(PermissionFlagsBits.ViewChannel)) changes.ViewChannel = null;
              if (Object.keys(changes).length) await channel.permissionOverwrites.edit(config.memberId, changes, { reason: "Temporary dashboard voice access expired" });
              const updated = channel.permissionOverwrites.cache.get(config.memberId);
              if (updated && updated.allow.bitfield === 0n && updated.deny.bitfield === 0n) await updated.delete("Temporary dashboard voice access expired");
            }
            const member = await guild.members.fetch(config.memberId).catch(() => null);
            if (member?.voice.channelId === channel.id) await member.voice.disconnect("Temporary dashboard voice access expired");
          }
          await db.auditEvent.update({ where: { id: grant.id }, data: { metadata: json({ ...config, status: "expired", expiredAt: Date.now() }) } });
          await log(grant.guildId, grant.actorId, "DASH_RESULT", { kind: "voice_expired", memberId: config.memberId, channelId: config.channelId });
        } catch (error) { console.error("Temporary dashboard access expiry failed", grant.id, error); }
      }
      const configs = await db.auditEvent.findMany({ where: { action: "DASH_CONFIG" }, orderBy: { createdAt: "desc" }, take: 100 });
      const seen = new Set<string>();
      for (const row of configs) {
        const config = row.metadata as unknown as Config;
        const key = row.guildId + ":" + config.kind;
        if (seen.has(key)) continue;
        seen.add(key);
        if (!config.enabled || config.kind !== "greetings" || !config.channelId || !/^([01]\d|2[0-3]):[0-5]\d$/.test(config.time || "")) continue;
        const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date());
        const part = (name: string) => parts.find(item => item.type === name)?.value ?? "";
        const date = part("year") + "-" + part("month") + "-" + part("day");
        const clock = part("hour") + ":" + part("minute");
        if (clock < config.time || sent.get(key) === date) continue;
        const marker = key + ":" + date;
        const previous = await db.auditEvent.findFirst({ where: { guildId: row.guildId, action: "DASH_SENT", metadata: { path: ["marker"], equals: marker } } });
        if (previous) continue;
        const guild = await client.guilds.fetch(row.guildId);
        const channel = await guild.channels.fetch(config.channelId);
        if (channel?.type !== ChannelType.GuildText) continue;
        await channel.send({ content: config.message || "Good morning, everyone!", allowedMentions: { parse: [] } });
        sent.set(key, date);
        await log(row.guildId, row.actorId, "DASH_SENT", { marker, channelId: config.channelId });
      }
    } catch (error) { console.error("Dashboard control worker", error); }
    finally { busy = false; }
  }
  client.on(Events.GuildMemberAdd, async member => {
    try {
      const row = await db.auditEvent.findFirst({ where: { guildId: member.guild.id, action: "DASH_CONFIG", metadata: { path: ["kind"], equals: "welcome" } }, orderBy: { createdAt: "desc" } });
      const config = row?.metadata as unknown as Config | undefined;
      if (!config?.enabled || !config.channelId) return;
      const channel = await member.guild.channels.fetch(config.channelId);
      if (channel?.type === ChannelType.GuildText) {
        await channel.send({ content: (config.message || "Welcome to the server, {user}!").replaceAll("{user}", "<@" + member.id + ">"), allowedMentions: { users: [member.id] } });
        await log(member.guild.id, client.user!.id, "WELCOME_SENT", { memberId: member.id, channelId: channel.id });
      }
    } catch (error) { console.error("Dashboard welcome message failed", error); }
  });
  const timer = setInterval(() => void tick(), 10_000);
  timer.unref();
}
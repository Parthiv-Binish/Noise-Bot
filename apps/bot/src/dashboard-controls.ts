import { Client, ChannelType, PermissionFlagsBits, Events, TextChannel, VoiceChannel, OverwriteType } from "discord.js";
import { PrismaClient, Prisma } from "@prisma/client";

type Config = { kind: string; channelId: string; memberId: string; roleId: string; minutes: number; message: string; enabled: boolean; time: string; status?: string };
export function startDashboardControls(client: Client, db: PrismaClient) {
  const running = new Set<string>();
  const sent = new Map<string,string>();
  let busy = false;
  const json = (v: unknown) => v as Prisma.InputJsonValue;
  async function log(guildId: string, actorId: string, action: string, metadata: unknown) {
    await db.auditEvent.create({data:{guildId,actorId,action,metadata:json(metadata)}});
  }
  async function tick() {
    if (busy || !client.isReady()) return;
    busy = true;
    try {
      const jobs = await db.auditEvent.findMany({where:{action:"DASH_CONTROL"},orderBy:{createdAt:"asc"},take:100});
      for (const job of jobs) {
        const c = job.metadata as unknown as Config;
        if (c.status || running.has(job.id)) continue;
        running.add(job.id);
        await db.auditEvent.update({where:{id:job.id},data:{metadata:json({...c,status:"processing"})}});
        let result = "";
        try {
          const guild = await client.guilds.fetch(job.guildId);
          const actor = await guild.members.fetch(job.actorId);
          if (!actor.permissions.has(PermissionFlagsBits.ManageGuild)) throw new Error("Actor no longer has Manage Server permission.");
          const channel = await guild.channels.fetch(c.channelId);
          if (!channel || channel.type !== ChannelType.GuildVoice) throw new Error("Select a voice channel.");
          if (c.kind === "voice_disconnect") {
            if (!actor.permissions.has(PermissionFlagsBits.MoveMembers)) throw new Error("Move Members permission required.");
            const members = [...channel.members.values()].filter(m => !c.memberId || m.id === c.memberId);
            let count = 0;
            for (const m of members) {
              if (m.id === guild.ownerId || m.id === actor.id || (!actor.permissions.has(PermissionFlagsBits.Administrator) && m.roles.highest.comparePositionTo(actor.roles.highest) >= 0)) continue;
              await m.voice.disconnect("Dashboard voice disconnect"); count++;
            }
            result = "Disconnected " + count + " member(s).";
          } else if (c.kind === "voice_grant") {
            if (!actor.permissions.has(PermissionFlagsBits.ManageChannels)) throw new Error("Manage Channels permission required.");
            const member = await guild.members.fetch(c.memberId);
            const old = channel.permissionOverwrites.cache.get(member.id);
            if (old) throw new Error("Member already has a channel override; not replacing it.");
            await channel.permissionOverwrites.create(member, {Connect:true}, {reason:"Temporary dashboard access"});
            const until = Date.now() + c.minutes * 60000;
            await log(guild.id, job.actorId, "DASH_GRANT", {...c,until,status:"active"});
            result = "Temporary access granted.";
          }
        } catch (e) { result = e instanceof Error ? e.message : "Control failed."; }
        await db.auditEvent.update({where:{id:job.id},data:{metadata:json({...c,status:"finished",result})}});
        await log(job.guildId,job.actorId,"DASH_RESULT",{kind:c.kind,result,jobId:job.id});
        running.delete(job.id);
      }
      const grants = await db.auditEvent.findMany({where:{action:"DASH_GRANT"}});
      for (const grant of grants) {
        const c = grant.metadata as unknown as Config & {until:number;status:string};
        if (c.status !== "active" || c.until > Date.now()) continue;
        try {
          const guild = await client.guilds.fetch(grant.guildId);
          const channel = await guild.channels.fetch(c.channelId);
          if (channel?.type === ChannelType.GuildVoice) {
            await channel.permissionOverwrites.delete(c.memberId, "Temporary access expired");
            const member = await guild.members.fetch(c.memberId).catch(() => null);
            if (member?.voice.channelId === channel.id) await member.voice.disconnect("Temporary access expired");
          }
          await db.auditEvent.update({where:{id:grant.id},data:{metadata:json({...c,status:"expired"})}});
          await log(grant.guildId,grant.actorId,"DASH_RESULT",{kind:"voice_expired",memberId:c.memberId});
        } catch (e) { console.error("Temporary access expiry failed",e); }
      }
      const configs = await db.auditEvent.findMany({where:{action:"DASH_CONFIG"},orderBy:{createdAt:"desc"}});
      const seen = new Set<string>();
      for (const row of configs) {
        const c = row.metadata as unknown as Config;
        const key = row.guildId + ":" + c.kind;
        if (seen.has(key)) continue;
        seen.add(key);
        if (!c.enabled || c.kind !== "greetings") continue;
        const now = new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Kolkata",hour:"2-digit",minute:"2-digit",hourCycle:"h23",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
        const [date, time] = now.split(", ");
        if (time !== c.time || sent.get(key) === date) continue;
        const marker = key + ":" + date;
        const previous = await db.auditEvent.findFirst({where:{guildId:row.guildId,action:"DASH_SENT",metadata:{path:["marker"],equals:marker}}});
        if (previous) continue;
        const guild = await client.guilds.fetch(row.guildId);
        const channel = await guild.channels.fetch(c.channelId);
        if (channel?.type !== ChannelType.GuildText) continue;
        await channel.send({content:c.message || "Good morning, everyone!",allowedMentions:{parse:[]}});
        sent.set(key,date);
        await log(row.guildId,row.actorId,"DASH_SENT",{marker});
      }
    } catch (e) { console.error("Dashboard control worker",e); }
    finally { busy = false; }
  }
  client.on(Events.GuildMemberAdd, async member => {
    try {
      const row = await db.auditEvent.findFirst({where:{guildId:member.guild.id,action:"DASH_CONFIG",metadata:{path:["kind"],equals:"welcome"}},orderBy:{createdAt:"desc"}});
      const c = row?.metadata as unknown as Config | undefined;
      if (!c?.enabled) return;
      const channel = await member.guild.channels.fetch(c.channelId);
      if (channel?.type === ChannelType.GuildText) {
        await channel.send({content:(c.message || "Welcome to the server, {user}!").replaceAll("{user}",`<@${member.id}>`),allowedMentions:{users:[member.id]}});
        await log(member.guild.id,client.user!.id,"WELCOME_SENT",{memberId:member.id});
      }
    } catch(e) { console.error("Welcome message failed",e); }
  });
  const timer = setInterval(() => void tick(), 10000);
  timer.unref();
}

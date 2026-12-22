import "dotenv/config";
import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, Client, Events, GatewayIntentBits,
  Message, PermissionFlagsBits, TextChannel
} from "discord.js";
import { PrismaClient } from "@prisma/client";
const prisma = new PrismaClient();

const token=process.env.DISCORD_TOKEN;
if(!token) throw new Error("DISCORD_TOKEN is required");
const client=new Client({intents:[GatewayIntentBits.Guilds,GatewayIntentBits.GuildMembers,GatewayIntentBits.GuildMessages,GatewayIntentBits.MessageContent]});
const DAY_14=14*24*60*60*1000;

async function saveCase(guildId:string,targetId:string,moderatorId:string,type:string,reason:string,metadata?:Record<string,unknown>){
  return prisma.moderationCase.create({data:{guildId,targetId,moderatorId,type,reason,metadata}});
}
function hasPermission(i:any,p:bigint){return Boolean(i.memberPermissions?.has(p));}

client.once(Events.ClientReady,c=>console.log(`Noise Bot online as ${c.user.tag}`));
client.on(Events.InteractionCreate,async i=>{
  if(!i.isChatInputCommand()||!i.inGuild()||!i.guild)return;
  const guild=i.guild,actor=i.user.id;
  try{
    if(i.commandName==="ping"){await i.reply({content:`Pong · ${client.ws.ping}ms`,ephemeral:true});return;}
    if(i.commandName==="warn"||i.commandName==="warnings"){
      if(!hasPermission(i,PermissionFlagsBits.ModerateMembers)){await i.reply({content:"You need Moderate Members permission.",ephemeral:true});return;}
      const target=i.options.getUser("member",true);
      if(i.commandName==="warnings"){
        const cases=await prisma.moderationCase.findMany({where:{guildId:guild.id,targetId:target.id,type:"WARN"},orderBy:{createdAt:"desc"},take:10});
        const rows=cases.map(c=>`• #${c.caseNumber} · <t:${Math.floor(c.createdAt.getTime()/1000)}:R> · ${c.reason}`);
        await i.reply({content:rows.length?`Recent warnings for <@${target.id}>:\n${rows.join("\n")}`:"No warnings found.",ephemeral:true});return;
      }
      if(target.bot||target.id===actor){await i.reply({content:"You cannot warn yourself or a bot.",ephemeral:true});return;}
      const reason=i.options.getString("reason",true);
      const c=await saveCase(guild.id,target.id,actor,"WARN",reason);
      await i.reply({content:`Warning recorded for <@${target.id}> · Case #${c.caseNumber}`,ephemeral:true});return;
    }
    if(["timeout","kick","ban"].includes(i.commandName)){
      const required=i.commandName==="timeout"?PermissionFlagsBits.ModerateMembers:i.commandName==="kick"?PermissionFlagsBits.KickMembers:PermissionFlagsBits.BanMembers;
      if(!hasPermission(i,required)){await i.reply({content:"You do not have the required moderation permission.",ephemeral:true});return;}
      const target=i.options.getUser("member",true),reason=i.options.getString("reason",true);
      const member=await guild.members.fetch(target.id);
      if(member.id===actor||member.user.bot){await i.reply({content:"This target cannot be moderated with this command.",ephemeral:true});return;}
      if(i.commandName==="timeout"){
        if(!member.moderatable){await i.reply({content:"I cannot timeout this member. Check role hierarchy and bot permissions.",ephemeral:true});return;}
        const mins=i.options.getInteger("minutes",true);await member.timeout(mins*60_000,reason);
      }else if(i.commandName==="kick"){
        if(!member.kickable){await i.reply({content:"I cannot kick this member. Check role hierarchy and bot permissions.",ephemeral:true});return;}
        await member.kick(reason);
      }else{
        if(!member.bannable){await i.reply({content:"I cannot ban this member. Check role hierarchy and bot permissions.",ephemeral:true});return;}
        await member.ban({reason});
      }
      const c=await saveCase(guild.id,target.id,actor,i.commandName.toUpperCase(),reason);
      await i.reply({content:`${i.commandName.toUpperCase()} completed for <@${target.id}> · Case #${c.caseNumber}`,ephemeral:true});return;
    }
    if(i.commandName==="purge-user"){
      if(!hasPermission(i,PermissionFlagsBits.ManageMessages)){await i.reply({content:"You need Manage Messages permission.",ephemeral:true});return;}
      const channel=i.channel;
      if(!channel?.isTextBased()||!("messages" in channel)){await i.reply({content:"Use this command in a server text channel.",ephemeral:true});return;}
      const ch=channel as TextChannel,botMember=await guild.members.fetchMe(),perms=ch.permissionsFor(botMember);
      if(!perms?.has([PermissionFlagsBits.ViewChannel,PermissionFlagsBits.ReadMessageHistory,PermissionFlagsBits.ManageMessages])){await i.reply({content:"I need View Channel, Read Message History and Manage Messages here.",ephemeral:true});return;}
      const target=i.options.getUser("member",true);
      if(target.bot){await i.reply({content:"Bot messages are excluded.",ephemeral:true});return;}
      const limit=i.options.getInteger("scan_limit")??500;
      await i.deferReply({ephemeral:true});
      const matches:Message[]=[];let scanned=0,before:string|undefined;
      while(scanned<limit){
        const take=Math.min(100,limit-scanned);
        const page=await ch.messages.fetch({limit:take,...(before?{before}:{})});
        if(!page.size)break;
        scanned+=page.size;
        for(const m of page.values())if(m.author.id===target.id)matches.push(m);
        before=page.last()?.id;
        if(!before||page.size<take)break;
      }
      if(!matches.length){await i.editReply(`No messages by <@${target.id}> found in ${scanned} scanned messages.`);return;}
      const recent=matches.filter(m=>Date.now()-m.createdTimestamp<DAY_14),old=matches.filter(m=>Date.now()-m.createdTimestamp>=DAY_14);
      const buttons=new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder().setCustomId("purge-confirm").setLabel("Confirm deletion").setStyle(ButtonStyle.Danger),
        new ButtonBuilder().setCustomId("purge-cancel").setLabel("Cancel").setStyle(ButtonStyle.Secondary)
      );
      await i.editReply({content:`**Cleanup preview**\nTarget: <@${target.id}> · Channel: <#${ch.id}>\nScanned: ${scanned} · Matched: ${matches.length}\nRecent: ${recent.length} · Older than 14 days: ${old.length}\n\nThis cannot be undone. Confirm within 30 seconds.`,components:[buttons]});
      const reply=await i.fetchReply(),collector=reply.createMessageComponentCollector({time:30_000,max:1});
      collector.on("collect",async b=>{
        if(b.user.id!==actor){await b.reply({content:"Only the moderator who started this cleanup can confirm.",ephemeral:true});return;}
        if(b.customId==="purge-cancel"){await b.update({content:"Cleanup cancelled. No messages deleted.",components:[]});return;}
        await b.update({content:"Cleanup running…",components:[]});
        let deleted=0,failed=0;
        for(let n=0;n<recent.length;n+=100){
          const group=recent.slice(n,n+100);
          try{if(group.length===1){await group[0]!.delete();deleted++;}else{const result=await ch.bulkDelete(group,true);deleted+=result.size;failed+=group.length-result.size;}}
          catch{failed+=group.length;}
        }
        for(const m of old){try{await m.delete();deleted++;}catch{failed++;}}
        await saveCase(guild.id,target.id,actor,"PURGE_USER","Confirmed user-message cleanup",{channelId:ch.id,scanned,matched:matches.length,deleted,failed});
        await b.editReply({content:`Cleanup finished · Deleted: **${deleted}** · Failed/skipped: **${failed}** · Scanned: **${scanned}**`});
      });
      collector.on("end",async collected=>{if(!collected.size)await i.editReply({content:"Confirmation expired. No messages were deleted.",components:[]}).catch(()=>{});});
    }
  }catch(e){console.error("Command failed",e);const msg="Command failed. Check permissions, role hierarchy and bot logs.";if(i.deferred||i.replied)await i.followUp({content:msg,ephemeral:true}).catch(()=>{});else await i.reply({content:msg,ephemeral:true}).catch(()=>{});}
});
async function shutdown(){await prisma.$disconnect();client.destroy();process.exit(0);}
process.on("SIGINT",shutdown);process.on("SIGTERM",shutdown);
client.login(token);

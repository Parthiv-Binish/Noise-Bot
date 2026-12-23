import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelType, EmbedBuilder, ModalBuilder, PermissionFlagsBits, StringSelectMenuBuilder, TextInputBuilder, TextInputStyle, type Guild, type Interaction, type ModalSubmitInteraction, type StringSelectMenuInteraction, type TextChannel } from "discord.js";
import { Prisma, type PrismaClient } from "@prisma/client";

const KING_ADMIN_ROLE_ID = "1000446645131034704";
const STAFF_MOD_ROLE_IDS = new Set(["1158651399173841006","1006777907051507743","1162415323207704627","1000644337069195264","1004038152471707688"]);
const hasRole = (i: Interaction, ids: Set<string>) => Boolean(i.member && "roles" in i.member && (Array.isArray(i.member.roles) ? i.member.roles.some(id => ids.has(id)) : [...(i.member.roles as { cache?: Map<string, unknown> }).cache?.keys?.() ?? []].some(id => ids.has(id))));
const isKingAdmin = (i: Interaction) => hasRole(i, new Set([KING_ADMIN_ROLE_ID]));
const isStaff = (i: Interaction) => isKingAdmin(i) || hasRole(i, STAFF_MOD_ROLE_IDS);
const reply = async (i: ModalSubmitInteraction | StringSelectMenuInteraction, content: string) => { await i.reply({content,ephemeral:true}); setTimeout(()=>void i.deleteReply().catch(()=>undefined),30_000); };
const field = (id:string,label:string,placeholder:string,style:TextInputStyle=TextInputStyle.Short,required=true,max=500) => new ActionRowBuilder<TextInputBuilder>().addComponents(new TextInputBuilder().setCustomId(id).setLabel(label).setPlaceholder(placeholder).setStyle(style).setRequired(required).setMaxLength(max));
const modal = (id:string,title:string,rows:ActionRowBuilder<TextInputBuilder>[]) => new ModalBuilder().setCustomId("noise:submit:"+id).setTitle(title).addComponents(...rows);
const v = (i:ModalSubmitInteraction,id:string) => i.fields.getTextInputValue(id).trim();
function normalizeChannelName(value:string) {
 return value.normalize("NFKC").toLocaleLowerCase().normalize("NFD").replace(/[̀-ͯ]/g,"").replace(/[^a-z0-9]/g,"");
}
function editDistance(a:string,b:string) {
 const row=Array.from({length:b.length+1},(_,i)=>i);
 for(let i=1;i<=a.length;i++){let prev=row[0];row[0]=i;for(let j=1;j<=b.length;j++){const old=row[j];row[j]=Math.min(row[j]+1,row[j-1]+1,prev+(a[i-1]===b[j-1]?0:1));prev=old;}}
 return row[b.length];
}
async function audit(db:PrismaClient,guildId:string,actorId:string,action:string,metadata:Record<string,unknown>,targetId?:string) {
 await db.auditEvent.create({data:{guildId,actorId,action,targetId,metadata:metadata as Prisma.InputJsonObject}});
}
export async function ensureControlCentre(guild:Guild,db:PrismaClient) {
 const bot=await guild.members.fetchMe();
 if(!bot.permissions.has(PermissionFlagsBits.ManageChannels)){console.warn("Cannot create #bot-control: missing Manage Channels",guild.id);return;}
 const allChannels=await guild.channels.fetch();
 let channel=allChannels.find((c): c is TextChannel => c?.type===ChannelType.GuildText&&normalizeChannelName(c.name)==="botcontrol") ?? null;
 if(!channel) channel=await guild.channels.create({name:"bot-control",type:ChannelType.GuildText,topic:"Noise Bot controls. Use the menus; no slash commands required.",permissionOverwrites:[
  {id:guild.id,allow:[PermissionFlagsBits.ViewChannel,PermissionFlagsBits.ReadMessageHistory],deny:[PermissionFlagsBits.SendMessages]},
  {id:bot.id,allow:[PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.ReadMessageHistory]}
 ]});
 const settings=await db.guildSettings.findUnique({where:{guildId:guild.id}});
 const config=(settings?.automod??{}) as Record<string,unknown>;
 const ids={...((config.setupMessageIds??{}) as Record<string,string>)};
 const previous=ids["bot-control"]?await channel.messages.fetch(ids["bot-control"]).catch(()=>null):null;
 const embed=new EmbedBuilder().setColor(0x2878D0).setTitle("Noise Bot · Control Centre")
  .setDescription("Choose an option below. No slash commands needed.\n\n**Members:** support tickets, suggestions, private reports, polls and giveaways.\n**Staff:** moderation, voice disconnect, channel and role management, AutoMod and blocked words. Staff permissions are checked on every action.\n\nPrivate action results disappear after 30 seconds. This panel stays here.")
  .setFooter({text:"Noise Bot · Staff actions are audit logged"});
 const message=previous?await previous.edit({embeds:[embed],components:[new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(new StringSelectMenuBuilder().setCustomId("noise:category").setPlaceholder("What would you like to do?").addOptions(
  {label:"Member tools",value:"member",description:"Tickets, suggestions and private reports"},
  {label:"Community",value:"community",description:"Polls, giveaways and community tools"},
  {label:"Moderation",value:"moderation",description:"Warn, timeout, kick, ban · Staff"},
  {label:"Voice controls",value:"voice",description:"Disconnect members or clear a voice channel · Staff"},
  {label:"Server management",value:"server",description:"Create and delete channels and roles · King Admin"},
  {label:"AutoMod",value:"automod",description:"Enable filters and manage blocked words · King Admin"},
  {label:"Management",value:"management",description:"Tickets, reports, community items and cases · Staff"},{label:"Automation",value:"automation",description:"Scheduled posts, welcome and daily messages · King Admin"},{label:"Help",value:"help",description:"How to use the control centre"}
 ))]}):await channel.send({embeds:[embed],components:[new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(new StringSelectMenuBuilder().setCustomId("noise:category").setPlaceholder("What would you like to do?").addOptions(
  {label:"Member tools",value:"member",description:"Tickets, suggestions and private reports"},
  {label:"Community",value:"community",description:"Polls, giveaways and community tools"},
  {label:"Moderation",value:"moderation",description:"Warn, timeout, kick, ban · Staff"},
  {label:"Voice controls",value:"voice",description:"Disconnect members or clear a voice channel · Staff"},
  {label:"Server management",value:"server",description:"Create and delete channels and roles · King Admin"},
  {label:"AutoMod",value:"automod",description:"Enable filters and manage blocked words · King Admin"},
  {label:"Management",value:"management",description:"Tickets, reports, community items and cases · Staff"},
  {label:"Automation",value:"automation",description:"Scheduled posts, welcome and daily messages · King Admin"},
  {label:"Help",value:"help",description:"How to use the control centre"}
 ))]});
 ids["bot-control"]=message.id;
 await db.guildSettings.upsert({where:{guildId:guild.id},create:{guildId:guild.id,automod:{...config,setupMessageIds:ids} as Prisma.InputJsonObject},update:{automod:{...config,setupMessageIds:ids} as Prisma.InputJsonObject}});
 await audit(db,guild.id,bot.id,"CONTROL_CENTRE_RECONCILED",{channelId:channel.id,messageId:message.id}).catch(()=>undefined);
 console.log("Noise Bot control centre ready",guild.name,channel.id);
}
const actions:Record<string,Array<{label:string;value:string;description:string}>>={
 member:[{label:"Open support ticket",value:"ticket",description:"Create a private ticket"},{label:"Submit suggestion",value:"suggest",description:"Send an idea"},{label:"Private report",value:"report",description:"Report an issue to staff"},{label:"Appeal a moderation case",value:"appeal",description:"Submit an appeal for your own case"},{label:"View XP leaderboard",value:"leaderboard",description:"See the top community members"}],
 community:[{label:"Create poll",value:"poll",description:"Ask the community"},{label:"Start giveaway",value:"giveaway",description:"Create a timed giveaway"}],
 moderation:[{label:"Warn member",value:"warn",description:"Record a warning"},{label:"Timeout member",value:"timeout",description:"Temporarily restrict chat"},{label:"Kick member",value:"kick",description:"Remove member from server"},{label:"Ban member",value:"ban",description:"Ban member from server"},{label:"Remove timeout",value:"untimeout",description:"Remove active timeout"},{label:"Temporary ban",value:"tempban",description:"Ban and automatically unban later"},{label:"Unban user",value:"unban",description:"Remove an active ban"},{label:"Add moderator note",value:"mod-note",description:"Record a staff-only case note"}],
 voice:[{label:"Disconnect member",value:"disconnect-user",description:"Disconnect one member"},{label:"Clear voice channel",value:"disconnect-channel",description:"Disconnect everyone in a voice channel"}],
 server:[{label:"Create text channel",value:"create-channel",description:"Create a text channel"},{label:"Create voice channel",value:"create-voice",description:"Create a voice channel"},{label:"Create role",value:"create-role",description:"Create a role"},{label:"Edit channel",value:"edit-channel",description:"Rename or update channel topic"},{label:"Edit role",value:"edit-role",description:"Rename a role"},{label:"Delete channel",value:"delete-channel",description:"Delete after confirmation"},{label:"Delete role",value:"delete-role",description:"Delete after confirmation"},{label:"Add self-service role",value:"self-role-add",description:"Allow members to toggle a role"},{label:"Remove self-service role",value:"self-role-remove",description:"Remove a role from self-service"},{label:"Post self-role panel",value:"role-panel",description:"Publish member role buttons"},{label:"Post moderator duty panel",value:"duty-panel",description:"Publish staff duty buttons"},{label:"Configure temporary voice",value:"tempvoice-config",description:"Set the voice lobby and category"},{label:"Disable temporary voice",value:"tempvoice-disable",description:"Stop creating temporary rooms"}],
 automod:[{label:"Enable AutoMod",value:"automod-on",description:"Enable automatic moderation"},{label:"Disable AutoMod",value:"automod-off",description:"Disable automatic moderation"},{label:"Add blocked word",value:"word-add",description:"Add custom blocked term"},{label:"Remove blocked word",value:"word-remove",description:"Remove custom blocked term"},{label:"Configure filter switches",value:"automod-config",description:"Enable or disable individual filters"}],
 management:[{label:"List open tickets",value:"ticket-list",description:"Show recent open tickets"},{label:"Update ticket",value:"ticket-manage",description:"Close or reopen a ticket"},{label:"List community items",value:"community-list",description:"Show reports, suggestions, polls and giveaways"},{label:"Update community item",value:"community-manage",description:"Close or delete an item"},{label:"Look up moderation cases",value:"case-search",description:"View a member’s recent cases"}],
 automation:[{label:"Schedule a message",value:"schedule-create",description:"Send a message later"},{label:"View scheduled messages",value:"schedule-list",description:"Show pending scheduled posts"},{label:"Cancel scheduled message",value:"schedule-cancel",description:"Cancel a pending message"},{label:"Send announcement",value:"announcement",description:"Post an announcement"},{label:"Configure welcome message",value:"welcome-config",description:"Set welcome channel and text"},{label:"Configure daily greetings",value:"daily-config",description:"Set daily message schedule"}]
};
const forms:Record<string,ModalBuilder>={
 ticket:modal("ticket","Open support ticket",[field("subject","Subject","What do you need help with?",TextInputStyle.Short,true,90),field("details","Details","Explain what happened",TextInputStyle.Paragraph,true,1500)]),
 suggest:modal("suggest","Submit suggestion",[field("details","Your suggestion","Describe your idea",TextInputStyle.Paragraph,true,1500)]),
 report:modal("report","Private report",[field("target","Member ID (optional)","Discord user ID",TextInputStyle.Short,false,24),field("details","What happened?","Explain the issue",TextInputStyle.Paragraph,true,1500)]),
 poll:modal("poll","Create poll",[field("question","Question","What should we decide?",TextInputStyle.Short,true,180),field("options","Options","Separate 2-5 options with commas",TextInputStyle.Short,true,400)]),
 giveaway:modal("giveaway","Start giveaway",[field("prize","Prize","Prize description",TextInputStyle.Short,true,120),field("minutes","Duration (minutes)","60",TextInputStyle.Short,true,5)]),
 warn:modal("warn","Warn member",[field("target","Member ID","Discord user ID"),field("reason","Reason","Reason for warning",TextInputStyle.Paragraph)]),
 timeout:modal("timeout","Timeout member",[field("target","Member ID","Discord user ID"),field("minutes","Duration (minutes)","10",TextInputStyle.Short,true,5),field("reason","Reason","Reason for timeout")]),
 kick:modal("kick","Kick member",[field("target","Member ID","Discord user ID"),field("reason","Reason","Reason for kick")]),
 ban:modal("ban","Ban member",[field("target","Member ID","Discord user ID"),field("reason","Reason","Reason for ban")]),
 untimeout:modal("untimeout","Remove timeout",[field("target","Member ID","Discord user ID"),field("reason","Reason","Reason for removing timeout")]),
 "disconnect-user":modal("disconnect-user","Disconnect member",[field("target","Member ID","Discord user ID")]),
 "disconnect-channel":modal("disconnect-channel","Clear voice channel",[field("channel","Voice channel ID","Discord channel ID")]),
 "create-channel":modal("create-channel","Create text channel",[field("name","Channel name","new-channel"),field("topic","Topic (optional)","Channel purpose",TextInputStyle.Short,false,300)]),
 "create-voice":modal("create-voice","Create voice channel",[field("name","Channel name","Gaming Room")]),
 "create-role":modal("create-role","Create role",[field("name","Role name","Community Member")]),
 "edit-channel":modal("edit-channel","Edit channel",[field("channel","Channel ID","Discord channel ID"),field("name","New name","Leave blank to keep current name",TextInputStyle.Short,false,90),field("topic","New topic","Leave blank to keep current topic",TextInputStyle.Short,false,300)]),
 "edit-role":modal("edit-role","Edit role",[field("role","Role ID","Discord role ID"),field("name","New role name","Leave blank to keep current name",TextInputStyle.Short,false,100)]),
 "automod-on":modal("automod-on","Enable AutoMod",[field("confirm","Type ENABLE to confirm","ENABLE")]),
 "automod-off":modal("automod-off","Disable AutoMod",[field("confirm","Type DISABLE to confirm","DISABLE")]),
 "delete-channel":modal("delete-channel","Delete channel · confirmation",[field("channel","Channel ID","Discord channel ID"),field("confirm","Type DELETE to confirm","DELETE",TextInputStyle.Short,true,6)]),
 "delete-role":modal("delete-role","Delete role · confirmation",[field("role","Role ID","Discord role ID"),field("confirm","Type DELETE to confirm","DELETE",TextInputStyle.Short,true,6)]),
 "word-add":modal("word-add","Add blocked word",[field("word","Word or phrase","Custom blocked term")]),
 "word-remove":modal("word-remove","Remove blocked word",[field("word","Exact custom word","Custom blocked term")]),
 "ticket-manage":modal("ticket-manage","Update ticket",[field("item","Ticket ID","Community item ID"),field("status","Action (CLOSE/REOPEN)","CLOSE")]),
 "community-manage":modal("community-manage","Update community item",[field("item","Item ID","Community item ID"),field("action","Action (CLOSE/DELETE)","CLOSE")]),
 "case-search":modal("case-search","Look up moderation cases",[field("target","Member ID","Discord user ID")]),
 "schedule-create":modal("schedule-create","Schedule a message",[field("channel","Channel ID","Discord channel ID"),field("message","Message","Message to send",TextInputStyle.Paragraph,true,1800),field("sendAt","Send at (ISO or YYYY-MM-DD HH:mm)","2026-12-24 09:00"),field("repeat","Repeat minutes (optional)","1440",TextInputStyle.Short,false,8)]),
 "schedule-cancel":modal("schedule-cancel","Cancel scheduled message",[field("schedule","Scheduled message ID","ID from schedule list")]),
 "appeal":modal("appeal","Appeal a moderation case",[field("case","Case number","Your moderation case number"),field("reason","Appeal reason","Explain why this case should be reviewed",TextInputStyle.Paragraph,true,1500)]),
 announcement:modal("announcement","Send announcement",[field("channel","Channel ID","Announcements channel ID"),field("message","Announcement","Write announcement",TextInputStyle.Paragraph,true,1800)]),
 "welcome-config":modal("welcome-config","Configure welcome rules",[field("message","Rules sent by DM","Enter the rules new members receive",TextInputStyle.Paragraph,true,1500)]),
 "daily-config":modal("daily-config","Configure daily greetings",[field("channel","Channel ID","Community channel ID"),field("morning","Morning time (HH:mm)","08:00"),field("evening","Evening time (HH:mm)","19:00"),field("enabled","Enabled (YES/NO)","YES")]),
 "automod-config":modal("automod-config","Configure AutoMod filters",[field("antiSpam","Anti-spam (YES/NO)","YES"),field("repeat","Repeat messages (YES/NO)","YES"),field("mentions","Mention spam (YES/NO)","YES"),field("raid","Anti-raid (YES/NO)","YES"),field("links","Block links (YES/NO)","NO")]),
 "self-role-add":modal("self-role-add","Add self-service role",[field("role","Role ID","Discord role ID")]),
 "self-role-remove":modal("self-role-remove","Remove self-service role",[field("role","Role ID","Discord role ID")]),
 "role-panel":modal("role-panel","Post self-role panel",[field("channel","Channel ID","Text channel ID"),field("title","Panel title","Choose your server roles",TextInputStyle.Short,false,100)]),
 "duty-panel":modal("duty-panel","Post moderator duty panel",[field("channel","Channel ID","Text channel ID"),field("onRole","On-duty role ID","Discord role ID"),field("offRole","Off-duty role ID","Discord role ID")]),
 "tempvoice-config":modal("tempvoice-config","Configure temporary voice",[field("lobby","Voice lobby ID","Voice channel ID"),field("category","Category ID (optional)","Category channel ID",TextInputStyle.Short,false,24)]),
 "tempvoice-disable":modal("tempvoice-disable","Disable temporary voice",[field("confirm","Type DISABLE to confirm","DISABLE")])
};
export async function handleControlCentre(i:Interaction,db:PrismaClient):Promise<boolean>{
 if(!i.inGuild()||!i.guild)return false;
 if(i.isStringSelectMenu()&&i.customId==="noise:category"){
  const cat=i.values[0]; if(["moderation","voice","management"].includes(cat)&&!isStaff(i)){await reply(i,"That section is restricted to Staff & Mods and King Admin.");return true;} if(["server","automod","automation"].includes(cat)&&!isKingAdmin(i)){await reply(i,"Only King Admin can access server management and automation settings.");return true;}
  if(cat==="help"){await reply(i,"Choose a category, then choose an action. Forms are private. Staff actions require Discord permissions. Deletions require typing DELETE. Contact a moderator if you need help.");return true;}
  const list=actions[cat]??actions.member;
  await i.reply({content:"Choose an action:",components:[new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(new StringSelectMenuBuilder().setCustomId("noise:action").setPlaceholder("Select an action").addOptions(list))],ephemeral:true});setTimeout(()=>void i.deleteReply().catch(()=>undefined),30_000);return true;
 }
 if(i.isStringSelectMenu()&&i.customId==="noise:action"){
  const action=i.values[0]; if(action==="leaderboard"){const leaders=await db.xpProfile.findMany({where:{guildId:i.guildId!},orderBy:[{xp:"desc"},{updatedAt:"asc"}],take:10});const body=leaders.length?leaders.map((x,n)=>(n+1)+". <@"+x.userId+"> — Level "+x.level+" · "+x.xp+" XP").join("\n"):"No XP earned yet.";await reply(i,body);return true;} if(action==="schedule-list"){if(!isKingAdmin(i)){await reply(i,"King Admin access required.");return true;}const jobs=await db.scheduledMessage.findMany({where:{guildId:i.guildId!,sentAt:null},orderBy:{sendAt:"asc"},take:10});await reply(i,jobs.length?jobs.map(x=>"• "+x.id+" — <#"+x.channelId+"> at <t:"+Math.floor(x.sendAt.getTime()/1000)+":F>").join("\n"):"No pending scheduled messages.");return true;} if(["ticket-list","community-list"].includes(action)){if(!isStaff(i)){await reply(i,"Staff access required.");return true;} const rows=await db.communityItem.findMany({where:{guildId:i.guildId!,...(action==="ticket-list"?{kind:"TICKET",status:"OPEN"}:{kind:{in:["REPORT","SUGGESTION","POLL","GIVEAWAY","APPEAL"]},status:"OPEN"})},orderBy:{createdAt:"desc"},take:10}); const body=rows.length?rows.map(x=>"• **"+x.kind+"** "+x.id+" — "+x.title.slice(0,80)+" (<@"+x.creatorId+">)").join("\n"):"No open items found."; await reply(i,body);return true;} if(!forms[action]){await reply(i,"That option is not available.");return true;}
  if(["warn","timeout","kick","ban","untimeout","disconnect-user","disconnect-channel","ticket-manage","community-manage","case-search","tempban","unban","mod-note"].includes(action)&&!isStaff(i)){await reply(i,"This action is restricted to Staff & Mods and King Admin.");return true;} if(["create-channel","create-voice","create-role","edit-channel","edit-role","delete-channel","delete-role","word-add","word-remove","automod-on","automod-off","automod-config","self-role-add","self-role-remove","role-panel","duty-panel","tempvoice-config","tempvoice-disable","schedule-create","schedule-cancel","announcement","welcome-config","daily-config"].includes(action)&&!isKingAdmin(i)){await reply(i,"Only King Admin can manage channels, roles and AutoMod.");return true;}
  await i.showModal(forms[action]);return true;
 }
 if(i.isModalSubmit()&&i.customId.startsWith("noise:submit:")){
  const action=i.customId.slice("noise:submit:".length),g=i.guild!,uid=i.user.id,member=await g.members.fetch(uid);
  const staffActions=["warn","timeout","kick","ban","untimeout","disconnect-user","disconnect-channel","ticket-manage","community-manage","case-search","tempban","unban","mod-note"];
  const kingAdminActions=["create-channel","create-voice","create-role","edit-channel","edit-role","delete-channel","delete-role","word-add","word-remove","automod-on","automod-off","automod-config","self-role-add","self-role-remove","role-panel","duty-panel","tempvoice-config","tempvoice-disable","schedule-create","schedule-cancel","announcement","welcome-config","daily-config"];
  if(staffActions.includes(action)&&!isStaff(i)){await reply(i,"This action is restricted to Staff & Mods and King Admin.");return true;}
  if(kingAdminActions.includes(action)&&!isKingAdmin(i)){await reply(i,"Only King Admin can manage channels, roles and AutoMod.");return true;}
  try{
    if(action==="ticket-manage"||action==="community-manage"){
     const itemId=v(i,"item");
     const item=await db.communityItem.findFirst({where:{id:itemId,guildId:g.id,kind:action==="ticket-manage"?"TICKET":{in:["REPORT","SUGGESTION","POLL","GIVEAWAY"]}}});
     if(!item){await reply(i,"Item not found in this server.");return true;}
     if(action==="ticket-manage"){const status=v(i,"status").toUpperCase();if(!["CLOSE","REOPEN"].includes(status)){await reply(i,"Use CLOSE or REOPEN.");return true;}await db.communityItem.update({where:{id:item.id},data:{status:status==="CLOSE"?"CLOSED":"OPEN"}});await audit(db,g.id,uid,"TICKET_STATUS_UPDATED",{itemId:item.id,status});await reply(i,"Ticket status updated.");return true;}
     const next=v(i,"action").toUpperCase();if(next==="DELETE"){await db.communityItem.delete({where:{id:item.id}});await audit(db,g.id,uid,"COMMUNITY_ITEM_DELETED",{itemId:item.id,kind:item.kind});await reply(i,"Community item deleted.");return true;}if(next==="CLOSE"){await db.communityItem.update({where:{id:item.id},data:{status:"CLOSED"}});await audit(db,g.id,uid,"COMMUNITY_ITEM_CLOSED",{itemId:item.id,kind:item.kind});await reply(i,"Community item closed.");return true;}await reply(i,"Use CLOSE or DELETE.");return true;
    }
    if(action==="appeal"){const caseNumber=Number(v(i,"case"));const reason=v(i,"reason");if(!Number.isInteger(caseNumber)||caseNumber<1){await reply(i,"Enter a valid case number.");return true;}const moderationCase=await db.moderationCase.findFirst({where:{guildId:g.id,caseNumber}});if(!moderationCase||moderationCase.targetId!==uid){await reply(i,"You can only appeal a case recorded against your own account.");return true;}const existing=await db.communityItem.findFirst({where:{guildId:g.id,kind:"APPEAL",creatorId:uid,status:"OPEN",metadata:{path:["caseNumber"],equals:caseNumber}}});if(existing){await reply(i,"You already have an open appeal for this case.");return true;}const appeal=await db.communityItem.create({data:{guildId:g.id,kind:"APPEAL",title:"Appeal for case #"+caseNumber,content:reason,creatorId:uid,targetId:uid,metadata:{caseNumber}}});await audit(db,g.id,uid,"MODERATION_APPEAL_SUBMITTED",{caseNumber,itemId:appeal.id});await reply(i,"Your appeal has been submitted for moderator review.");return true;}
    if(action==="case-search"){const target=v(i,"target");if(!/^\d{17,20}$/.test(target)){await reply(i,"Enter a valid Discord member ID.");return true;}const cases=await db.moderationCase.findMany({where:{guildId:g.id,targetId:target},orderBy:{createdAt:"desc"},take:10});await reply(i,cases.length?cases.map(x=>"• #"+x.caseNumber+" **"+x.type+"** — "+x.reason.slice(0,140)+" (<t:"+Math.floor(x.createdAt.getTime()/1000)+":R>)").join("\n"):"No moderation cases found.");return true;}
    if(action==="schedule-create"){const channel=await g.channels.fetch(v(i,"channel")).catch(()=>null),rawSendAt=v(i,"sendAt"),sendAt=/^\\d{4}-\\d{2}-\\d{2} \\d{2}:\\d{2}$/.test(rawSendAt)?new Date(rawSendAt.replace(" ","T")+"+05:30"):new Date(rawSendAt),repeatRaw=v(i,"repeat"),repeat=repeatRaw?Number(repeatRaw):null;if(!channel||!channel.isTextBased()||!("send" in channel)){await reply(i,"Select a valid text channel.");return true;}if(!Number.isFinite(sendAt.getTime())||sendAt.getTime()<=Date.now()){await reply(i,"Send time must be a valid future date/time.");return true;}if(repeat!==null&&(!Number.isInteger(repeat)||repeat<1||repeat>525600)){await reply(i,"Repeat must be 1–525600 minutes.");return true;}const job=await db.scheduledMessage.create({data:{guildId:g.id,channelId:channel.id,content:v(i,"message"),sendAt,repeatEveryMinutes:repeat,createdBy:uid}});await audit(db,g.id,uid,"SCHEDULED_MESSAGE_CREATED",{scheduleId:job.id,channelId:channel.id,sendAt:sendAt.toISOString(),repeat});await reply(i,"Message scheduled. ID: "+job.id);return true;}
    if(action==="schedule-cancel"){const id=v(i,"schedule"),deleted=await db.scheduledMessage.deleteMany({where:{id,guildId:g.id,sentAt:null}});if(!deleted.count){await reply(i,"Pending scheduled message not found.");return true;}await audit(db,g.id,uid,"SCHEDULED_MESSAGE_CANCELLED",{scheduleId:id});await reply(i,"Scheduled message cancelled.");return true;}
    if(action==="announcement"){const channel=await g.channels.fetch(v(i,"channel")).catch(()=>null);if(!channel||!channel.isTextBased()||!("send" in channel)){await reply(i,"Select a valid text channel.");return true;}const sent=await channel.send({content:v(i,"message"),allowedMentions:{parse:[]}});await audit(db,g.id,uid,"ANNOUNCEMENT_SENT",{channelId:channel.id,messageId:sent.id});await reply(i,"Announcement posted in <#"+channel.id+">.");return true;}
    if(action==="welcome-config"){const rules=v(i,"message"),s=await db.guildSettings.findUnique({where:{guildId:g.id}}),cfg=(s?.automod??{}) as Record<string,unknown>,next={...cfg,welcomeEnabled:true,welcomeRules:rules};await db.guildSettings.upsert({where:{guildId:g.id},create:{guildId:g.id,automod:next as Prisma.InputJsonObject},update:{automod:next as Prisma.InputJsonObject}});await audit(db,g.id,uid,"WELCOME_RULES_UPDATED",{enabled:true,rulesLength:rules.length});await reply(i,"Welcome rule DMs enabled and updated.");return true;}
    if(action==="daily-config"){const channel=await g.channels.fetch(v(i,"channel")).catch(()=>null),morning=v(i,"morning"),evening=v(i,"evening"),enabled=v(i,"enabled").toUpperCase();if(!channel||channel.type!==ChannelType.GuildText){await reply(i,"Select a valid text channel.");return true;}const valid=(x:string)=>/^([01]\d|2[0-3]):[0-5]\d$/.test(x);if(!valid(morning)||!valid(evening)||morning===evening||!["YES","NO"].includes(enabled)){await reply(i,"Use two different HH:mm times and YES or NO.");return true;}const s=await db.guildSettings.findUnique({where:{guildId:g.id}}),cfg=(s?.automod??{}) as Record<string,unknown>,next={...cfg,communityChannelId:channel.id,communityMorningTime:morning,communityEveningTime:evening,communityDailyEnabled:enabled==="YES"};await db.guildSettings.upsert({where:{guildId:g.id},create:{guildId:g.id,automod:next as Prisma.InputJsonObject},update:{automod:next as Prisma.InputJsonObject}});await audit(db,g.id,uid,"COMMUNITY_DAILY_SETTINGS_UPDATED",{channelId:channel.id,morning,evening,enabled:enabled==="YES"});await reply(i,"Daily greeting settings updated.");return true;}
   if(action==="ticket"){
    const subject=v(i,"subject"),details=v(i,"details"),roles=await g.roles.fetch(),support=process.env.TICKET_SUPPORT_ROLE_ID;
    const staffRoles=[...roles.values()].filter(r=>r.id!==g.id&&!r.managed&&[PermissionFlagsBits.Administrator,PermissionFlagsBits.ManageGuild,PermissionFlagsBits.ManageChannels,PermissionFlagsBits.ModerateMembers,PermissionFlagsBits.ManageMessages].some(p=>r.permissions.has(p))).map(r=>r.id);
    if(support)staffRoles.push(support);
    const ch=await g.channels.create({name:("ticket-"+subject.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,28)+"-"+Date.now().toString(36)).slice(0,90),type:ChannelType.GuildText,permissionOverwrites:[{id:g.id,deny:[PermissionFlagsBits.ViewChannel]},{id:uid,allow:[PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.ReadMessageHistory,PermissionFlagsBits.AttachFiles]},{id:i.client.user!.id,allow:[PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.ReadMessageHistory,PermissionFlagsBits.ManageChannels]},...([...new Set(staffRoles)]).map(id=>({id,allow:[PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.ReadMessageHistory]}))]});
    const item=await db.communityItem.create({data:{guildId:g.id,kind:"TICKET",status:"OPEN",title:subject,content:details,creatorId:uid,channelId:ch.id}});
    await ch.send({content:"<@"+uid+"> **"+subject+"**\n"+details,components:[new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId("ticket-claim:"+item.id).setLabel("Claim").setStyle(ButtonStyle.Primary),new ButtonBuilder().setCustomId("ticket-close:"+item.id).setLabel("Close").setStyle(ButtonStyle.Danger))],allowedMentions:{users:[uid]}});
    await audit(db,g.id,uid,"TICKET_OPENED",{itemId:item.id,channelId:ch.id});await reply(i,"Your private ticket is ready: <#"+ch.id+">.");return true;
   }
   if(action==="suggest"||action==="report"){
    const raw=action==="report"?v(i,"target"):"",target=raw.replace(/[<@!>]/g,"");if(target&&!/^\d{17,20}$/.test(target)){await reply(i,"Enter a valid user ID or leave it blank.");return true;}
    const item=await db.communityItem.create({data:{guildId:g.id,kind:action==="report"?"REPORT":"SUGGESTION",status:"OPEN",title:action==="report"?"Member report":"Community suggestion",content:v(i,"details"),creatorId:uid,targetId:target||null,metadata:{source:"control-centre"}}});
    await audit(db,g.id,uid,action==="report"?"MEMBER_REPORT_SUBMITTED":"SUGGESTION_SUBMITTED",{itemId:item.id},target||undefined);await reply(i,action==="report"?"Your report was sent privately to moderators.":"Suggestion submitted. Thank you!");return true;
   }
   if(action==="poll"){
    const opts=v(i,"options").split(",").map(x=>x.trim()).filter(Boolean);if(opts.length<2||opts.length>5||opts.some(x=>x.length>80)){await reply(i,"Enter 2–5 options separated by commas.");return true;}
    const question=v(i,"question"),item=await db.communityItem.create({data:{guildId:g.id,kind:"POLL",status:"OPEN",title:question,content:opts.join("\n"),creatorId:uid,channelId:i.channelId,metadata:{options:opts}}});
    const buttons=opts.map((o,n)=>new ButtonBuilder().setCustomId("poll:"+item.id+":"+n).setLabel(o).setStyle(ButtonStyle.Secondary));if(i.channel?.isTextBased()&&"send" in i.channel)await i.channel.send({content:"📊 **"+question+"**\nChoose one option:",components:[new ActionRowBuilder<ButtonBuilder>().addComponents(buttons)]});
    await audit(db,g.id,uid,"POLL_CREATED",{itemId:item.id});await reply(i,"Poll posted.");return true;
   }
   if(action==="giveaway"){
    const minutes=Number(v(i,"minutes"));if(!Number.isInteger(minutes)||minutes<1||minutes>10080){await reply(i,"Duration must be 1–10080 minutes.");return true;}
    const prize=v(i,"prize"),endsAt=new Date(Date.now()+minutes*60000),item=await db.communityItem.create({data:{guildId:g.id,kind:"GIVEAWAY",status:"OPEN",title:prize,content:prize,creatorId:uid,channelId:i.channelId,metadata:{endsAt:endsAt.toISOString()}}});
    if(i.channel?.isTextBased()&&"send" in i.channel)await i.channel.send({content:"🎁 **Giveaway: "+prize+"**\nEnds <t:"+Math.floor(endsAt.getTime()/1000)+":R>",components:[new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId("giveaway-enter:"+item.id).setLabel("Enter").setStyle(ButtonStyle.Success))]});
    await audit(db,g.id,uid,"GIVEAWAY_CREATED",{itemId:item.id});await reply(i,"Giveaway created.");return true;
   }
       if(action==="mod-note"){const target=v(i,"target"),reason=v(i,"reason");if(!/^\d{17,20}$/.test(target)){await reply(i,"Enter a valid member ID.");return true;}const exists=await g.members.fetch(target).catch(()=>null);if(!exists){await reply(i,"Member not found.");return true;}const note=await db.moderationCase.create({data:{guildId:g.id,targetId:target,moderatorId:uid,type:"NOTE",reason,metadata:{source:"control-centre"}}});await audit(db,g.id,uid,"MOD_NOTE_ADDED",{caseNumber:note.caseNumber},target);await reply(i,"Moderator note recorded as case #"+note.caseNumber+".");return true;}
    if(action==="tempban"){const target=v(i,"target"),minutes=Number(v(i,"minutes")),reason=v(i,"reason");if(!/^\d{17,20}$/.test(target)||!Number.isInteger(minutes)||minutes<1||minutes>525600){await reply(i,"Enter a valid user ID and duration (1–525600 minutes).");return true;}if(target===uid){await reply(i,"You cannot tempban yourself.");return true;}const targetMember=await g.members.fetch(target).catch(()=>null);if(!targetMember||!targetMember.bannable||targetMember.roles.highest.position>=member.roles.highest.position){await reply(i,"Member not found or cannot be banned due to role hierarchy.");return true;}if(!member.permissions.has(PermissionFlagsBits.BanMembers)){await reply(i,"Ban Members permission required.");return true;}const executeAt=new Date(Date.now()+minutes*60000),job=await db.scheduledAction.create({data:{guildId:g.id,kind:"TEMP_UNBAN",targetId:target,actorId:uid,executeAt,metadata:{reason,durationMinutes:minutes}}});try{await targetMember.ban({reason:reason+" · Temporary ban for "+minutes+" minute(s)",deleteMessageSeconds:0});}catch(error){await db.scheduledAction.update({where:{id:job.id},data:{status:"FAILED",lastError:error instanceof Error?error.message:"Ban failed."}});throw error;}const entry=await db.moderationCase.create({data:{guildId:g.id,targetId:target,moderatorId:uid,type:"TEMP_BAN",reason,metadata:{durationMinutes:minutes,unbanAt:executeAt.toISOString(),scheduledActionId:job.id}}});await audit(db,g.id,uid,"TEMP_BAN_CREATED",{caseNumber:entry.caseNumber,scheduledActionId:job.id,executeAt:executeAt.toISOString()},target);await reply(i,"Temporarily banned <@"+target+">. Automatic unban is scheduled for <t:"+Math.floor(executeAt.getTime()/1000)+":F>.");return true;}
    if(action==="unban"){const target=v(i,"target"),reason=v(i,"reason");if(!/^\d{17,20}$/.test(target)){await reply(i,"Enter a valid user ID.");return true;}if(!member.permissions.has(PermissionFlagsBits.BanMembers)){await reply(i,"Ban Members permission required.");return true;}const ban=await g.bans.fetch(target).catch(()=>null);if(!ban){await reply(i,"That user is not currently banned.");return true;}await g.members.unban(target,reason);const entry=await db.moderationCase.create({data:{guildId:g.id,targetId:target,moderatorId:uid,type:"UNBAN",reason}});await audit(db,g.id,uid,"MEMBER_UNBANNED",{caseNumber:entry.caseNumber},target);await reply(i,"Ban removed for <@"+target+">.");return true;}
    if(["warn","timeout","kick","ban","untimeout"].includes(action)){
    const target=v(i,"target"),reason=v(i,"reason");if(!/^\d{17,20}$/.test(target)){await reply(i,"Enter a valid member ID.");return true;}
    const perm=action==="warn"||action==="timeout"||action==="untimeout"?PermissionFlagsBits.ModerateMembers:action==="kick"?PermissionFlagsBits.KickMembers:PermissionFlagsBits.BanMembers;
    if(!member.permissions.has(perm)){await reply(i,"Required Discord permission missing.");return true;}
    const targetMember=await g.members.fetch(target).catch(()=>null);if(!targetMember){await reply(i,"Member not found.");return true;}
    if(target===uid||targetMember.roles.highest.position>=member.roles.highest.position){await reply(i,"Cannot moderate yourself or a member with an equal or higher role.");return true;}
    if(action==="warn")await db.moderationCase.create({data:{guildId:g.id,targetId:target,moderatorId:uid,type:"WARN",reason,metadata:{source:"control-centre",expiresAt:new Date(Date.now()+30*86400000).toISOString()}}});
    else if(action==="timeout"){const n=Number(v(i,"minutes"));if(!Number.isInteger(n)||n<1||n>40320||!targetMember.moderatable){await reply(i,"Invalid duration or member cannot be timed out.");return true;}await targetMember.timeout(n*60000,reason);await db.moderationCase.create({data:{guildId:g.id,targetId:target,moderatorId:uid,type:"TIMEOUT",reason}});}
    else if(action==="untimeout"){if(!targetMember.moderatable||!targetMember.isCommunicationDisabled()){await reply(i,"No active timeout or member cannot be managed.");return true;}await targetMember.timeout(null,reason);await db.moderationCase.create({data:{guildId:g.id,targetId:target,moderatorId:uid,type:"UNTIMEOUT",reason}});}
    else if(action==="kick"){if(!targetMember.kickable){await reply(i,"Member cannot be kicked due to role hierarchy.");return true;}await targetMember.kick(reason);await db.moderationCase.create({data:{guildId:g.id,targetId:target,moderatorId:uid,type:"KICK",reason}});}
    else {if(!targetMember.bannable){await reply(i,"Member cannot be banned due to role hierarchy.");return true;}await targetMember.ban({reason});await db.moderationCase.create({data:{guildId:g.id,targetId:target,moderatorId:uid,type:"BAN",reason}});}
    await audit(db,g.id,uid,action.toUpperCase(),{reason,source:"control-centre"},target);await reply(i,action.toUpperCase()+" completed for <@"+target+">.");return true;
   }
   if(action==="disconnect-user"||action==="disconnect-channel"){
    if(!member.permissions.has(PermissionFlagsBits.MoveMembers)){await reply(i,"Move Members permission required.");return true;}
    const channelId=action==="disconnect-channel"?v(i,"channel"):"",targetId=action==="disconnect-user"?v(i,"target"):"",voice=channelId?await g.channels.fetch(channelId).catch(()=>null):null;
    if(channelId&&(!voice||voice.type!==ChannelType.GuildVoice)){await reply(i,"Voice channel not found.");return true;}
    if(targetId&&!/^\d{17,20}$/.test(targetId)){await reply(i,"Invalid member ID.");return true;}
    const members=voice&&voice.type===ChannelType.GuildVoice?[...voice.members.values()]:[await g.members.fetch(targetId).catch(()=>null)].filter((x):x is NonNullable<typeof x>=>Boolean(x));let count=0;
    for(const m of members)if(m.voice.channelId){await m.voice.disconnect("Disconnected via Noise Bot control centre");count++;}
    await audit(db,g.id,uid,"VOICE_DISCONNECT",{count,channelId:voice?.id,targetId:targetId||undefined});await reply(i,"Disconnected "+count+" member(s).");return true;
   }
   if(action==="create-channel"||action==="create-voice"){
    if(!member.permissions.has(PermissionFlagsBits.ManageChannels)){await reply(i,"Manage Channels permission required.");return true;}
    const rawName=v(i,"name").trim();
    const name=rawName.normalize("NFKC").toLowerCase().replace(/[^a-z0-9-]/g,"-").replace(/-+/g,"-").replace(/^-|-$/g,"").slice(0,90);
    if(!name){await reply(i,"Invalid channel name. Use letters, numbers and hyphens.");return true;}
    const existing=await g.channels.fetch();
    const existingChannels=[...existing.values()].filter((ch):ch is NonNullable<typeof ch>=>ch!==null);
    const normalized=normalizeChannelName(name);
    const duplicate=existingChannels.find(ch=>normalizeChannelName(ch.name)===normalized);
    if(duplicate){await reply(i,"A channel with the same name already exists (including styled/Unicode channel names): <#"+duplicate.id+">. I did not create a duplicate.");return true;}
    const similar=existingChannels.filter(ch=>ch.type===(action==="create-voice"?ChannelType.GuildVoice:ChannelType.GuildText))
      .map(ch=>({channel:ch,distance:editDistance(normalized,normalizeChannelName(ch.name))}))
      .filter(x=>x.distance<=Math.max(1,Math.floor(normalized.length*0.22)))
      .sort((a,b)=>a.distance-b.distance)[0];
    if(similar){await reply(i,"Possible typo or duplicate: <#"+similar.channel.id+"> is very similar to **"+similar.channel.name+"**. Please check the existing channel name before creating another.");return true;}
    const ch=await g.channels.create({name,type:action==="create-voice"?ChannelType.GuildVoice:ChannelType.GuildText,...(action==="create-channel"&&v(i,"topic")?{topic:v(i,"topic").slice(0,1024)}:{})});
    await audit(db,g.id,uid,"CHANNEL_CREATED",{channelId:ch.id,name,type:ch.type});await reply(i,"Created <#"+ch.id+">.");return true;
   }
   if(action==="create-role"){
    if(!member.permissions.has(PermissionFlagsBits.ManageRoles)){await reply(i,"Manage Roles permission required.");return true;}
    const name=v(i,"name");const role=await g.roles.create({name,reason:"Created via Noise Bot control centre"});await audit(db,g.id,uid,"ROLE_CREATED",{roleId:role.id,name});await reply(i,"Created role **"+role.name+"**.");return true;
   }
   if(action==="edit-channel"){
    if(!member.permissions.has(PermissionFlagsBits.ManageChannels)){await reply(i,"Manage Channels permission required.");return true;}
    const ch=await g.channels.fetch(v(i,"channel")).catch(()=>null);if(!ch){await reply(i,"Channel not found.");return true;}
    const name=v(i,"name"),topic=v(i,"topic");const changes:Record<string,string>={};if(name)changes.name=name.toLowerCase().replace(/[^a-z0-9-]/g,"-").replace(/-+/g,"-").replace(/^-|-$/g,"").slice(0,90);if(topic&&ch.type===ChannelType.GuildText)changes.topic=topic.slice(0,1024);
    if(!Object.keys(changes).length){await reply(i,"Enter a new name or topic.");return true;}
    await ch.edit(changes);await audit(db,g.id,uid,"CHANNEL_UPDATED",{channelId:ch.id,changes});await reply(i,"Channel updated.");return true;
   }
   if(action==="edit-role"){
    if(!member.permissions.has(PermissionFlagsBits.ManageRoles)){await reply(i,"Manage Roles permission required.");return true;}
    const role=await g.roles.fetch(v(i,"role")).catch(()=>null),name=v(i,"name");if(!role||role.managed||!role.editable||role.id===g.id){await reply(i,"Role not found or not manageable.");return true;}if(!name){await reply(i,"Enter a new role name.");return true;}
    await role.setName(name.slice(0,100),"Updated via Noise Bot control centre");await audit(db,g.id,uid,"ROLE_UPDATED",{roleId:role.id,name});await reply(i,"Role updated.");return true;
   }
   if(action==="delete-channel"){
    if(!member.permissions.has(PermissionFlagsBits.ManageChannels)){await reply(i,"Manage Channels permission required.");return true;}if(v(i,"confirm")!=="DELETE"){await reply(i,"Confirmation failed; nothing deleted.");return true;}
    const ch=await g.channels.fetch(v(i,"channel")).catch(()=>null);if(!ch){await reply(i,"Channel not found.");return true;}await audit(db,g.id,uid,"CHANNEL_DELETE_REQUESTED",{channelId:ch.id,name:ch.name});await ch.delete("Confirmed in Noise Bot control centre");await reply(i,"Channel deleted.");return true;
   }
   if(action==="delete-role"){
    if(!member.permissions.has(PermissionFlagsBits.ManageRoles)){await reply(i,"Manage Roles permission required.");return true;}if(v(i,"confirm")!=="DELETE"){await reply(i,"Confirmation failed; nothing deleted.");return true;}
    const role=await g.roles.fetch(v(i,"role")).catch(()=>null);if(!role||role.managed||!role.editable||role.id===g.id){await reply(i,"Role not found or not manageable.");return true;}await audit(db,g.id,uid,"ROLE_DELETE_REQUESTED",{roleId:role.id,name:role.name});await role.delete("Confirmed in Noise Bot control centre");await reply(i,"Role deleted.");return true;
   }
   if(action==="self-role-add"||action==="self-role-remove"){const roleId=v(i,"role");if(!/^\d{17,20}$/.test(roleId)){await reply(i,"Enter a valid role ID.");return true;}const role=await g.roles.fetch(roleId).catch(()=>null);if(!role||role.managed||!role.editable||role.id===g.id){await reply(i,"Role not found or not assignable by the bot.");return true;}const settings=await db.guildSettings.findUnique({where:{guildId:g.id}}),ids=settings?.selfRoleIds??[],next=action==="self-role-add"?[...new Set([...ids,roleId])]:ids.filter(x=>x!==roleId);if(next.length>25){await reply(i,"Discord self-role panel supports at most 25 roles.");return true;}await db.guildSettings.upsert({where:{guildId:g.id},create:{guildId:g.id,selfRoleIds:next},update:{selfRoleIds:next}});await audit(db,g.id,uid,action==="self-role-add"?"SELF_ROLE_ENABLED":"SELF_ROLE_DISABLED",{roleId});await reply(i,action==="self-role-add"?"Role added to self-service.":"Role removed from self-service.");return true;}
   if(action==="role-panel"){const channel=await g.channels.fetch(v(i,"channel")).catch(()=>null);if(!channel||(channel.type!==ChannelType.GuildText&&channel.type!==ChannelType.GuildAnnouncement)){await reply(i,"Choose a text or announcement channel.");return true;}const settings=await db.guildSettings.findUnique({where:{guildId:g.id}}),ids=(settings?.selfRoleIds??[]).slice(0,25),roles=(await Promise.all(ids.map(id=>g.roles.fetch(id).catch(()=>null)))).filter((r):r is NonNullable<typeof r>=>Boolean(r&&!r.managed&&r.editable));if(!roles.length){await reply(i,"No assignable self-service roles configured.");return true;}const rows:ActionRowBuilder<ButtonBuilder>[]=[];for(let n=0;n<roles.length;n+=5){const row=new ActionRowBuilder<ButtonBuilder>();for(const role of roles.slice(n,n+5))row.addComponents(new ButtonBuilder().setCustomId("self-role:"+role.id).setLabel(role.name.slice(0,80)).setStyle(ButtonStyle.Secondary));rows.push(row);}if(!("send" in channel)){await reply(i,"Channel cannot receive messages.");return true;}await channel.send({content:v(i,"title")||"Choose your server roles",components:rows,allowedMentions:{parse:[]}});await audit(db,g.id,uid,"SELF_ROLE_PANEL_POSTED",{channelId:channel.id,roleCount:roles.length});await reply(i,"Self-role panel posted.");return true;}
   if(action==="duty-panel"){const channel=await g.channels.fetch(v(i,"channel")).catch(()=>null),onRole=await g.roles.fetch(v(i,"onRole")).catch(()=>null),offRole=await g.roles.fetch(v(i,"offRole")).catch(()=>null);if(!channel||channel.type!==ChannelType.GuildText||!onRole||!offRole||onRole.id===offRole.id){await reply(i,"Choose a text channel and two different valid roles.");return true;}const row=new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId("moderator-duty:on:"+onRole.id+":"+offRole.id).setLabel("Go On Duty").setStyle(ButtonStyle.Success),new ButtonBuilder().setCustomId("moderator-duty:off:"+onRole.id+":"+offRole.id).setLabel("Go Off Duty").setStyle(ButtonStyle.Secondary));await channel.send({content:"**Moderator Duty Status**\nUse the buttons to update your staff duty status.",components:[row],allowedMentions:{parse:[]}});await audit(db,g.id,uid,"MODERATOR_DUTY_PANEL_POSTED",{channelId:channel.id,onRoleId:onRole.id,offRoleId:offRole.id});await reply(i,"Moderator duty panel posted.");return true;}
   if(action==="tempvoice-config"){const lobby=await g.channels.fetch(v(i,"lobby")).catch(()=>null),categoryId=v(i,"category"),category=categoryId?await g.channels.fetch(categoryId).catch(()=>null):null;if(!lobby||lobby.type!==ChannelType.GuildVoice||(categoryId&&(!category||category.type!==ChannelType.GuildCategory))){await reply(i,"Choose a valid voice lobby and optional category.");return true;}await db.guildSettings.upsert({where:{guildId:g.id},create:{guildId:g.id,tempVoiceLobbyId:lobby.id,tempVoiceCategoryId:category?.id??null},update:{tempVoiceLobbyId:lobby.id,tempVoiceCategoryId:category?.id??null}});await audit(db,g.id,uid,"TEMP_VOICE_CONFIGURED",{lobbyId:lobby.id,categoryId:category?.id??null});await reply(i,"Temporary voice rooms configured.");return true;}
   if(action==="tempvoice-disable"){if(v(i,"confirm")!=="DISABLE"){await reply(i,"Confirmation failed; no changes made.");return true;}await db.guildSettings.upsert({where:{guildId:g.id},create:{guildId:g.id},update:{tempVoiceLobbyId:null,tempVoiceCategoryId:null}});await audit(db,g.id,uid,"TEMP_VOICE_DISABLED",{});await reply(i,"Temporary voice room creation disabled.");return true;}
   if(action==="automod-config"){const values={antiSpam:v(i,"antiSpam").toUpperCase(),repeatMessage:v(i,"repeat").toUpperCase(),mentionSpam:v(i,"mentions").toUpperCase(),antiRaid:v(i,"raid").toUpperCase(),blockLinks:v(i,"links").toUpperCase()};if(Object.values(values).some(x=>!["YES","NO"].includes(x))){await reply(i,"Use YES or NO for every filter.");return true;}const s=await db.guildSettings.findUnique({where:{guildId:g.id}}),cfg=(s?.automod??{}) as Record<string,unknown>,next={...cfg,antiSpam:values.antiSpam==="YES",repeatMessage:values.repeatMessage==="YES",mentionSpam:values.mentionSpam==="YES",antiRaid:values.antiRaid==="YES",blockLinks:values.blockLinks==="YES"};await db.guildSettings.upsert({where:{guildId:g.id},create:{guildId:g.id,automod:next as Prisma.InputJsonObject},update:{automod:next as Prisma.InputJsonObject}});await audit(db,g.id,uid,"AUTOMOD_FILTERS_UPDATED",next);await reply(i,"Individual AutoMod filter settings saved.");return true;}
   if(action==="automod-on"||action==="automod-off"){
    if(v(i,"confirm")!==(action==="automod-on"?"ENABLE":"DISABLE")){await reply(i,"Confirmation failed; settings unchanged.");return true;}
    if(!member.permissions.has(PermissionFlagsBits.ManageGuild)){await reply(i,"Manage Server permission required.");return true;}
    const s=await db.guildSettings.findUnique({where:{guildId:g.id}}),cfg=(s?.automod??{}) as Record<string,unknown>,enabled=action==="automod-on",next={...cfg,enabled};
    await db.guildSettings.upsert({where:{guildId:g.id},create:{guildId:g.id,automod:next as Prisma.InputJsonObject},update:{automod:next as Prisma.InputJsonObject}});await audit(db,g.id,uid,"AUTOMOD_SETTINGS_UPDATED",{enabled});await reply(i,"AutoMod "+(enabled?"enabled":"disabled")+".");return true;
   }
   if(action==="word-add"||action==="word-remove"){
    if(!member.permissions.has(PermissionFlagsBits.ManageGuild)){await reply(i,"Manage Server permission required.");return true;}
    const word=v(i,"word").normalize("NFKC").toLowerCase().replace(/\s+/g," ");if(!/^[\p{L}\p{N} ]+$/u.test(word)||word.length>80){await reply(i,"Use letters/numbers/spaces only, max 80.");return true;}
    if(action==="word-add")await db.badWord.create({data:{guildId:g.id,word,language:"custom",createdBy:uid}});else{const r=await db.badWord.deleteMany({where:{guildId:g.id,word}});if(!r.count){await reply(i,"Custom word not found; built-in terms cannot be removed.");return true;}}
    await audit(db,g.id,uid,action==="word-add"?"BADWORD_ADDED":"BADWORD_REMOVED",{word});await reply(i,action==="word-add"?"Blocked word added.":"Custom blocked word removed.");return true;
   }
   await reply(i,"This action is not available yet.");return true;
  }catch(error){console.error("Noise control centre action failed",action,error);if(!i.replied)await reply(i,"Action failed. Check bot permissions and try again.").catch(()=>undefined);return true;}
 }
 return false;
}

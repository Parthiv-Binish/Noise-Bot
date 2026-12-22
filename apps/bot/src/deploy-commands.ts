import "dotenv/config";
import { REST, Routes } from "discord.js";
import { commandDefinitions } from "./commands.js";
const {DISCORD_TOKEN:token,DISCORD_CLIENT_ID:clientId,DISCORD_GUILD_ID:guildId}=process.env;
if(!token||!clientId) throw new Error("DISCORD_TOKEN and DISCORD_CLIENT_ID are required");
const rest=new REST({version:"10"}).setToken(token);
if(guildId){await rest.put(Routes.applicationGuildCommands(clientId,guildId),{body:commandDefinitions});console.log("Guild commands registered");}
else{await rest.put(Routes.applicationCommands(clientId),{body:commandDefinitions});console.log("Global commands registered; propagation can take time");}
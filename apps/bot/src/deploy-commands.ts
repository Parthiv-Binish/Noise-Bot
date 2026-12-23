import "dotenv/config";
import { REST, Routes } from "discord.js";
import { commandDefinitions } from "./commands.js";

const token = process.env.DISCORD_TOKEN;
if (!token) throw new Error("DISCORD_TOKEN is missing. Add the bot token to the Render service environment.");

const tokenPrefix = token.split(".")[0];
const derivedClientId = tokenPrefix ? Buffer.from(tokenPrefix, "base64").toString("utf8") : "";
const clientId = process.env.DISCORD_CLIENT_ID || derivedClientId;
const guildId = process.env.DISCORD_GUILD_ID;

if (!/^\d{17,20}$/.test(clientId)) {
  throw new Error("DISCORD_CLIENT_ID is missing or invalid. Add the Discord Application ID to the Render service environment.");
}

const rest = new REST({ version: "10" }).setToken(token);
if (guildId) {
  await rest.put(Routes.applicationGuildCommands(clientId, guildId), { body: commandDefinitions });
  console.log("Guild commands registered");
} else {
  await rest.put(Routes.applicationCommands(clientId), { body: commandDefinitions });
  console.log("Global commands registered; propagation can take time");
}

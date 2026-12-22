import type { VercelRequest, VercelResponse } from "@vercel/node";
import { discordConfig, handleMethod, requireDashboardAccess } from "../../lib/server/auth";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!handleMethod(req, res, "GET")) return;
  try {
    const access = await requireDashboardAccess(req, res);
    if (!access) return;
    const config = discordConfig();
    const [channelsResponse, rolesResponse] = await Promise.all([
      fetch(`https://discord.com/api/v10/guilds/${config.guildId}/channels`, { headers: { Authorization: `Bot ${config.botToken}` } }),
      fetch(`https://discord.com/api/v10/guilds/${config.guildId}/roles`, { headers: { Authorization: `Bot ${config.botToken}` } })
    ]);
    if (!channelsResponse.ok || !rolesResponse.ok) return res.status(502).json({ error: "Discord server data is temporarily unavailable." });
    const channels = await channelsResponse.json() as any[];
    const roles = await rolesResponse.json() as any[];
    return res.status(200).json({
      guild: {
        id: access.guild.id,
        name: access.guild.name,
        icon: access.guild.icon,
        memberCount: access.guild.approximate_member_count ?? null,
        presenceCount: access.guild.approximate_presence_count ?? null,
        channelCount: channels.length,
        roleCount: roles.length,
        verificationLevel: access.guild.verification_level
      },
      channels: channels.map(({ id, name, type, parent_id }) => ({ id, name, type, parentId: parent_id })),
      roles: roles.map(({ id, name, color, position, permissions }) => ({ id, name, color, position, permissions }))
    });
  } catch (error) {
    console.error("Guild overview failed", error);
    return res.status(503).json({ error: "Unable to load Discord server data." });
  }
}

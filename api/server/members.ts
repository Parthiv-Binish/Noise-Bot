import type { VercelRequest, VercelResponse } from "@vercel/node";
import { discordConfig, handleMethod, requireDashboardAccess } from "../../lib/server/auth";

const ID = /^\d{17,20}$/;

function fail(res: VercelResponse, status: number, error: string) {
  return res.status(status).json({ error });
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!handleMethod(req, res, "GET")) return;
  try {
    const access = await requireDashboardAccess(req, res);
    if (!access) return;

    const query = typeof req.query.query === "string" ? req.query.query.trim().toLowerCase() : "";
    const roleId = typeof req.query.roleId === "string" && ID.test(req.query.roleId) ? req.query.roleId : "";
    const after = typeof req.query.after === "string" && ID.test(req.query.after) ? req.query.after : "";
    const limit = Math.min(100, Math.max(10, Number(req.query.limit) || 50));
    const config = discordConfig();
    const params = new URLSearchParams({ limit: "1000" });
    if (after) params.set("after", after);
    const response = await fetch(`https://discord.com/api/v10/guilds/${access.guildId}/members?${params}`, {
      headers: { Authorization: `Bot ${config.botToken}` }
    });

    if (!response.ok) {
      if (response.status === 403) return fail(res, 403, "Discord denied the member directory. Enable the Server Members Intent in the Developer Portal and grant the bot access.");
      return fail(res, 502, "Discord could not return the member directory. Check the bot connection and Server Members Intent.");
    }

    const rows = await response.json() as any[];
    const members = rows
      .filter((member) => {
        const user = member.user ?? {};
        const displayName = String(member.nick || user.global_name || user.username || "").toLowerCase();
        const username = String(user.username || "").toLowerCase();
        return (!query || displayName.includes(query) || username.includes(query) || String(user.id || "").includes(query))
          && (!roleId || (member.roles ?? []).includes(roleId));
      })
      .slice(0, limit)
      .map((member) => {
        const user = member.user ?? {};
        const avatar = user.avatar
          ? `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.png?size=128`
          : `https://cdn.discordapp.com/embed/avatars/${Number(user.discriminator || 0) % 5}.png`;
        const guildAvatar = member.avatar
          ? `https://cdn.discordapp.com/guilds/${access.guildId}/users/${user.id}/avatars/${member.avatar}.png?size=128`
          : null;
        return {
          id: user.id,
          username: user.username,
          displayName: member.nick || user.global_name || user.username,
          globalName: user.global_name ?? null,
          avatar: guildAvatar || avatar,
          bot: user.bot === true,
          roles: member.roles ?? [],
          joinedAt: member.joined_at ?? null,
          communicationDisabledUntil: member.communication_disabled_until ?? null
        };
      });

    const nextAfter = rows.length === 1000 ? rows[rows.length - 1]?.user?.id ?? null : null;
    return res.status(200).json({ members, nextAfter, fetched: rows.length, hasMore: Boolean(nextAfter) });
  } catch (error) {
    console.error("Member directory failed", error);
    return fail(res, 503, "The member directory is temporarily unavailable.");
  }
}

import type { VercelRequest, VercelResponse } from "@vercel/node";
import { neon } from "@neondatabase/serverless";
import { discordConfig, handleMethod, requireDashboardAccess, sameOrigin } from "../lib/server/auth";

const PERMISSIONS = {
  MODERATE_MEMBERS: 1n << 40n,
  KICK_MEMBERS: 1n << 1n,
  BAN_MEMBERS: 1n << 2n,
  ADMINISTRATOR: 1n << 3n
};

function permissionsFor(member: any, roles: any[], guildId: string): bigint {
  const ids = new Set<string>(member.roles ?? []);
  return roles
    .filter((role) => role.id === guildId || ids.has(role.id))
    .reduce((value, role) => value | BigInt(role.permissions), 0n);
}

function highestRolePosition(member: any, roles: any[]): number {
  const ids = new Set<string>(member.roles ?? []);
  return Math.max(0, ...roles.filter((role) => ids.has(role.id)).map((role) => Number(role.position) || 0));
}

async function discordRequest(path: string, token: string, method: string, reason: string, body?: unknown) {
  return fetch(`https://discord.com/api/v10${path}`, {
    method,
    headers: {
      Authorization: `Bot ${token}`,
      "X-Audit-Log-Reason": encodeURIComponent(reason),
      ...(body ? { "Content-Type": "application/json" } : {})
    },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
}

async function logToModChannel(guildId: string, actorId: string, action: string, details: string, targetId?: string) {
  try {
    const config = discordConfig();
    const response = await fetch(`https://discord.com/api/v10/guilds/${guildId}/channels`, { headers: { Authorization: `Bot ${config.botToken}` } });
    if (!response.ok) throw new Error("Could not fetch server channels.");
    const channels = await response.json() as any[];
    const normalize = (value: string) => value.normalize("NFKC").toLowerCase().replace(/[\uFE0E\uFE0F]/g, "").replace(/[^a-z0-9]+/g, "");
    const expected = normalize("🛠〢ᴍᴏᴅꜱ-logs");
    const channel = channels.find((item) => (item.type === 0 || item.type === 5) && (
      normalize(String(item.name ?? "")) === expected ||
      (normalize(String(item.name ?? "")).includes("mods") && normalize(String(item.name ?? "")).includes("logs")) ||
      (normalize(String(item.name ?? "")).includes("mod") && normalize(String(item.name ?? "")).includes("logs"))
    ));
    if (!channel) throw new Error("Moderation log channel not found.");
    const embed = { color: 0x5865F2, title: "Noise Bot · " + action.replaceAll("_", " "), description: details.slice(0, 4000),
      fields: [{ name: "Performed by", value: "<@!" + actorId + ">", inline: true }, ...(targetId ? [{ name: "Target", value: "<@!" + targetId + ">", inline: true }] : [])],
      timestamp: new Date().toISOString() };
    const sent = await fetch(`https://discord.com/api/v10/channels/${channel.id}/messages`, {
      method: "POST", headers: { Authorization: `Bot ${config.botToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ embeds: [embed], allowed_mentions: { parse: [] } })
    });
    if (!sent.ok) throw new Error("Discord rejected the log message.");
  } catch (error) { console.error("Dashboard moderation log delivery failed", action, error); }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!handleMethod(req, res, "POST")) return;
  if (!sameOrigin(req)) return res.status(403).json({ error: "Cross-origin request blocked." });

  try {
    const access = await requireDashboardAccess(req, res);
    if (!access) return;

    const body = typeof req.body === "object" && req.body ? req.body as Record<string, unknown> : {};
    const targetId = typeof body.targetId === "string" ? body.targetId.trim() : "";
    const action = typeof body.action === "string" ? body.action : "";
    const reason = typeof body.reason === "string" ? body.reason.trim() : "";
    const minutes = Number(body.minutes ?? 60);

    if (!/^\d{17,20}$/.test(targetId)) return res.status(400).json({ error: "Enter a valid Discord user ID." });
    if (!["warn", "timeout", "kick", "ban", "untimeout", "unban"].includes(action)) return res.status(400).json({ error: "Unsupported moderation action." });
    if (!reason || reason.length > 500) return res.status(400).json({ error: "A reason is required (maximum 500 characters)." });
    if (action === "timeout" && (!Number.isInteger(minutes) || minutes < 1 || minutes > 40320)) {
      return res.status(400).json({ error: "Timeout duration must be between 1 and 40,320 minutes." });
    }
    if (targetId === access.session.userId) return res.status(400).json({ error: "You cannot moderate yourself." });

    const config = discordConfig();
    const actorIsOwner = access.guild.owner_id === access.session.userId;
    const actorPermissions = permissionsFor(access.member, access.roles, access.guildId);
    const administrator = actorIsOwner || (actorPermissions & PERMISSIONS.ADMINISTRATOR) !== 0n;
    const requiredPermission = action === "kick"
      ? PERMISSIONS.KICK_MEMBERS
      : (action === "ban" || action === "unban") ? PERMISSIONS.BAN_MEMBERS : PERMISSIONS.MODERATE_MEMBERS;
    if (!administrator && (actorPermissions & requiredPermission) !== requiredPermission) {
      return res.status(403).json({ error: "Your Discord role does not have permission for this action." });
    }

    let target: any = null;
    if (action === "unban") {
      const banResponse = await fetch(`https://discord.com/api/v10/guilds/${access.guildId}/bans/${targetId}`, { headers: { Authorization: `Bot ${config.botToken}` } });
      if (banResponse.status === 404) return res.status(404).json({ error: "That user is not currently banned." });
      if (!banResponse.ok) return res.status(502).json({ error: "Discord could not verify the ban." });
      target = await banResponse.json();
    } else {
      const targetResponse = await fetch(`https://discord.com/api/v10/guilds/${access.guildId}/members/${targetId}`, { headers: { Authorization: `Bot ${config.botToken}` } });
      if (targetResponse.status === 404) return res.status(404).json({ error: "That user is not a member of this server." });
      if (!targetResponse.ok) return res.status(502).json({ error: "Discord could not verify the target member." });
      target = await targetResponse.json() as any;
      if (target.user?.bot) return res.status(400).json({ error: "This dashboard action is limited to human members." });
      if (targetId === access.guild.owner_id) return res.status(403).json({ error: "The server owner cannot be moderated." });
      if (!actorIsOwner && highestRolePosition(target, access.roles) >= highestRolePosition(access.member, access.roles)) return res.status(403).json({ error: "Your highest role must be above the target member's highest role." });
    }

    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) return res.status(503).json({ error: "The moderation database is not configured." });
    const sql = neon(databaseUrl);
    await sql`SELECT 1`;

    if (action === "untimeout") {
      if (!target.communication_disabled_until || new Date(target.communication_disabled_until).getTime() <= Date.now()) return res.status(409).json({ error: "This member does not currently have an active timeout." });
      const response = await discordRequest(`/guilds/${access.guildId}/members/${targetId}`, config.botToken, "PATCH", reason, { communication_disabled_until: null });
      if (!response.ok) return res.status(response.status === 403 ? 403 : 502).json({ error: response.status === 403 ? "The bot cannot remove this timeout. Check its role and Moderate Members permission." : "Discord rejected the untimeout action." });
    } else if (action === "unban") {
      const response = await discordRequest(`/guilds/${access.guildId}/bans/${targetId}`, config.botToken, "DELETE", reason);
      if (!response.ok) return res.status(response.status === 403 ? 403 : 502).json({ error: response.status === 403 ? "The bot cannot unban this user. Check its Ban Members permission." : "Discord rejected the unban action." });
    } else if (action === "timeout") {
      const until = new Date(Date.now() + minutes * 60_000).toISOString();
      const response = await discordRequest(
        `/guilds/${access.guildId}/members/${targetId}`,
        config.botToken,
        "PATCH",
        reason,
        { communication_disabled_until: until }
      );
      if (!response.ok) return res.status(response.status === 403 ? 403 : 502).json({ error: response.status === 403 ? "The bot cannot timeout this member. Check its role and Moderate Members permission." : "Discord rejected the timeout action." });
    } else if (action === "kick") {
      const response = await discordRequest(`/guilds/${access.guildId}/members/${targetId}`, config.botToken, "DELETE", reason);
      if (!response.ok) return res.status(response.status === 403 ? 403 : 502).json({ error: response.status === 403 ? "The bot cannot kick this member. Check its role and Kick Members permission." : "Discord rejected the kick action." });
    } else if (action === "ban") {
      const response = await discordRequest(`/guilds/${access.guildId}/bans/${targetId}`, config.botToken, "PUT", reason, { delete_message_seconds: 0 });
      if (!response.ok) return res.status(response.status === 403 ? 403 : 502).json({ error: response.status === 403 ? "The bot cannot ban this member. Check its role and Ban Members permission." : "Discord rejected the ban action." });
    }

    const type = action.toUpperCase();
    const metadata = JSON.stringify({ source: "dashboard", ...(action === "timeout" ? { minutes } : {}) });
    const rows = await sql`INSERT INTO "ModerationCase" ("id", "guildId", "targetId", "moderatorId", "type", "reason", "metadata")
      VALUES (${crypto.randomUUID()}, ${access.guildId}, ${targetId}, ${access.session.userId}, ${type}, ${reason}, ${metadata}::jsonb)
      RETURNING "caseNumber"`;
    await sql`INSERT INTO "AuditEvent" ("id", "guildId", "actorId", "action", "targetId", "metadata")
      VALUES (${crypto.randomUUID()}, ${access.guildId}, ${access.session.userId}, ${type}, ${targetId}, ${metadata}::jsonb)`;
    await logToModChannel(access.guildId, access.session.userId, "DASHBOARD_" + type, "Dashboard moderation action **" + type + "** completed. Reason: " + reason + (action === "timeout" ? " · Duration: " + minutes + " minutes." : "."), targetId);

    return res.status(200).json({ success: true, action: type, caseNumber: rows[0]?.caseNumber ?? null });
  } catch (error) {
    console.error("Dashboard moderation action failed", error);
    return res.status(503).json({ error: "The moderation action could not be completed. Check the bot, database and permissions." });
  }
}

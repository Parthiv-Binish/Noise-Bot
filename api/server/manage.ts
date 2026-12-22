import type { VercelRequest, VercelResponse } from "@vercel/node";
import { discordConfig, handleMethod, requireDashboardAccess, sameOrigin } from "../../lib/server/auth";

const PERMISSIONS = {
  MANAGE_CHANNELS: 1n << 4n,
  MANAGE_ROLES: 1n << 28n,
  MANAGE_MESSAGES: 1n << 13n,
  ADMINISTRATOR: 1n << 3n
};

function permissionsFor(member: any, roles: any[], guildId: string): bigint {
  const ids = new Set<string>(member.roles ?? []);
  return roles.filter((role) => role.id === guildId || ids.has(role.id))
    .reduce((value, role) => value | BigInt(role.permissions), 0n);
}

async function discord(path: string, token: string, method: string, body?: unknown) {
  return fetch(`https://discord.com/api/v10${path}`, {
    method,
    headers: { Authorization: `Bot ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
}

async function logToModChannel(guildId: string, actorId: string, action: string, details: string, targetId?: string) {
  try {
    const config = discordConfig();
    const response = await discord(`/guilds/${guildId}/channels`, config.botToken, "GET");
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
    const sent = await discord(`/channels/${channel.id}/messages`, config.botToken, "POST", { embeds: [embed], allowed_mentions: { parse: [] } });
    if (!sent.ok) throw new Error("Discord rejected the log message.");
  } catch (error) { console.error("Dashboard action log delivery failed", action, error); }
}

function fail(res: VercelResponse, status: number, message: string) {
  return res.status(status).json({ error: message });
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!handleMethod(req, res, "POST")) return;
  if (!sameOrigin(req)) return fail(res, 403, "Cross-origin request blocked.");
  try {
    const access = await requireDashboardAccess(req, res);
    if (!access) return;
    const config = discordConfig();
    const body = typeof req.body === "object" && req.body ? req.body as Record<string, unknown> : {};
    const action = typeof body.action === "string" ? body.action : "";
    const actorPermissions = permissionsFor(access.member, access.roles, access.guildId);
    const owner = access.guild.owner_id === access.session.userId;
    const can = (permission: bigint) => owner || (actorPermissions & PERMISSIONS.ADMINISTRATOR) !== 0n || (actorPermissions & permission) === permission;
    const id = (value: unknown) => typeof value === "string" && /^\d{17,20}$/.test(value) ? value : "";

    if (action === "send-message" || action === "publish-announcement") {
      if (!can(PERMISSIONS.MANAGE_CHANNELS)) return fail(res, 403, "Manage Channels permission is required to publish from the dashboard.");
      const channelId = id(body.channelId);
      const content = typeof body.content === "string" ? body.content.trim() : "";
      if (!channelId || !content || content.length > 2000) return fail(res, 400, "Select a channel and enter a message (1–2,000 characters).");
      const sent = await discord(`/channels/${channelId}/messages`, config.botToken, "POST", { content, allowed_mentions: { parse: [] } });
      if (!sent.ok) return fail(res, sent.status === 403 ? 403 : 502, "Discord could not send this message. Check the bot's channel permissions.");
      const message = await sent.json() as { id: string; channel_id: string };
      if (action === "publish-announcement") {
        const published = await discord(`/channels/${channelId}/messages/${message.id}/crosspost`, config.botToken, "POST");
        if (!published.ok) return fail(res, 502, "Message was sent, but Discord could not publish it. Confirm this is an announcement channel.");
      }
      await logToModChannel(access.guildId, access.session.userId, action === "publish-announcement" ? "DASHBOARD_ANNOUNCEMENT_PUBLISHED" : "DASHBOARD_MESSAGE_SENT", "Published message " + message.id + " in <#" + channelId + ">.");
      return res.status(200).json({ success: true, messageId: message.id, channelId, action });
    }

    if (action === "create-role") {
      if (!can(PERMISSIONS.MANAGE_ROLES)) return fail(res, 403, "Manage Roles permission is required.");
      const name = typeof body.name === "string" ? body.name.trim() : "";
      if (!name || name.length > 100) return fail(res, 400, "Role name must contain 1–100 characters.");
      const color = Number(body.color ?? 0);
      if (!Number.isInteger(color) || color < 0 || color > 0xffffff) return fail(res, 400, "Invalid role color.");
      const created = await discord(`/guilds/${access.guildId}/roles`, config.botToken, "POST", {
        name, color, hoist: body.hoist === true, mentionable: body.mentionable === true, permissions: "0"
      });
      if (!created.ok) return fail(res, created.status === 403 ? 403 : 502, "Discord could not create the role. Check the bot's Manage Roles permission and role position.");
      const role = await created.json() as { id: string; name: string };
      await logToModChannel(access.guildId, access.session.userId, "DASHBOARD_ROLE_CREATED", "Created role **" + role.name + "** (" + role.id + ").");
      return res.status(200).json({ success: true, role });
    }

    if (action === "assign-role" || action === "remove-role") {
      if (!can(PERMISSIONS.MANAGE_ROLES)) return fail(res, 403, "Manage Roles permission is required.");
      const userId = id(body.userId);
      const roleId = id(body.roleId);
      if (!userId || !roleId || roleId === access.guildId) return fail(res, 400, "Valid member and non-everyone role IDs are required.");
      const result = await discord(`/guilds/${access.guildId}/members/${userId}/roles/${roleId}`, config.botToken, action === "assign-role" ? "PUT" : "DELETE");
      if (!result.ok) return fail(res, result.status === 403 ? 403 : result.status === 404 ? 404 : 502, "Discord rejected the role change. Check member, bot permissions and role hierarchy.");
      await logToModChannel(access.guildId, access.session.userId, action === "assign-role" ? "DASHBOARD_ROLE_ASSIGNED" : "DASHBOARD_ROLE_REMOVED", (action === "assign-role" ? "Assigned role " : "Removed role ") + roleId + " " + (action === "assign-role" ? "to " : "from ") + "<@" + userId + ">.", userId);
      return res.status(200).json({ success: true, action, userId, roleId });
    }

    if (action === "create-channel") {
      if (!can(PERMISSIONS.MANAGE_CHANNELS)) return fail(res, 403, "Manage Channels permission is required.");
      const name = typeof body.name === "string" ? body.name.trim().toLowerCase().replace(/[^a-z0-9-_]/g, "-").replace(/-+/g, "-").slice(0, 100) : "";
      const kind = body.kind === "voice" ? 2 : body.kind === "announcement" ? 5 : body.kind === "category" ? 4 : 0;
      if (!name) return fail(res, 400, "Enter a valid channel name.");
      const parentId = body.parentId ? id(body.parentId) : undefined;
      const channelBody: Record<string, unknown> = { name, type: kind };
      if (parentId) channelBody.parent_id = parentId;
      if (kind === 2) {
        const userLimit = Number(body.userLimit ?? 0);
        if (!Number.isInteger(userLimit) || userLimit < 0 || userLimit > 99) return fail(res, 400, "Voice user limit must be between 0 and 99.");
        channelBody.user_limit = userLimit;
        channelBody.bitrate = 64000;
      }
      const created = await discord(`/guilds/${access.guildId}/channels`, config.botToken, "POST", channelBody);
      if (!created.ok) return fail(res, created.status === 403 ? 403 : 502, "Discord could not create the channel. Check the bot's Manage Channels permission.");
      const channel = await created.json() as { id: string; name: string; type: number };
      await logToModChannel(access.guildId, access.session.userId, "DASHBOARD_CHANNEL_CREATED", "Created channel **" + channel.name + "** (" + channel.id + "), type " + kind + ".");
      return res.status(200).json({ success: true, channel });
    }

    if (action === "delete-channel") {
      if (!can(PERMISSIONS.MANAGE_CHANNELS)) return fail(res, 403, "Manage Channels permission is required.");
      const channelId = id(body.channelId);
      if (!channelId) return fail(res, 400, "Select a valid channel.");
      const deleted = await discord(`/channels/${channelId}`, config.botToken, "DELETE");
      if (!deleted.ok) return fail(res, deleted.status === 403 ? 403 : 502, "Discord could not delete this channel.");
      await logToModChannel(access.guildId, access.session.userId, "DASHBOARD_CHANNEL_DELETED", "Deleted channel ID " + channelId + ".");
      return res.status(200).json({ success: true, channelId });
    }

    return fail(res, 400, "Unsupported server-management action.");
  } catch (error) {
    console.error("Server management action failed", error);
    return fail(res, 503, "The action could not be completed. Check Discord connectivity and bot permissions.");
  }
}

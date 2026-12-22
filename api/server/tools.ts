import type { VercelRequest, VercelResponse } from "@vercel/node";
import { neon } from "@neondatabase/serverless";
import { discordConfig, handleMethod, requireDashboardAccess, sameOrigin } from "../../lib/server/auth";

const ID = /^\d{17,20}$/;
const sqlClient = () => {
  if (!process.env.DATABASE_URL) throw new Error("Database is not configured.");
  return neon(process.env.DATABASE_URL);
};
function fail(res: VercelResponse, status: number, error: string) { return res.status(status).json({ error }); }
function can(access: any, permission: bigint) {
  if (access.guild.owner_id === access.session.userId) return true;
  const ids = new Set<string>(access.member.roles ?? []);
  const value = access.roles.filter((r: any) => r.id === access.guildId || ids.has(r.id))
    .reduce((n: bigint, r: any) => n | BigInt(r.permissions), 0n);
  return (value & 8n) === 8n || (value & permission) === permission;
}

function highestRolePosition(member: any, roles: any[]) {
  const ids = new Set<string>(member.roles ?? []);
  return roles.filter((role) => ids.has(role.id)).reduce((highest, role) => Math.max(highest, Number(role.position) || 0), 0);
}

async function discord(path: string, token: string, method = "GET", body?: unknown) {
  return fetch("https://discord.com/api/v10" + path, {
    method, headers: { Authorization: "Bot " + token, ...(body ? { "Content-Type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
}

async function logToModChannel(guildId: string, actorId: string, action: string, details: string, targetId?: string) {
  try {
    const config = discordConfig();
    const response = await discord(`/guilds/${guildId}/channels`, config.botToken);
    if (!response.ok) throw new Error("Could not fetch server channels for action logging.");
    const channels = await response.json() as any[];
    const normalize = (value: string) => value.normalize("NFKC").toLowerCase().replace(/[\uFE0E\uFE0F]/g, "").replace(/[^a-z0-9]+/g, "");
    const expected = normalize("🛠〢ᴍᴏᴅꜱ-logs");
    const channel = channels.find((item) => (item.type === 0 || item.type === 5) && (
      normalize(String(item.name ?? "")) === expected ||
      (normalize(String(item.name ?? "")).includes("mods") && normalize(String(item.name ?? "")).includes("logs")) ||
      (normalize(String(item.name ?? "")).includes("mod") && normalize(String(item.name ?? "")).includes("logs"))
    ));
    if (!channel) throw new Error("Moderation log channel was not found.");
    const embed = {
      color: 0x5865F2,
      title: "Noise Bot · " + action.replaceAll("_", " "),
      description: details.slice(0, 4000),
      fields: [
        { name: "Performed by", value: "<@!" + actorId + ">", inline: true },
        ...(targetId ? [{ name: "Target", value: "<@!" + targetId + ">", inline: true }] : [])
      ],
      timestamp: new Date().toISOString()
    };
    const sent = await discord(`/channels/${channel.id}/messages`, config.botToken, "POST", { embeds: [embed], allowed_mentions: { parse: [] } });
    if (!sent.ok) throw new Error("Discord rejected the moderation log message.");
  } catch (error) {
    console.error("Dashboard action log delivery failed", action, error);
  }
}
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "GET" && req.method !== "POST") return res.status(405).json({ error: "Method not allowed." });
  if (req.method === "POST" && !sameOrigin(req)) return fail(res, 403, "Cross-origin request blocked.");
  try {
    const access = await requireDashboardAccess(req, res);
    if (!access) return;
    const db = sqlClient();
    if (req.method === "GET") {
      const [settings, schedules] = await Promise.all([
        db`SELECT "automod", "tempVoiceLobbyId", "tempVoiceCategoryId", "selfRoleIds" FROM "GuildSettings" WHERE "guildId" = ${access.guildId} LIMIT 1`,
        db`SELECT id, "channelId", content, "sendAt", "repeatEveryMinutes", "createdAt" FROM "ScheduledMessage" WHERE "guildId" = ${access.guildId} AND "sentAt" IS NULL ORDER BY "sendAt" ASC LIMIT 50`
      ]);
      return res.status(200).json({ settings: settings[0] ?? { automod: { enabled: false, bannedWords: [], blockLinks: false, antiSpam: false, maxMessages: 5, windowSeconds: 5 }, tempVoiceLobbyId: null, tempVoiceCategoryId: null, selfRoleIds: [] }, schedules });
    }
    const body = (req.body && typeof req.body === "object" ? req.body : {}) as Record<string, any>;
    const config = discordConfig();
    if (body.action === "save-settings") {
      if (!can(access, 32n)) return fail(res, 403, "Manage Server permission is required.");
      const automod = body.automod && typeof body.automod === "object" ? body.automod : {};
      const bannedWords = Array.isArray(automod.bannedWords) ? automod.bannedWords.map((v: unknown) => String(v).trim().toLowerCase()).filter(Boolean).slice(0, 100) : [];
      const safeAutomod = {
        enabled: automod.enabled === true, bannedWords,
        blockLinks: automod.blockLinks === true, antiSpam: automod.antiSpam === true,
        repeatMessage: automod.repeatMessage === true, maxRepeats: Math.min(5, Math.max(2, Number(automod.maxRepeats) || 3)),
        maxMessages: Math.min(15, Math.max(2, Number(automod.maxMessages) || 5)),
        windowSeconds: Math.min(30, Math.max(2, Number(automod.windowSeconds) || 5)),
        autoRoleId: ID.test(String(automod.autoRoleId ?? "")) ? String(automod.autoRoleId) : "",
        welcomeEnabled: automod.welcomeEnabled === true,
        welcomeRules: typeof automod.welcomeRules === "string" ? automod.welcomeRules.trim().slice(0, 1800) : "",
        mentionSpam: automod.mentionSpam === true,
        antiRaid: automod.antiRaid === true,
        communityDailyEnabled: automod.communityDailyEnabled === true,
        communityChannelId: ID.test(String(automod.communityChannelId ?? "")) ? String(automod.communityChannelId) : "",
        communityMorningTime: /^([01]\d|2[0-3]):[0-5]\d$/.test(String(automod.communityMorningTime ?? "")) ? String(automod.communityMorningTime) : "08:00",
        communityEveningTime: /^([01]\d|2[0-3]):[0-5]\d$/.test(String(automod.communityEveningTime ?? "")) ? String(automod.communityEveningTime) : "19:00"
      };
      const lobby = body.tempVoiceLobbyId ? String(body.tempVoiceLobbyId) : null;
      const category = body.tempVoiceCategoryId ? String(body.tempVoiceCategoryId) : null;
      const requestedSelfRoles = Array.isArray(body.selfRoleIds) ? body.selfRoleIds.map((v: unknown) => String(v)) : [];
      const validRoleIds = new Set(access.roles.filter((r: any) => r.id !== access.guildId && !r.managed).map((r: any) => r.id));
      const selfRoleIds = [...new Set(requestedSelfRoles)].filter((id: string) => ID.test(id) && validRoleIds.has(id)).slice(0, 50);
      if (safeAutomod.autoRoleId && !validRoleIds.has(safeAutomod.autoRoleId)) safeAutomod.autoRoleId = "";
      if ((lobby && !ID.test(lobby)) || (category && !ID.test(category))) return fail(res, 400, "Invalid voice channel or category ID.");
      await db`INSERT INTO "GuildSettings" ("guildId", "automod", "tempVoiceLobbyId", "tempVoiceCategoryId", "selfRoleIds", "updatedAt")
        VALUES (${access.guildId}, ${JSON.stringify(safeAutomod)}::jsonb, ${lobby}, ${category}, ${selfRoleIds}, NOW())
        ON CONFLICT ("guildId") DO UPDATE SET "automod" = EXCLUDED."automod", "tempVoiceLobbyId" = EXCLUDED."tempVoiceLobbyId", "tempVoiceCategoryId" = EXCLUDED."tempVoiceCategoryId", "selfRoleIds" = EXCLUDED."selfRoleIds", "updatedAt" = NOW()`;
      await logToModChannel(access.guildId, access.session.userId, "DASHBOARD_SETTINGS_UPDATED", "Updated AutoMod, temporary voice and self-role settings. AutoMod: " + (safeAutomod.enabled ? "enabled" : "disabled") + "; links: " + (safeAutomod.blockLinks ? "blocked" : "allowed") + "; anti-spam: " + (safeAutomod.antiSpam ? "enabled" : "disabled") + "; repeat filter: " + (safeAutomod.repeatMessage ? "enabled" : "disabled") + ".");
      return res.status(200).json({ success: true });
    }
    if (body.action === "grant-vc-access") {
      if (!can(access, 16n)) return fail(res, 403, "Manage Channels permission is required.");
      const channelId = String(body.channelId ?? "");
      const memberId = String(body.memberId ?? "");
      const minutes = Number(body.minutes ?? 15);
      if (!ID.test(channelId) || !ID.test(memberId) || !Number.isInteger(minutes) || minutes < 1 || minutes > 1440) return fail(res, 400, "Choose a valid voice channel, member and duration from 1 to 1,440 minutes.");
      const [channelResponse, memberResponse] = await Promise.all([
        discord("/channels/" + channelId, config.botToken),
        discord("/guilds/" + access.guildId + "/members/" + memberId, config.botToken)
      ]);
      if (!channelResponse.ok || !memberResponse.ok) return fail(res, 400, "The channel or member could not be found in this server.");
      const channelInfo = await channelResponse.json() as any;
      const memberInfo = await memberResponse.json() as any;
      if (channelInfo.guild_id !== access.guildId || channelInfo.type !== 2 || memberInfo.user?.bot) return fail(res, 400, "Select a voice channel and a human member from this server.");
      const existing = (channelInfo.permission_overwrites ?? []).find((overwrite: any) => overwrite.id === memberId);
      if (existing) return fail(res, 409, "This member already has a channel-specific permission overwrite. Remove or review it before granting temporary access, to avoid changing existing access.");
      const permission = await discord("/channels/" + channelId + "/permissions/" + memberId, config.botToken, "PUT", { type: 1, allow: "1049600", deny: "0" });
      if (!permission.ok) return fail(res, 502, "Discord could not grant access. Check the bot's Manage Channels permission.");
      const expiresAt = Date.now() + minutes * 60_000;
      await db`INSERT INTO "AuditEvent" ("id", "guildId", "actorId", action, "targetId", metadata, "createdAt") VALUES (${crypto.randomUUID()}, ${access.guildId}, ${access.session.userId}, 'VC_ACCESS_ACTIVE', ${memberId}, ${JSON.stringify({ channelId, expiresAt })}::jsonb, NOW())`;
      return res.status(200).json({ success: true, channelId, memberId, expiresAt });
    }
    if (body.action === "schedule") {
      if (!can(access, 32n)) return fail(res, 403, "Manage Server permission is required.");
      const channelId = String(body.channelId ?? "");
      const content = String(body.content ?? "").trim();
      const sendAt = new Date(body.sendAt);
      const repeatEveryMinutes = body.repeatEveryMinutes === null || body.repeatEveryMinutes === undefined || body.repeatEveryMinutes === "" ? null : Number(body.repeatEveryMinutes);
      if (repeatEveryMinutes !== null && ![60, 1440, 10080].includes(repeatEveryMinutes)) return fail(res, 400, "Recurrence must be hourly, daily, or weekly.");
      if (!ID.test(channelId) || !content || content.length > 2000 || !Number.isFinite(sendAt.getTime()) || sendAt.getTime() < Date.now() + 60000 || sendAt.getTime() > Date.now() + 365 * 86400000) return fail(res, 400, "Choose a channel, message and future send time (at least 1 minute, within 1 year).");
      const ch = await discord(`/channels/${channelId}`, config.botToken);
      if (!ch.ok) return fail(res, 400, "The bot cannot access that channel.");
      const channelInfo = await ch.json() as any;
      if (channelInfo.guild_id !== access.guildId || ![0, 5].includes(channelInfo.type)) return fail(res, 400, "Choose a text or announcement channel in this server.");
      await db`INSERT INTO "ScheduledMessage" ("id", "guildId", "channelId", content, "sendAt", "repeatEveryMinutes", "createdBy") VALUES (${crypto.randomUUID()}, ${access.guildId}, ${channelId}, ${content}, ${sendAt.toISOString()}, ${repeatEveryMinutes}, ${access.session.userId})`;
      await logToModChannel(access.guildId, access.session.userId, "DASHBOARD_SCHEDULE_CREATED", "Scheduled a post in <#" + channelId + "> for " + sendAt.toISOString() + ". Repeat interval: " + (repeatEveryMinutes ?? "none") + " minutes.");
      return res.status(200).json({ success: true });
    }
    if (body.action === "cancel-schedule") {
      if (!can(access, 32n)) return fail(res, 403, "Manage Server permission is required.");
      const id = String(body.id ?? "");
      if (!id) return fail(res, 400, "Schedule ID is required.");
      await db`DELETE FROM "ScheduledMessage" WHERE id = ${id} AND "guildId" = ${access.guildId} AND "sentAt" IS NULL`;
      await logToModChannel(access.guildId, access.session.userId, "DASHBOARD_SCHEDULE_CANCELLED", "Cancelled scheduled post ID " + id + ".");
      return res.status(200).json({ success: true });
    }
    if (body.action === "search-members") {
      const query = String(body.query ?? "").trim().toLowerCase();
      if (query.length < 2) return fail(res, 400, "Enter at least 2 characters.");
      const members = await discord(`/guilds/${access.guildId}/members/search?query=${encodeURIComponent(query)}&limit=25`, config.botToken);
      if (!members.ok) return fail(res, 502, "Discord member search failed.");
      const rows = await members.json() as any[];
      return res.status(200).json({ members: rows.map(m => ({ id: m.user.id, username: m.user.username, globalName: m.user.global_name, bot: m.user.bot })) });
    }
    if (body.action === "purge-user") {
      if (!can(access, 8192n)) return fail(res, 403, "Manage Messages permission is required.");
      const userId = String(body.userId ?? "");
      const channelId = body.channelId ? String(body.channelId) : "";
      const after = body.after ? new Date(body.after) : null;
      const beforeDate = body.before ? new Date(body.before) : null;
      const scanLimit = Math.min(5000, Math.max(1, Number(body.scanLimit) || 1000));
      if (!ID.test(userId) || (channelId && !ID.test(channelId)) || (after && !Number.isFinite(after.getTime())) || (beforeDate && !Number.isFinite(beforeDate.getTime())) || (after && beforeDate && after >= beforeDate)) return fail(res, 400, "Check the user ID, channel and date range.");
      const channelsResponse = channelId ? null : await discord(`/guilds/${access.guildId}/channels`, config.botToken);
      const channels = channelId ? [{ id: channelId, type: 0, guild_id: access.guildId }] : channelsResponse?.ok ? await channelsResponse.json() as any[] : [];
      const textChannels = channels.filter((c: any) => (c.type === 0 || c.type === 5) && c.guild_id === access.guildId);
      if (channelId && !textChannels.length) return fail(res, 400, "The selected channel is not a text channel in this server.");
      let scanned = 0, matched = 0, deleted = 0, failed = 0, skipped = 0;
      for (const channel of textChannels) {
        if (scanned >= scanLimit) break;
        let before: string | undefined;
        try {
          while (scanned < scanLimit) {
            const take = Math.min(100, scanLimit - scanned);
            const page = await discord(`/channels/${channel.id}/messages?limit=${take}${before ? "&before="+before : ""}`, config.botToken);
            if (!page.ok) { skipped++; break; }
            const messages = await page.json() as any[];
            if (!messages.length) break;
            scanned += messages.length;
            const matches = messages.filter(m => m.author?.id === userId && (!after || Date.parse(m.timestamp) >= after.getTime()) && (!beforeDate || Date.parse(m.timestamp) < beforeDate.getTime()));
            matched += matches.length;
            for (const m of matches) {
              const age = Date.now() - Date.parse(m.timestamp);
              const response = await discord(`/channels/${channel.id}/messages/${m.id}`, config.botToken, "DELETE");
              if (response.ok || response.status === 404) deleted++; else failed++;
            }
            before = messages[messages.length - 1]?.id;
            if (!before || messages.length < take || (beforeDate && Date.parse(messages[messages.length - 1].timestamp) < beforeDate.getTime())) break;
          }
        } catch { skipped++; }
      }
      await db`INSERT INTO "AuditEvent" ("id", "guildId", "actorId", action, "targetId", metadata) VALUES (${crypto.randomUUID()}, ${access.guildId}, ${access.session.userId}, 'DASHBOARD_PURGE_USER', ${userId}, ${JSON.stringify({ scanned, matched, deleted, failed, skipped, scanLimit })}::jsonb)`;
      await logToModChannel(access.guildId, access.session.userId, "DASHBOARD_PURGE_USER", "Dashboard cleanup for <@" + userId + ">: scanned " + scanned + ", matched " + matched + ", deleted " + deleted + ", failed " + failed + ", skipped channels " + skipped + ".", userId);
      return res.status(200).json({ scanned, matched, deleted, failed, skipped, scanLimitReached: scanned >= scanLimit });
    }

    if (body.action === "message-action") {
      const channelId = String(body.channelId ?? "");
      const messageId = String(body.messageId ?? "");
      const action = String(body.operation ?? "");
      if (!ID.test(channelId) || !ID.test(messageId) || !["delete", "edit"].includes(action)) return fail(res, 400, "Valid channel, message and operation are required.");
      if (action === "delete" && !can(access, 8192n)) return fail(res, 403, "Manage Messages permission is required to delete a message.");
      const channelResponse = await discord(`/channels/${channelId}`, config.botToken);
      if (!channelResponse.ok) return fail(res, 404, "Channel was not found or is inaccessible.");
      const channelInfo = await channelResponse.json() as any;
      if (channelInfo.guild_id !== access.guildId || ![0, 5].includes(channelInfo.type)) return fail(res, 400, "Choose a text channel in this server.");
      const messageResponse = await discord(`/channels/${channelId}/messages/${messageId}`, config.botToken);
      if (!messageResponse.ok) return fail(res, 404, "Message was not found or is inaccessible.");
      const messageInfo = await messageResponse.json() as any;
      if (action === "edit") {
        const content = String(body.content ?? "").trim();
        if (messageInfo.author?.id !== config.clientId) return fail(res, 403, "For safety, the dashboard can edit only messages sent by Noise Bot.");
        if (!content || content.length > 2000) return fail(res, 400, "Message content must contain 1–2,000 characters.");
        const edited = await discord(`/channels/${channelId}/messages/${messageId}`, config.botToken, "PATCH", { content, allowed_mentions: { parse: [] } });
        if (!edited.ok) return fail(res, 502, "Discord rejected the message edit.");
      } else {
        const deleted = await discord(`/channels/${channelId}/messages/${messageId}`, config.botToken, "DELETE");
        if (!deleted.ok) return fail(res, deleted.status === 403 ? 403 : 502, "Discord rejected the message deletion.");
      }
      await db`INSERT INTO "AuditEvent" ("id", "guildId", "actorId", action, "targetId", metadata) VALUES (${crypto.randomUUID()}, ${access.guildId}, ${access.session.userId}, ${action === "delete" ? "DASHBOARD_DELETE_MESSAGE" : "DASHBOARD_EDIT_MESSAGE"}, ${messageInfo.author?.id ?? null}, ${JSON.stringify({ channelId, messageId })}::jsonb)`;
      await logToModChannel(access.guildId, access.session.userId, action === "delete" ? "DASHBOARD_MESSAGE_DELETED" : "DASHBOARD_MESSAGE_EDITED", (action === "delete" ? "Deleted" : "Edited") + " message " + messageId + " in <#" + channelId + ">.", messageInfo.author?.id);
      return res.status(200).json({ success: true, operation: action });
    }
    if (body.action === "bulk-moderate") {
      const action = String(body.operation ?? "");
      const ids = Array.isArray(body.userIds) ? [...new Set(body.userIds.map((v: unknown) => String(v)))].slice(0, 10) : [];
      const reason = String(body.reason ?? "").trim();
      const minutes = Number(body.minutes ?? 60);
      if (!["timeout", "kick", "ban"].includes(action) || !ids.length || ids.some((id: string) => !ID.test(id)) || !reason || reason.length > 500) return fail(res, 400, "Choose 1–10 valid members, an action and a reason.");
      if (action === "timeout" && (!Number.isInteger(minutes) || minutes < 1 || minutes > 40320)) return fail(res, 400, "Timeout must be between 1 and 40,320 minutes.");
      const required = action === "timeout" ? (1n << 40n) : action === "kick" ? 2n : 4n;
      if (!can(access, required)) return fail(res, 403, "Your Discord role does not have permission for this bulk action.");
      const actorPosition = highestRolePosition(access.member, access.roles);
      const outcomes: Array<{userId:string;status:"success"|"skipped"|"failed";reason?:string}> = [];
      for (const userId of ids) {
        try {
          if (userId === access.session.userId || userId === access.guild.owner_id) {
            outcomes.push({ userId, status:"skipped", reason:"Self or server owner" }); continue;
          }
          const targetResponse = await discord(`/guilds/${access.guildId}/members/${userId}`, config.botToken);
          if (!targetResponse.ok) { outcomes.push({ userId, status:"skipped", reason:"Member not found" }); continue; }
          const target = await targetResponse.json() as any;
          if (target.user?.bot || highestRolePosition(target, access.roles) >= actorPosition && access.guild.owner_id !== access.session.userId) {
            outcomes.push({ userId, status:"skipped", reason:"Bot account or role hierarchy" }); continue;
          }
          let result: Response;
          if (action === "timeout") result = await discord(`/guilds/${access.guildId}/members/${userId}`, config.botToken, "PATCH", { communication_disabled_until: new Date(Date.now()+minutes*60000).toISOString() });
          else if (action === "kick") result = await discord(`/guilds/${access.guildId}/members/${userId}`, config.botToken, "DELETE");
          else result = await discord(`/guilds/${access.guildId}/bans/${userId}`, config.botToken, "PUT", { delete_message_seconds: 0 });
          if (!result.ok) { outcomes.push({ userId, status:"failed", reason: "Discord rejected the action; check bot permissions and hierarchy" }); continue; }
          const type = action.toUpperCase();
          const metadata = JSON.stringify({ source:"dashboard-bulk", ...(action==="timeout"?{minutes}:{} ) });
          await db`INSERT INTO "ModerationCase" ("id", "guildId", "targetId", "moderatorId", "type", "reason", "metadata") VALUES (${crypto.randomUUID()}, ${access.guildId}, ${userId}, ${access.session.userId}, ${type}, ${reason}, ${metadata}::jsonb)`;
          await db`INSERT INTO "AuditEvent" ("id", "guildId", "actorId", action, "targetId", metadata) VALUES (${crypto.randomUUID()}, ${access.guildId}, ${access.session.userId}, ${"BULK_"+type}, ${userId}, ${metadata}::jsonb)`;
          outcomes.push({ userId, status:"success" });
        } catch { outcomes.push({ userId, status:"failed", reason:"Request failed" }); }
      }
      const succeeded = outcomes.filter((item) => item.status === "success");
      if (succeeded.length) await logToModChannel(access.guildId, access.session.userId, "DASHBOARD_BULK_" + action.toUpperCase(), "Bulk " + action + " action completed. Successful: " + succeeded.length + "/" + outcomes.length + ". Reason: " + reason, succeeded.length === 1 ? succeeded[0]!.userId : undefined);
      return res.status(200).json({ success:true, outcomes });
    }
    return fail(res, 400, "Unsupported server tools action.");
  } catch (error) {
    console.error("Server tools failed", error);
    return fail(res, 503, "The server tools request failed. Check database and Discord connectivity.");
  }
}

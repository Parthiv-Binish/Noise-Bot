import type { VercelRequest, VercelResponse } from "@vercel/node";
import { neon } from "@neondatabase/serverless";
import { discordConfig, handleMethod, requireDashboardAccess, sameOrigin } from "../lib/server/auth";

function fail(res: VercelResponse, status: number, error: string) {
  return res.status(status).json({ error });
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!handleMethod(req, res, req.method === "GET" ? "GET" : "POST")) return;
  if (req.method === "POST" && !sameOrigin(req)) return fail(res, 403, "Cross-origin request blocked.");
  try {
    const access = await requireDashboardAccess(req, res);
    if (!access) return;
    const url = process.env.DATABASE_URL;
    if (!url) return fail(res, 503, "Database is not configured.");
    const sql = neon(url);
    if (req.method === "GET") {
      const kind = typeof req.query.kind === "string" ? req.query.kind : "";
      const allowed = ["TICKET", "SUGGESTION", "REPORT", "POLL", "APPEAL", "GIVEAWAY", "MOD_NOTE"];
      const rows = kind && allowed.includes(kind)
        ? await sql`SELECT id, kind, status, title, content, "creatorId", "targetId", "channelId", "createdAt", metadata FROM "CommunityItem" WHERE "guildId" = ${access.guildId} AND kind = ${kind} ORDER BY "createdAt" DESC LIMIT 100`
        : await sql`SELECT id, kind, status, title, content, "creatorId", "targetId", "channelId", "createdAt", metadata FROM "CommunityItem" WHERE "guildId" = ${access.guildId} ORDER BY "createdAt" DESC LIMIT 100`;
      return res.status(200).json({ items: rows });
    }
    const body = typeof req.body === "object" && req.body ? req.body as Record<string, unknown> : {};
    const id = typeof body.id === "string" ? body.id : "";
    const status = typeof body.status === "string" ? body.status : "";
    if (!/^[a-z0-9]{20,32}$/i.test(id) || !["CLOSED", "REVIEWED", "RESOLVED", "OPEN"].includes(status)) return fail(res, 400, "Invalid item or status.");
    const rows = await sql`UPDATE "CommunityItem" SET status = ${status}, "updatedAt" = NOW() WHERE id = ${id} AND "guildId" = ${access.guildId} RETURNING id, kind, status, "channelId", "creatorId", title`;
    if (!rows.length) return fail(res, 404, "Community item not found.");
    const item = rows[0] as {id:string;kind:string;status:string;channelId:string|null;creatorId:string;title:string};
    if (item.kind === "TICKET" && status === "CLOSED" && item.channelId) {
      const config = discordConfig();
      const permission = await fetch(`https://discord.com/api/v10/channels/${item.channelId}/permissions/${item.creatorId}`, {
        method: "PUT",
        headers: { Authorization: `Bot ${config.botToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({ type: 1, allow: "0", deny: "2048" })
      });
      if (!permission.ok && permission.status !== 404) return fail(res, 502, "Ticket status was updated, but Discord could not lock the ticket channel.");
      await fetch(`https://discord.com/api/v10/channels/${item.channelId}`, {
        method: "PATCH",
        headers: { Authorization: `Bot ${config.botToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({ name: (`closed-${item.title}`).toLowerCase().replace(/[^a-z0-9-]/g, "-").slice(0, 95) })
      }).catch(() => undefined);
    }
    await sql`INSERT INTO "AuditEvent" ("id", "guildId", "actorId", action, "targetId", metadata, "createdAt") VALUES (${crypto.randomUUID()}, ${access.guildId}, ${access.session.userId}, ${"COMMUNITY_ITEM_" + status}, ${item.creatorId}, ${JSON.stringify({ itemId: item.id, kind: item.kind })}::jsonb, NOW())`;
    return res.status(200).json({ success: true, item });
  } catch (error) {
    console.error("Community management failed", error);
    return fail(res, 503, "Could not load or update community records.");
  }
}

import type { VercelRequest, VercelResponse } from "@vercel/node";
import { neon } from "@neondatabase/serverless";
import { handleMethod, requireDashboardAccess } from "../lib/server/auth";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!handleMethod(req, res, "GET")) return;
  try {
    const access = await requireDashboardAccess(req, res);
    if (!access) return;
    if (!process.env.DATABASE_URL) return res.status(503).json({ error: "Database is not configured." });
    const sql = neon(process.env.DATABASE_URL);
    const [events, cases, daily, community] = await Promise.all([
      sql`SELECT action, COUNT(*)::int AS count FROM "AuditEvent" WHERE "guildId" = ${access.guildId} AND "createdAt" >= NOW() - INTERVAL '7 days' GROUP BY action ORDER BY count DESC LIMIT 30`,
      sql`SELECT type, COUNT(*)::int AS count FROM "ModerationCase" WHERE "guildId" = ${access.guildId} AND "createdAt" >= NOW() - INTERVAL '7 days' GROUP BY type ORDER BY count DESC`,
      sql`SELECT TO_CHAR(DATE_TRUNC('day', "createdAt"), 'YYYY-MM-DD') AS day, COUNT(*)::int AS count FROM "AuditEvent" WHERE "guildId" = ${access.guildId} AND "createdAt" >= NOW() - INTERVAL '7 days' GROUP BY DATE_TRUNC('day', "createdAt") ORDER BY day ASC`,
      sql`SELECT kind, status, COUNT(*)::int AS count FROM "CommunityItem" WHERE "guildId" = ${access.guildId} AND "createdAt" >= NOW() - INTERVAL '30 days' GROUP BY kind, status ORDER BY kind, status`
    ]);
    const totalEvents = events.reduce((sum, row) => sum + Number(row.count), 0);
    const totalCases = cases.reduce((sum, row) => sum + Number(row.count), 0);
    return res.status(200).json({ window: "7d", totalEvents, totalCases, events, cases, daily, community });
  } catch (error) {
    console.error("Analytics query failed", error);
    return res.status(503).json({ error: "Could not load analytics. Check database migrations and connectivity." });
  }
}
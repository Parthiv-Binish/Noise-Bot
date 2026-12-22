import type { VercelRequest, VercelResponse } from "@vercel/node";
import { neon } from "@neondatabase/serverless";
import { handleMethod, requireDashboardAccess } from "../lib/server/auth";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!handleMethod(req, res, "GET")) return;
  try {
    const access = await requireDashboardAccess(req, res);
    if (!access) return;
    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) return res.status(503).json({ error: "Database is not configured yet." });
    const requestedLimit = Number.parseInt(String(req.query.limit ?? "20"), 10);
    const limit = Number.isFinite(requestedLimit) ? Math.min(50, Math.max(1, requestedLimit)) : 20;
    const sql = neon(databaseUrl);
    const rows = await sql`SELECT id, "actorId", action, "targetId", metadata, "createdAt"
      FROM "AuditEvent"
      WHERE "guildId" = ${access.guildId}
      ORDER BY "createdAt" DESC
      LIMIT ${limit}`;
    return res.status(200).json({ events: rows });
  } catch (error) {
    console.error("Audit query failed", error);
    return res.status(503).json({ error: "Could not load audit events. Check the database schema and connection." });
  }
}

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
    const requestedOffset = Number.parseInt(String(req.query.offset ?? "0"), 10);\n    const offset = Number.isFinite(requestedOffset) ? Math.min(10000, Math.max(0, requestedOffset)) : 0;
    const sql = neon(databaseUrl);
    const rows = await sql`SELECT id, "caseNumber", "targetId", "moderatorId", type, reason, "createdAt", metadata
      FROM "ModerationCase"
      WHERE "guildId" = ${access.guildId}
      ORDER BY "createdAt" DESC
      LIMIT ${limit} OFFSET ${offset}`;
    return res.status(200).json({ cases: rows });
  } catch (error) {
    console.error("Moderation case query failed", error);
    return res.status(503).json({ error: "Could not load moderation cases. Check the database schema and connection." });
  }
}

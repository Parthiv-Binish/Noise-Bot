import type { VercelRequest, VercelResponse } from "@vercel/node";
import { neon } from "@neondatabase/serverless";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET") return res.status(405).setHeader("Allow", "GET").end();

  const databaseUrl = process.env.DATABASE_URL;
  let database: "connected" | "not_configured" | "unavailable" = "not_configured";
  if (databaseUrl) {
    try {
      const sql = neon(databaseUrl);
      await sql`SELECT 1`;
      database = "connected";
    } catch (error) {
      console.error("Health check database probe failed", error);
      database = "unavailable";
    }
  }

  const oauthConfigured = Boolean(
    process.env.APP_URL && process.env.SESSION_SECRET &&
    process.env.DISCORD_CLIENT_ID && process.env.DISCORD_CLIENT_SECRET &&
    process.env.DISCORD_TOKEN && process.env.DISCORD_GUILD_ID
  );
  return res.status(database === "unavailable" ? 503 : 200).json({
    ok: database !== "unavailable",
    service: "noise-bot-dashboard-api",
    database,
    oauthConfigured
  });
}

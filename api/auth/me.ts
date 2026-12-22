import type { VercelRequest, VercelResponse } from "@vercel/node";
import { handleMethod, readSession, requireDashboardAccess } from "../../lib/server/auth";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!handleMethod(req, res, "GET")) return;
  try {
    const session = readSession(req);
    if (!session) return res.status(200).json({ authenticated: false });
    const access = await requireDashboardAccess(req, res);
    if (!access) return;
    return res.status(200).json({
      authenticated: true,
      user: { id: session.userId, username: session.username, avatar: session.avatar },
      guild: { id: access.guildId, name: access.guild.name, icon: access.guild.icon },
      permissions: ["MANAGE_GUILD"]
    });
  } catch (error) {
    console.error("Session verification failed", error);
    return res.status(503).json({ error: "Unable to verify Discord access right now." });
  }
}

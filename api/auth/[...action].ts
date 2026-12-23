import type { VercelRequest, VercelResponse } from "@vercel/node";
import discord from "../../lib/api/handlers/auth/discord";
import logout from "../../lib/api/handlers/auth/logout";
import me from "../../lib/api/handlers/auth/me";

const routes: Record<string, (req: VercelRequest, res: VercelResponse) => unknown> = { discord, logout, me };
export default async function handler(req: VercelRequest, res: VercelResponse) {
  const value = req.query.action;
  const action = Array.isArray(value) ? value.join("/") : value;
  const route = action ? routes[action] : undefined;
  if (!route) return res.status(404).json({ error: "Authentication route not found." });
  return route(req, res);
}
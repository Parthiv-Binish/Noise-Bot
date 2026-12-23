import type { VercelRequest, VercelResponse } from "@vercel/node";
import manage from "../../lib/api/handlers/server/manage";
import members from "../../lib/api/handlers/server/members";
import tools from "../../lib/api/handlers/server/tools";

const routes: Record<string, (req: VercelRequest, res: VercelResponse) => unknown> = { manage, members, tools };
export default async function handler(req: VercelRequest, res: VercelResponse) {
  const value = req.query.action;
  const action = Array.isArray(value) ? value.join("/") : value;
  const route = action ? routes[action] : undefined;
  if (!route) return res.status(404).json({ error: "Server route not found." });
  return route(req, res);
}
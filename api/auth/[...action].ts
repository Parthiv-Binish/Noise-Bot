import type { VercelRequest, VercelResponse } from "@vercel/node";
import discord from "../../lib/api/handlers/auth/discord";
import logout from "../../lib/api/handlers/auth/logout";
import me from "../../lib/api/handlers/auth/me";

const routes: Record<string, (req: VercelRequest, res: VercelResponse) => unknown> = { discord, logout, me };

export default async function handler(req: VercelRequest, res: VercelResponse) {
  // Vercel normally exposes [...action] as req.query.action. Resolve from the
  // URL as a fallback because some runtime adapters omit that query field.
  const value = req.query.action;
  const queryAction = Array.isArray(value) ? value.join("/") : value;
  const pathAction = (req.url ?? "")
    .split("?")[0]
    .replace(/^\/?api\/auth\/?/, "")
    .replace(/\/+$/, "");
  const action = (queryAction || pathAction)
    .replace(/^\/?api\/auth\/?/, "")
    .replace(/^\/+|\/+$/g, "")
    .split("/")
    .filter(Boolean)
    .join("/");
  const route = routes[action];
  if (!route) return res.status(404).json({ error: "Authentication route not found." });
  return route(req, res);
}

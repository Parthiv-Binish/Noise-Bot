import type { VercelRequest, VercelResponse } from "@vercel/node";
import manage from "../../lib/api/handlers/server/manage";
import members from "../../lib/api/handlers/server/members";
import tools from "../../lib/api/handlers/server/tools";

const routes: Record<string, (req: VercelRequest, res: VercelResponse) => unknown> = { manage, members, tools };

function resolveAction(req: VercelRequest): string {
  const value = req.query.action;
  const fromQuery = Array.isArray(value) ? value.join("/") : value;
  if (typeof fromQuery === "string" && fromQuery.trim()) return fromQuery.trim().replace(/^\/+|\/+$/g, "");

  // Vercel normally populates req.query.action for [...action]. Keep a URL
  // fallback so routing also works behind rewrites/proxies that omit it.
  const pathname = (req.url ?? "").split("?")[0];
  const marker = "/api/server/";
  const markerIndex = pathname.indexOf(marker);
  if (markerIndex < 0) return "";
  return pathname.slice(markerIndex + marker.length).replace(/^\/+|\/+$/g, "").split("/")[0] ?? "";
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader("Cache-Control", "no-store");
  const action = resolveAction(req);
  const route = routes[action];
  if (!route) {
    console.warn("Unknown server API action", { action, url: req.url, method: req.method });
    return res.status(404).json({ error: "Server route not found.", action: action || null });
  }
  return route(req, res);
}

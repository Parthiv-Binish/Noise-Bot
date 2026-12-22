import type { VercelRequest, VercelResponse } from "@vercel/node";

export default function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "GET") return res.status(405).setHeader("Allow", "GET").end();
  return res.status(200).json({ ok: true, service: "noise-bot-dashboard-api" });
}

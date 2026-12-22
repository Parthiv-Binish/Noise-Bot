import type { VercelRequest, VercelResponse } from "@vercel/node";
import { clearSession, handleMethod, sameOrigin } from "../../lib/server/auth";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!handleMethod(req, res, "POST")) return;
  if (!sameOrigin(req)) return res.status(403).json({ error: "Invalid request origin." });
  clearSession(res);
  return res.status(200).json({ ok: true });
}

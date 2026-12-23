import type { VercelRequest, VercelResponse } from "@vercel/node";
import { neon } from "@neondatabase/serverless";
import { requireDashboardAccess, sameOrigin } from "../lib/server/auth";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader("Cache-Control", "no-store");
  if (!["GET","POST"].includes(req.method ?? "")) return res.status(405).json({error:"Method not allowed."});
  if (req.method === "POST" && !sameOrigin(req)) return res.status(403).json({error:"Cross-origin request blocked."});
  try {
    const access = await requireDashboardAccess(req,res);
    if (!access) return;
    const sql = neon(process.env.DATABASE_URL!);
    if (req.method === "GET") {
      const rows = await sql`SELECT id, action, metadata, "createdAt", "targetId" FROM "AuditEvent" WHERE "guildId" = ${access.guildId} AND action IN ('DASH_CONTROL','DASH_CONFIG','DASH_RESULT','DASH_GRANT','VC_ACCESS_ACTIVE','VC_ACCESS_DONE') ORDER BY "createdAt" DESC LIMIT 50`;
      return res.status(200).json({events:rows});
    }
    const b = req.body ?? {};
    const kind = String(b.kind ?? "");
    const allowed = ["voice_disconnect","voice_grant","greetings","welcome"];
    if (!allowed.includes(kind)) return res.status(400).json({error:"Unsupported control."});
    const channelId = String(b.channelId ?? "");
    const memberId = String(b.memberId ?? "");
    const roleId = String(b.roleId ?? "");
    const id = (v:string) => /^\d{17,20}$/.test(v);
    if (["voice_disconnect","voice_grant"].includes(kind) && !id(channelId)) return res.status(400).json({error:"Select a voice channel."});
    if (kind === "voice_grant" && !id(memberId)) return res.status(400).json({error:"Select a member ID."});
    if (kind === "voice_disconnect" && memberId && !id(memberId)) return res.status(400).json({error:"Invalid member ID."});
    if (kind === "quarantine" && (!id(memberId) || !id(roleId))) return res.status(400).json({error:"Member and quarantine role IDs required."});
    if (["greetings","welcome","birthday","cleanup"].includes(kind) && !id(channelId)) return res.status(400).json({error:"Select a channel."});
    const minutes = Number(b.minutes ?? 30);
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440) return res.status(400).json({error:"Duration must be 1–1440 minutes."});
    const message = String(b.message ?? "").slice(0,1000);
    const enabled = b.enabled === true;
    const time = String(b.time ?? "08:00");
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return res.status(400).json({error:"Use a 24-hour time."});
    const config = ["greetings","welcome","birthday","spam","cleanup","raid"].includes(kind);
    const metadata = JSON.stringify({kind,channelId,memberId,roleId,minutes,message,enabled,time});
    const rows = await sql`INSERT INTO "AuditEvent" (id,"guildId","actorId",action,metadata) VALUES (${crypto.randomUUID()},${access.guildId},${access.session.userId},${config ? "DASH_CONFIG" : "DASH_CONTROL"},${metadata}::jsonb) RETURNING id`;
    return res.status(202).json({success:true,id:rows[0].id,message:config?"Configuration saved; worker will apply it.":"Queued for bot execution."});
  } catch (e) { console.error(e); return res.status(503).json({error:"Control service unavailable."}); }
}

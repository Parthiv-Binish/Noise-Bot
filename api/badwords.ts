import type { VercelRequest, VercelResponse } from "@vercel/node";
import { neon } from "@neondatabase/serverless";
// Keep this as an extensionless TypeScript import: Vercel must bundle the
// source module rather than require the ESM .js output at runtime.
import { getBuiltinBlockedWords } from "../apps/bot/src/badwords";
import { requireDashboardAccess, sameOrigin } from "../lib/server/auth";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!["GET", "POST", "DELETE"].includes(req.method ?? "")) {
    res.setHeader("Allow", "GET, POST, DELETE");
    return res.status(405).json({ error: "Method not allowed." });
  }
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET" && !sameOrigin(req)) return res.status(403).json({ error: "Cross-origin request blocked." });

  try {
    const access = await requireDashboardAccess(req, res);
    if (!access) return;
    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) return res.status(503).json({ error: "Database is not configured." });
    const sql = neon(databaseUrl);

    if (req.method === "GET") {
      const custom = await sql`SELECT id, word, language, "createdAt" FROM "BadWord"
        WHERE "guildId" = ${access.guildId} ORDER BY word ASC`;
      return res.status(200).json({
        builtins: getBuiltinBlockedWords(),
        custom: custom.map((row) => ({ ...row, createdAt: row.createdAt })),
      });
    }

    const body = typeof req.body === "object" && req.body ? req.body as Record<string, unknown> : {};
    const word = typeof body.word === "string" ? body.word.trim().normalize("NFKC").toLocaleLowerCase() : "";
    if (!word || word.length > 80 || !/^[\\p{L}\\p{N} ]+$/u.test(word)) {
      return res.status(400).json({ error: "Enter a word or phrase using letters, numbers and spaces (max 80 characters)." });
    }

    if (req.method === "POST") {
      const language = ["english", "malayalam", "manglish", "hindi", "tamil", "telugu", "custom"].includes(String(body.language)) ? String(body.language) : "custom";
      const inserted = await sql`INSERT INTO "BadWord" ("id", "guildId", word, language, "createdBy")
        VALUES (${crypto.randomUUID()}, ${access.guildId}, ${word}, ${language}, ${access.session.userId})
        ON CONFLICT ("guildId", word) DO NOTHING RETURNING id, word, language, "createdAt"`;
      if (!inserted.length) return res.status(409).json({ error: "That word is already in the custom filter." });
      await sql`INSERT INTO "AuditEvent" ("id", "guildId", "actorId", action, metadata) VALUES (${crypto.randomUUID()}, ${access.guildId}, ${access.session.userId}, 'BADWORD_ADDED', ${JSON.stringify({ word, language })}::jsonb)`;
      return res.status(201).json({ success: true, word: inserted[0] });
    }

    const deleted = await sql`DELETE FROM "BadWord" WHERE "guildId" = ${access.guildId} AND word = ${word} RETURNING word`;
    if (!deleted.length) return res.status(404).json({ error: "That word is not in the custom filter. Built-in words cannot be removed." });
    await sql`INSERT INTO "AuditEvent" ("id", "guildId", "actorId", action, metadata) VALUES (${crypto.randomUUID()}, ${access.guildId}, ${access.session.userId}, 'BADWORD_REMOVED', ${JSON.stringify({ word })}::jsonb)`;
    return res.status(200).json({ success: true, word: deleted[0].word });
  } catch (error) {
    console.error("Bad-word management failed", error);
    return res.status(503).json({ error: "Could not manage the profanity dictionary. Check the database migration." });
  }
}

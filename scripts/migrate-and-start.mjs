import { neon } from "@neondatabase/serverless";
import { spawnSync } from "node:child_process";

const schema = "packages/database/prisma/schema.prisma";
const initialMigration = "20261222000100_initial_moderation";
const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error("DATABASE_URL must be configured before startup.");
}

const sql = neon(databaseUrl);
const migrationTable = await sql`SELECT to_regclass('public."_prisma_migrations"') AS table_name`;

function runPrisma(args) {
  const result = spawnSync("./node_modules/.bin/prisma", args, {
    stdio: "inherit",
    env: process.env
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`Prisma command failed: ${args.join(" ")}`);
}

if (!migrationTable[0]?.table_name) {
  const existingTables = await sql`SELECT count(*)::int AS table_count
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_name IN ('ModerationCase', 'AuditEvent')`;

  if (Number(existingTables[0]?.table_count) !== 2) {
    throw new Error("Refusing to baseline: expected existing ModerationCase and AuditEvent tables.");
  }

  console.log("Existing Noise Bot tables verified; baselining the initial Prisma migration.");
  runPrisma(["migrate", "resolve", "--applied", initialMigration, "--schema", schema]);
}

console.log("Applying pending Prisma migrations.");
runPrisma(["migrate", "deploy", "--schema", schema]);
console.log("Database migrations are ready. Registering Discord slash commands.");
await import("../apps/bot/dist/deploy-commands.js");
console.log("Slash commands registered. Starting Noise Bot.");
await import("../apps/bot/dist/index.js");

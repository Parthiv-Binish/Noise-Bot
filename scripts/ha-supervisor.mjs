import { neon } from "@neondatabase/serverless";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { setTimeout as delay } from "node:timers/promises";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required for Noise Bot failover.");

const sql = neon(databaseUrl);
const leaseKey = "noise-bot-discord-gateway";
const instanceId = `${process.env.RENDER_SERVICE_ID ?? process.env.HOSTNAME ?? "noise-bot"}-${process.pid}-${Date.now()}`;
const leaseSeconds = 35;
const pollMs = 8_000;
const childPort = 3001;
const publicPort = Number(process.env.PORT ?? 3000);

let isLeader = false;
let child = null;
let childStartedAt = 0;
let lastHealthyAt = 0;
let launching = false;
let stopping = false;
let lastError = null;

await sql`
  CREATE TABLE IF NOT EXISTS noise_bot_leader_lease (
    lease_key TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )
`;

async function acquireOrRenewLease() {
  const rows = await sql`
    INSERT INTO noise_bot_leader_lease (lease_key, owner_id, expires_at, updated_at)
    VALUES (${leaseKey}, ${instanceId}, NOW() + (${leaseSeconds} * INTERVAL '1 second'), NOW())
    ON CONFLICT (lease_key) DO UPDATE
      SET owner_id = EXCLUDED.owner_id,
          expires_at = EXCLUDED.expires_at,
          updated_at = NOW()
      WHERE noise_bot_leader_lease.expires_at < NOW()
         OR noise_bot_leader_lease.owner_id = EXCLUDED.owner_id
    RETURNING owner_id
  `;
  return rows.length === 1 && rows[0].owner_id === instanceId;
}

async function releaseLease() {
  try {
    await sql`UPDATE noise_bot_leader_lease SET expires_at = NOW(), updated_at = NOW() WHERE lease_key = ${leaseKey} AND owner_id = ${instanceId}`;
  } catch (error) {
    console.error("Could not release Noise Bot leader lease", error);
  }
}

function runOneShot(file) {
  return new Promise((resolve, reject) => {
    const processRef = spawn(process.execPath, [file], {
      cwd: process.cwd(),
      env: process.env,
      stdio: "inherit"
    });
    processRef.once("error", reject);
    processRef.once("exit", (code) => code === 0 ? resolve() : reject(new Error(`${file} exited with code ${code}`)));
  });
}

async function stopChild(reason) {
  const current = child;
  child = null;
  if (current && current.exitCode === null && current.signalCode === null) {
    console.warn("Stopping active Noise Bot process:", reason);
    current.kill("SIGTERM");
    await Promise.race([
      new Promise((resolve) => current.once("exit", resolve)),
      delay(10_000)
    ]);
    if (current.exitCode === null && current.signalCode === null) current.kill("SIGKILL");
  }
}

async function launchActiveBot() {
  if (launching || child || stopping) return;
  launching = true;
  try {
    console.log("This instance owns the Discord gateway lease. Registering commands.");
    await runOneShot("apps/bot/dist/deploy-commands.js");
    if (!isLeader || stopping) return;

    const active = spawn(process.execPath, ["apps/bot/dist/index.js"], {
      cwd: process.cwd(),
      env: { ...process.env, PORT: String(childPort) },
      stdio: "inherit"
    });
    child = active;
    childStartedAt = Date.now();
    lastHealthyAt = childStartedAt;
    active.once("error", (error) => {
      console.error("Noise Bot child process error", error);
      lastError = error instanceof Error ? error.message : String(error);
    });
    active.once("exit", async (code, signal) => {
      if (child === active) child = null;
      console.error("Noise Bot child exited", { code, signal });
      if (!stopping) {
        isLeader = false;
        await releaseLease();
      }
    });
  } catch (error) {
    lastError = error instanceof Error ? error.message : String(error);
    console.error("Could not start active Noise Bot", error);
    isLeader = false;
    await releaseLease();
  } finally {
    launching = false;
  }
}

const healthServer = createServer((request, response) => {
  if (request.url !== "/healthz") {
    response.writeHead(404).end("Not found");
    return;
  }
  response.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
  response.end(JSON.stringify({
    ok: true,
    role: isLeader ? (child ? "active" : "starting") : "standby",
    discordProcessRunning: Boolean(child && child.exitCode === null && child.signalCode === null),
    lastError
  }));
});
healthServer.listen(publicPort, "0.0.0.0", () => console.log(`Failover supervisor listening on port ${publicPort}`));

async function tick() {
  if (stopping) return;
  try {
    const ownsLease = await acquireOrRenewLease();
    if (!ownsLease) {
      if (isLeader) {
        isLeader = false;
        await stopChild("another instance owns the lease");
      }
      return;
    }

    isLeader = true;
    lastError = null;
    if (!child && !launching) {
      await launchActiveBot();
      return;
    }

    if (child) {
      try {
        const response = await fetch(`http://127.0.0.1:${childPort}/healthz`, { signal: AbortSignal.timeout(3_000) });
        if (response.ok) lastHealthyAt = Date.now();
      } catch {
        // Allow Discord reconnects and startup for a bounded grace period.
      }
      const graceMs = 45_000;
      if (Date.now() - lastHealthyAt > graceMs && Date.now() - childStartedAt > graceMs) {
        lastError = "Discord health check failed for more than 45 seconds.";
        await stopChild(lastError);
        isLeader = false;
        await releaseLease();
      }
    }
  } catch (error) {
    lastError = error instanceof Error ? error.message : String(error);
    console.error("Failover supervisor tick failed", error);
    if (isLeader) {
      isLeader = false;
      await stopChild("database lease could not be renewed");
      await releaseLease();
    }
  }
}

await tick();
const timer = setInterval(() => void tick(), pollMs);

async function shutdown(signal) {
  if (stopping) return;
  stopping = true;
  clearInterval(timer);
  console.log(`Failover supervisor received ${signal}; shutting down.`);
  await stopChild(signal);
  await releaseLease();
  healthServer.close();
  process.exit(0);
}
process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));

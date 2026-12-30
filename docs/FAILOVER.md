# Noise Bot primary/backup failover

Noise Bot uses a PostgreSQL lease so only one service owns the Discord gateway at a time.

## How it works

- Every service runs `scripts/migrate-and-start.mjs`, which applies pending Prisma migrations and starts `scripts/ha-supervisor.mjs`.
- The supervisor creates/renews the `noise_bot_leader_lease` row in the shared Neon database.
- The lease is valid for 35 seconds and is renewed every 8 seconds.
- Only the lease owner registers slash commands and starts `apps/bot/dist/index.js`.
- A standby instance serves `/healthz` but does not connect to Discord.
- If the active process exits, fails its Discord health check for 45 seconds, or loses its database lease, it is stopped and another instance can acquire the lease.

## Creating the backup service

Create a second Render Web Service named `noise-bot-backup` from this repository:

- Repository: `https://github.com/Parthiv-Binish/Noise-Bot`
- Branch: `feature/production-foundation`
- Runtime: Docker
- Dockerfile: `./Dockerfile`
- Docker context: `.`
- Health check path: `/healthz`
- Region: Singapore (or another available region)
- Auto deploy: enabled

Set the same `DISCORD_TOKEN` and `DATABASE_URL` values as the primary service. Do not generate a second Discord bot token or use a separate database. The backup must also receive any other environment variables required by the bot (for example feature-intent flags and moderation channel IDs).

Keep the backup service running continuously. Render Free services can spin down after inactivity, so a free standby is not dependable unless it is kept awake; an always-on plan is recommended for real failover. An external uptime monitor can ping the backup `/healthz` endpoint, but this does not replace an always-on service guarantee.

## Operations

- Both services must run the same commit and use the same Neon database.
- Do not manually run two bot processes outside the supervisor.
- `/healthz` reports `role: active`, `starting`, or `standby`.
- A standby returning HTTP 200 is expected; it is healthy and waiting for the lease.
- The primary and backup cannot protect against a shared Neon outage, invalid Discord token, Discord outage, or shared configuration error.

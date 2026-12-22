# Noise Bot

A Discord community-management bot with permission-checked moderation commands, persistent case history and a responsive dashboard foundation.

## Current implementation

- Discord.js v14 bot with `/ping`, `/warn`, `/warnings`, `/timeout`, `/kick`, `/ban` and `/purge-user`.
- PostgreSQL persistence through Prisma for moderation cases and audit events.
- Moderator and bot role-hierarchy checks before member actions.
- Destructive message cleanup is bounded, previewed and confirmed by the initiating moderator.
- React + Vite dashboard preview. It is not yet an authenticated control panel.

## Repository layout

- `apps/bot` — Discord gateway worker and slash commands.
- `apps/dashboard` — React + Vite dashboard.
- `packages/database` — Prisma schema and database scripts.
- `docs` — setup, deployment and security notes.

## Local setup

Requirements: Node.js 20+, npm 10+, PostgreSQL and a Discord application.

```bash
cp .env.example .env
npm install
npm run db:generate
npm run db:push
npm run deploy:commands
npm run dev:bot
```

Configure `DISCORD_TOKEN`, `DISCORD_CLIENT_ID`, optional `DISCORD_GUILD_ID` and `DATABASE_URL` in `.env`. Never commit secrets.

Run the dashboard with `npm run dev:dashboard`; build it with `npm run build:dashboard`.

## Deployment status

The dashboard can be built as a static Vite site. The bot must run as a persistent worker (for example, a VPS systemd service or a Render background worker), not as a short-lived serverless function. Configure the secrets in the hosting provider.

A successful GitHub push does not prove that the bot is deployed or connected to Discord. Verify the build, database migration and worker logs separately.

## Message cleanup

`/purge-user` scans a bounded number of recent messages in the current channel, previews the match count and requires confirmation from the moderator who started the operation. Messages inside Discord's 14-day bulk-delete window are bulk deleted; older messages are individually deleted. Cross-channel cleanup is intentionally not enabled. Discord permissions and API rate limits still apply.

## Not yet implemented

- Discord OAuth2 login and secure dashboard sessions.
- Authenticated backend API and live guild/member data.
- Dashboard write controls.
- Anti-raid, automated content moderation, tickets and scheduled cleanup.

Do not present the dashboard as a live management console until OAuth2, CSRF protection, per-request guild authorization and server-side permission checks are implemented.

## Security

See [docs/SECURITY.md](docs/SECURITY.md) and [docs/SETUP.md](docs/SETUP.md).

# Deployment guide

## Shared PostgreSQL database

Use one dedicated PostgreSQL database for Noise Bot. Do not reuse databases belonging to other applications. Configure the same `DATABASE_URL` for the bot worker and Vercel dashboard API.

Run `npm run db:generate` and `npm run db:migrate` from the repository root for manual/VPS deployments. The Render Docker startup applies versioned migrations before launching the bot. The bot also registers its slash commands automatically on startup. The schema is defined in `packages/database/prisma/schema.prisma`; the dashboard reads those same tables.

## Discord bot worker

The bot maintains a Discord Gateway connection, so it must run continuously as a worker or VPS process. Do not deploy it as a request/response serverless function.

Required environment variables:
- `DISCORD_TOKEN` — bot token from the Discord Developer Portal.
- `DISCORD_CLIENT_ID` — Discord application ID.
- `DISCORD_GUILD_ID` — optional development guild for fast command registration.
- `DATABASE_URL` — pooled PostgreSQL connection string for bot and dashboard runtime.
- `DATABASE_URL_UNPOOLED` — direct PostgreSQL connection string for Prisma schema pushes and migrations.

Set secrets in the worker host. Do not commit a real `.env` file.

### Docker

Build from the repository root:

```bash
docker build -t noise-bot .
docker run -d --name noise-bot --restart unless-stopped --env-file .env noise-bot
```

The container needs outbound HTTPS/WebSocket access to Discord and outbound database connectivity.

### VPS with systemd

1. Install Node.js 26+ and npm 10+.
2. Clone the repository and create a protected `.env` file.
3. Run `npm install`, `npm run db:generate`, `npm run db:push` and `npm run build:bot`.
4. Run `npm --workspace @noise-bot/bot run start` under a dedicated unprivileged Linux user.
5. Configure systemd restart-on-failure and inspect logs with `journalctl`.

## Vercel dashboard and API

The Vercel project should use the repository root as its root directory:
- Install: `npm install`
- Build: `npm run build:dashboard`
- Output: `apps/dashboard/dist`
- Node.js: 24.x (the configured Vercel runtime; root package supports Node.js 22.12+)
- API region: Singapore (`sin1`)

Set these environment variables in Vercel (Production, Preview and Development as appropriate):
- `APP_URL` — exact public dashboard origin.
- `SESSION_SECRET` — random secret, minimum 32 characters.
- `DISCORD_CLIENT_ID` — Discord application ID.
- `DISCORD_CLIENT_SECRET` — Discord OAuth2 client secret.
- `DISCORD_TOKEN` — bot token (server-side only).
- `DISCORD_GUILD_ID` — server ID.
- `DATABASE_URL` — same database used by the bot.

Register `https://YOUR_VERCEL_DOMAIN/api/auth/discord` as an OAuth2 redirect URI in the Discord Developer Portal. Do not prefix secrets with `VITE_`; they must never be sent to the browser.

The API includes `/api/auth/discord`, `/api/auth/me`, `/api/auth/logout`, `/api/guild/overview`, `/api/cases`, `/api/audit` and `/api/health`.

The dashboard offers overview, case history, audit logs and warn/timeout/kick/ban actions. Write routes enforce the signed session, current guild permissions, action-specific permissions, role hierarchy and same-origin checks; the UI requires explicit confirmation and successful actions are written to the audit log. User-message purge remains available through the bot command in a text channel.

## Verification checklist

- Confirm CI passes for bot and dashboard builds.
- Confirm the database schema is applied.
- Confirm `/api/health` responds.
- Confirm Discord OAuth callback uses the exact registered redirect URI.
- Confirm a server owner / Manage Server moderator can sign in.
- Confirm a non-moderator receives 403.
- Confirm overview, cases and audit records load from the same guild and database.
- Confirm the bot worker stays connected after process restart.

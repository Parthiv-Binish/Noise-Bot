# Production deployment

## Release flow

1. Develop and integrate on `feature/production-complete`.
2. Require CI to pass for bot build, dashboard build and API typecheck.
3. Review database migrations and Discord permissions.
4. Merge the completed branch into `main` once the full release is ready.
5. Deploy Render worker and Vercel dashboard from the same `main` revision. Do not deploy partial phases independently.

The Render blueprint is configured to follow `main`; the Render service's actual branch setting must also be aligned to `main` before release. Vercel production should deploy only after the integration branch is complete and verified.

## Shared PostgreSQL database

Use one dedicated PostgreSQL database for Noise Bot. Configure the same `DATABASE_URL` for the bot worker and Vercel dashboard API. Keep credentials server-side.

The Render Docker startup applies versioned Prisma migrations before launching the bot. For manual/VPS deployments run:

```bash
npm install
npm run db:generate
npm run db:migrate
npm run build:bot
```

Do not use `db:push` as a production migration strategy. Review and back up the database before deploying schema changes.

## Discord bot worker

The bot maintains a Discord Gateway connection and must run as a persistent worker or VPS process. Do not deploy it as a request/response serverless function.

Required environment variables:
- `DISCORD_TOKEN`
- `DATABASE_URL`
- `ENABLE_MESSAGE_CONTENT_INTENT` — false by default; set true only after enabling Message Content Intent in the Developer Portal.
- `ENABLE_GUILD_MEMBERS_INTENT` — false by default; set true only after enabling Server Members Intent in the Developer Portal.

Optional:
- `DISCORD_GUILD_ID` — guild for fast slash-command registration.
- `TICKET_SUPPORT_ROLE_ID` — role to grant visibility to new support tickets.

The bot needs View Channels, Send Messages, Read Message History, Manage Messages, Moderate Members, Kick Members, Ban Members, Manage Channels, Manage Roles and Move Members for the corresponding enabled features. Do not grant Administrator by default.

### Docker / Render

Build from the repository root:

```bash
docker build -t noise-bot .
docker run -d --name noise-bot --restart unless-stopped --env-file .env noise-bot
```

The container needs outbound HTTPS/WebSocket access to Discord and outbound database connectivity.

Render Free can sleep and is not a reliable always-on Gateway worker. While sleeping, real-time AutoMod, voice controls and scheduled messages cannot run. Persistent jobs are recovered and retried when the worker returns, but exact-time delivery and continuous moderation require an always-on worker plan or VPS with restart-on-failure.

## Vercel dashboard and API

Project root directory: repository root.

- Install command: `npm install`
- Build command: `npm run build:dashboard`
- Output directory: `apps/dashboard/dist`
- Runtime: Vercel Node.js functions.

Set these server-side environment variables in Production, Preview and Development as appropriate:
- `APP_URL` — exact public dashboard origin.
- `SESSION_SECRET` — random secret, minimum 32 characters.
- `DISCORD_CLIENT_ID` — Discord application ID.
- `DISCORD_CLIENT_SECRET` — Discord OAuth2 client secret.
- `DISCORD_TOKEN` — bot token; never expose to the browser.
- `DISCORD_GUILD_ID` — server ID.
- `DATABASE_URL` — same database used by the worker.

Register `https://YOUR_VERCEL_DOMAIN/api/auth/discord` as an OAuth2 redirect URI in the Developer Portal. Never prefix secrets with `VITE_`.

## Operational checks

- CI passes bot build, dashboard build and API typecheck.
- Prisma migrations applied successfully before bot startup.
- `/api/health` reports dashboard API and database status.
- Dashboard overview shows a recent worker heartbeat.
- Discord OAuth callback and guild authorization work.
- Auto-created utility channels exist and staff log channels are private.
- Test temporary VC access expiry, restart recovery, scheduled post retry and temporary ban expiry.
- Test `/lockdown` and `/unlockdown` on a staging server before production use.
- Confirm privileged intents are enabled in both Developer Portal and worker environment before relying on content/member event features.
- Configure automated database backups and retention outside this repository.

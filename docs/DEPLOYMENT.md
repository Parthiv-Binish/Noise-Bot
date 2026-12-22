# Deployment guide

## Discord bot worker

The bot maintains a Discord Gateway connection, so it must run continuously as a worker or VPS process. Do not deploy it as a request/response serverless function.

### Required environment variables

- `DISCORD_TOKEN` — bot token from the Discord Developer Portal.
- `DISCORD_CLIENT_ID` — Discord application ID (used to register slash commands).
- `DISCORD_GUILD_ID` — optional development guild for fast command registration.
- `DATABASE_URL` — PostgreSQL connection string.

Set these in the host's secret/environment settings. Do not add a real `.env` file to Git.

### Docker

Build from the repository root:

```bash
docker build -t noise-bot .
docker run -d --name noise-bot --restart unless-stopped --env-file .env noise-bot
```

The container needs outbound HTTPS/WebSocket access to Discord and outbound database connectivity.

### VPS with systemd

1. Install Node.js 20+ and npm 10+.
2. Clone the repository and create a protected `.env` file outside version control.
3. Run `npm install`, `npm run db:generate`, `npm run db:push` and `npm run build:bot`.
4. Run the worker with `npm --workspace @noise-bot/bot run start` under a dedicated unprivileged Linux user.
5. Configure systemd restart-on-failure and inspect logs with `journalctl`.

Keep the token readable only by the service account. Use a database backup plan before production use.

## Dashboard

Vercel can host the Vite dashboard as a static site using:

- Root directory: `apps/dashboard` only if the build does not require root workspace packages; otherwise configure the repository root as the project root.
- Build command: `npm run build:dashboard`
- Output directory: `apps/dashboard/dist` when building from repository root, or `dist` when building from `apps/dashboard`.

The current dashboard is a frontend preview only. It has no Discord OAuth, authenticated API or live guild data. Do not expose bot tokens in browser environment variables. Add a trusted server-side API and OAuth session layer before enabling dashboard moderation actions.

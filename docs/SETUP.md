# Local setup

## Discord application

1. Create an application in the Discord Developer Portal and add a bot.
2. Configure the bot token, application ID and OAuth2 client secret in server-side environment variables.
3. Add the redirect URI `https://YOUR_DASHBOARD_DOMAIN/api/auth/discord` under OAuth2 > Redirects.
4. Invite the bot with `bot` and `applications.commands` scopes.
5. Grant the bot only the permissions needed for the features in use: View Channels, Send Messages, Read Message History, Manage Messages, Moderate Members, Kick Members, Ban Members, Manage Channels, Manage Roles and Move Members. Do not grant Administrator by default.
6. Enable **Message Content Intent** and **Server Members Intent** in the Developer Portal only if using the corresponding features.

## Environment

Copy `.env.example` and configure:

- `DISCORD_TOKEN` — bot token.
- `DISCORD_CLIENT_ID` — application ID.
- `DISCORD_CLIENT_SECRET` — OAuth2 client secret.
- `DISCORD_GUILD_ID` — server managed by the dashboard.
- `DATABASE_URL` — pooled PostgreSQL connection string shared by bot and dashboard.
- `DATABASE_URL_UNPOOLED` — direct PostgreSQL connection string for migrations where required.
- `SESSION_SECRET` — random secret of at least 32 characters.
- `APP_URL` — exact dashboard origin, without a trailing slash.
- `ENABLE_MESSAGE_CONTENT_INTENT` — set true only after enabling Message Content Intent in the portal.
- `ENABLE_GUILD_MEMBERS_INTENT` — set true only after enabling Server Members Intent in the portal.
- `TICKET_SUPPORT_ROLE_ID` — optional role that receives visibility in new support tickets.

Never use a `VITE_` prefix for secrets.

## Install and run

Requires Node.js 26+ and PostgreSQL.

```bash
cp .env.example .env
npm install
npm run db:generate
npm run db:migrate
npm run deploy:commands
npm run dev:bot
```

The worker registers slash commands on startup. Set `DISCORD_GUILD_ID` for immediate guild-only registration during development; global command registration can take time to propagate.

## Dashboard development

Use `vercel dev` from the repository root to run the Vite frontend and `/api` handlers together. Set `APP_URL=http://localhost:3000` and register `http://localhost:3000/api/auth/discord` as a redirect URI for a separate development OAuth app.

## Automatic server setup

On first successful startup with Manage Channels permission, Noise Bot creates missing `COMMUNITY` and `STAFF LOGS` categories and the public utility and private logging channels documented in the README. It posts a utility message once per channel and records message IDs. Existing channels are reused. It enables default daily greetings at 08:00 and 19:00 Asia/Kolkata only if no previous daily-greeting setting exists.

## Database

Prisma migrations are versioned under `packages/database/prisma/migrations`. Run `npm run db:migrate` before first production start. Render's Docker startup applies pending migrations before starting the worker. Use `npm run db:push` only for local schema iteration, not as a production migration strategy.

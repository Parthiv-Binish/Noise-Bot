# Local setup

## Discord application

1. Create an application in the Discord Developer Portal and add a bot.
2. Copy the bot token, Application ID and OAuth2 client secret into the environment variables described below.
3. Add the redirect URI `https://YOUR_VERCEL_DOMAIN/api/auth/discord` under OAuth2 > Redirects.
4. No privileged Gateway intents are required by the current bot. It reads message authors and IDs for cleanup without reading message content. Do not enable privileged intents unless a future feature explicitly needs them.
5. Invite the bot with `bot` and `applications.commands` scopes. Grant only the permissions required by the commands: View Channels, Read Message History, Send Messages, Manage Messages, Moderate Members, Kick Members and Ban Members.

## Environment

Set these server-side variables. Never use a `VITE_` prefix for secrets.

- `DISCORD_TOKEN` — bot token.
- `DISCORD_CLIENT_ID` — Discord application ID.
- `DISCORD_CLIENT_SECRET` — OAuth2 client secret for that same application.
- `DISCORD_GUILD_ID` — the server the dashboard manages.
- `DATABASE_URL` — pooled PostgreSQL connection string shared by bot and dashboard runtime.
- `DATABASE_URL_UNPOOLED` — direct PostgreSQL connection string used by Prisma schema pushes and migrations.
- `SESSION_SECRET` — random secret with at least 32 characters.
- `APP_URL` — exact HTTPS origin of the dashboard, without a trailing slash.

## Install and run the bot

Requires Node.js 26+ and PostgreSQL.

```bash
cp .env.example .env
npm install
npm run db:generate
npm run db:push
npm run deploy:commands
npm run dev:bot
```

On startup, the bot automatically registers its slash commands. Set `DISCORD_GUILD_ID` for immediate guild-only registration during setup; omit it to register global commands (which can take time to propagate).

## Dashboard development

The dashboard uses Vercel Node functions for its API routes. Use `vercel dev` from the repository root to run the Vite frontend and `/api` handlers together locally. Set `APP_URL=http://localhost:3000` for local testing and add `http://localhost:3000/api/auth/discord` as a Discord OAuth redirect URI for a separate development OAuth app.

## Access policy

Discord OAuth identifies the user. The API then checks that the user is a member of `DISCORD_GUILD_ID` and has Manage Server, Administrator, or is the server owner. This check runs on each protected API request. Dashboard moderation actions also enforce action-specific permissions, role hierarchy, same-origin requests and explicit confirmation before writing an audit record.

## Database

The bot uses Prisma. The dashboard API reads the same `ModerationCase` and `AuditEvent` tables using Neon's serverless Postgres driver. Run `npm run db:migrate` before the first production bot start. The versioned SQL migration is in `packages/database/prisma/migrations`; `npm run db:push` is available for local schema iteration.

# Noise Bot

Discord server management bot with moderation commands, PostgreSQL case history, and a Discord-authenticated moderation dashboard.

## Current features

### Discord bot
- `/ping`, `/warn`, `/warnings`, `/timeout`, `/kick`, `/ban`, `/purge-user`, and `/voice-disconnect` (registered automatically when the bot starts).
- `/voice-disconnect` moves one selected member out of a chosen voice/stage channel, or previews and confirms disconnecting all eligible members in that channel. Requires Move Members permission; actions are recorded in moderation cases and the `🛠〢ᴍᴏᴅꜱ-logs` channel.
- Permission and role-hierarchy checks for member moderation.
- User purge can scan the current channel or accessible server text channels, has a configurable global scan limit, previews matches, requires confirmation from the initiating moderator, and records counts without storing message contents.
- Prisma persistence for moderation cases and audit events.

### Dashboard and API
- Discord OAuth2 sign-in with state validation and an HMAC-signed, HttpOnly, Secure, SameSite=Lax session cookie.
- Each protected API request checks current guild membership and requires server owner, Manage Server, or Administrator access.
- Live Discord server overview (member estimate, channel count, role count).
- Dashboard actions for warn, timeout, kick and ban, with explicit confirmation, server-side permission and role-hierarchy checks, and audit records.
- Moderation case history and audit log backed by the same PostgreSQL database as the bot.
- Vercel Node API routes and React/Vite frontend.

## Repository layout

- `apps/bot` — Discord gateway worker and slash commands.
- `apps/dashboard` — React + Vite dashboard.
- `api` — Vercel serverless API routes.
- `lib/server` — server-only Discord session and authorization helpers.
- `packages/database` — Prisma schema and migrations.
- `docs` — setup, deployment and security notes.

## Local setup

Requirements: Node.js 22.12+, npm 10+, PostgreSQL and a Discord application.

```bash
cp .env.example .env
npm install
npm run db:generate
npm run db:push
npm run deploy:commands
npm run dev:bot
```

Set all required values from `.env.example`. Never commit secrets. Run the dashboard and API together using `vercel dev` from the repository root.

## Vercel configuration

The dashboard project uses the repository root:
- Install command: `npm install`
- Build command: `npm run build:dashboard`
- Output directory: `apps/dashboard/dist`
- Node.js runtime: 24.x

The bot is a persistent Discord Gateway worker and must run on a VPS or background worker. Do not deploy it as a serverless request handler.

## Not yet implemented

- Dashboard member search and role management.
- Anti-raid detection, automated content moderation, tickets, scheduled cleanup and quarantine.
- Live member search and role-management tools.

Dashboard moderation writes require a same-origin request, action-specific Discord permissions, role-hierarchy checks, explicit confirmation and an audit record. Keep new write features behind the same controls.

## Security

See [docs/SECURITY.md](docs/SECURITY.md), [docs/SETUP.md](docs/SETUP.md), and [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

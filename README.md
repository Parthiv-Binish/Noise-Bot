# Noise Bot

Discord server management bot with moderation commands, PostgreSQL case history, and a Discord-authenticated moderation dashboard.

## Current features

### Discord bot
- Slash commands: `/ping`, `/warn`, `/warnings`, `/timeout`, `/untimeout`, `/kick`, `/ban`, `/unban`, `/purge-user`, and `/self-role`, and `/role-panel`.
- Permission and role-hierarchy checks, moderation cases and audit records.
- User-message cleanup with channel/server scope, date filters, scan cap, preview and moderator confirmation.
- Configurable banned-word, link, message-burst and repeated-message auto-moderation.
- Temporary voice rooms created from a configured lobby and removed when empty.
- One-time and hourly/daily/weekly recurring scheduled posts from the persistent PostgreSQL queue; announcement-channel posts are cross-published.

### Dashboard and API
- Discord OAuth2 sign-in and permission-checked server access.
- Live server overview, moderation cases and audit history.
- Moderation actions including unban and remove timeout.
- Publish posts/announcements, create roles and channels, assign/remove roles, and configure self-service roles and publish interactive role-button panels.
- Auto-moderation rules, temporary voice configuration, scheduled posts.
- Member search, bulk timeout/kick/ban, message edit/delete tools, and user-message cleanup by date and channel.
- Persistent automation settings and scheduled-message queue in PostgreSQL.
- Private support tickets with channel-level access controls, creator/moderator close controls and persistent status.
- Private member reports, community suggestions and interactive button polls stored in PostgreSQL.
- Message-based XP, level-up announcements and `/leaderboard`.
- `/mod-note` stores staff-only member notes in the Community Hub.
- Configurable automatic join roles, managed through Discord or the web dashboard.
- Timed giveaways with button entry, persistent entries and automatic random winner announcement.
- Web Community Hub for reviewing tickets, reports, suggestions, appeals, polls and giveaways.
- Web controls for daily greetings/birthday announcements and temporary private voice guest access with automatic expiry.
- `/appeal` submissions tied to a member's own moderation case.
- Mention-spam deletion and configurable join-burst raid alerts; join/leave and message edit/delete metadata logs.

**Important Discord setup:** Auto-moderation requires the **Message Content Intent** to be enabled in Discord Developer Portal (Bot → Privileged Gateway Intents). The bot also needs View Channel, Read Message History, Manage Messages, Manage Channels and Move Members permissions for the relevant features. After enabling the intent, set `ENABLE_MESSAGE_CONTENT_INTENT=true` in Render and redeploy/restart the worker. Without that environment variable, the bot stays online but cannot inspect message text.

**Hosting limitation:** Render Free services can sleep when idle. A sleeping worker cannot process gateway events or deliver scheduled posts until it wakes. Uptime monitoring may reduce sleeping but does not guarantee uninterrupted operation.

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

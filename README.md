# Noise Bot

Noise Bot is a Discord community management system with a persistent Discord Gateway worker, PostgreSQL-backed moderation and community records, and a Discord OAuth-protected React dashboard.

## What is included

### Moderation and protection
- `/warn`, `/warnings`, `/timeout`, `/untimeout`, `/kick`, `/ban`, `/unban`, and `/tempban` with persistent case history.
- `/purge-user` with bounded scanning, scope/date filters, preview and moderator confirmation.
- `/voice-disconnect` for a selected member or all eligible members in a voice/stage channel.
- `/lockdown` and `/unlockdown` with saved @everyone send-message permission snapshots.
- Multilingual built-in profanity detection (English, Malayalam, Manglish, Hindi/Hinglish, Tamil and Telugu), persistent per-server custom words, link filtering, message bursts, repeated messages and mention spam.
- Join-burst alerts; lockdown is moderator-triggered and does not automatically ban members.

### Voice and server management
- `/vc-access invite|remove` for temporary private voice-channel permissions with persistent expiry recovery.
- Temporary voice rooms from a configured lobby; empty rooms are deleted.
- Dashboard voice disconnect and temporary guest access controls.
- Role and channel creation, role assignment, approved self-service role lists and interactive role panels.
- Moderator duty panels.

### Community systems
- Welcome rule DMs, automatic join roles, member join/leave metadata logs.
- Daily morning/evening messages (default 08:00 and 19:00 Asia/Kolkata) and birthday wishes.
- Appreciation messages, announcements and recurring scheduled posts.
- Private tickets with staff claim/unclaim and transcript export, suggestions, reports, polls, appeals, giveaways, moderator notes, XP and leaderboards.

### Dashboard
- Discord OAuth2 with signed HttpOnly sessions and per-request server permission checks.
- Overview with live Discord data and a worker heartbeat, plus 7-day activity analytics.
- Moderation cases, audit history, member search, role/channel tools and bounded message cleanup.
- AutoMod settings and multilingual custom-word dictionary.
- Temporary voice access, voice operations, scheduled posts, configuration snapshots/restore and community management.

## Automatic server setup

When the bot first connects to a server, it reconciles these utility channels if they do not already exist:

**COMMUNITY**
- `#welcome`
- `#rules`
- `#announcements`
- `#bot-commands`
- `#community`
- `#support`

**STAFF LOGS**
- `#mod-logs`
- `#server-logs`
- `#bot-status`

The staff category is private to the bot and roles with Administrator, Manage Server, Manage Channels, Manage Messages, Moderate Members, Ban Members or Kick Members permissions. The bot posts a one-time utility message in each public utility channel and stores message IDs to avoid reposting on restart. Existing channels are reused rather than duplicated. Daily greetings are enabled by default for a newly initialized server, using `#community`, 08:00 and 19:00 India time; existing settings are preserved. A safe baseline profanity and spam filter is enabled on first setup; existing explicit moderation settings are preserved.

## Architecture

- `apps/bot` — Discord Gateway worker and slash commands.
- `apps/dashboard` — React + Vite dashboard.
- `api` — Vercel serverless API routes.
- `lib/server` — OAuth, session and authorization helpers.
- `packages/database` — Prisma schema and versioned SQL migrations.
- `scripts/migrate-and-start.mjs` — applies migrations before the worker starts.

The bot must run as a persistent worker or VPS process. Do not deploy the Gateway worker as a serverless function. The dashboard API consolidates related routes into 11 Vercel functions to remain within the Hobby plan limit of 12; CI enforces this limit.

## Local setup

Requirements: Node.js 26+, npm 10+, PostgreSQL and a Discord application.

```bash
cp .env.example .env
npm install
npm run db:generate
npm run db:migrate
npm run dev:bot
```

Use `vercel dev` from the repository root to run the dashboard and API together. See [docs/SETUP.md](docs/SETUP.md) and [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Privileged Discord intents

Enable **Message Content Intent** in the Discord Developer Portal and set `ENABLE_MESSAGE_CONTENT_INTENT=true` on the worker for profanity/link filtering, content-based spam checks and XP. Enable **Server Members Intent** and set `ENABLE_GUILD_MEMBERS_INTENT=true` for join/leave events, welcome DMs, auto roles and join-burst detection. Keep these environment flags false until the corresponding intent is enabled in the portal; Discord may reject a connection that requests an unapproved privileged intent.

## Hosting and reliability

The scheduler, temporary permission expiry and worker heartbeat are persisted in PostgreSQL and recover after a worker restart. Discord sends and database commits cannot form one atomic transaction, so scheduled delivery is at-least-once in the narrow case of a crash after Discord accepts a message but before the database records success.

Render Free may sleep or restart. During downtime, Gateway moderation, voice controls and scheduled delivery are unavailable; scheduled jobs retry after the worker returns. For continuous moderation and exact-time automation, use an always-on worker plan or VPS with restart-on-failure and database backups.

## Security

- Do not grant Administrator to the bot by default.
- Grant only the permissions needed for the enabled features.
- All destructive actions check permissions and role hierarchy, and are audited.
- Bulk purge is bounded and requires preview/confirmation; Discord bulk deletion cannot delete messages older than 14 days.
- Message bodies are not stored in audit logs.
- Keep bot tokens, OAuth secrets, session keys and database URLs server-side. Never commit `.env`.

# Noise Bot

Custom Discord server management bot with slash commands, persistent moderation records and a web dashboard foundation.

## Included in this repository

- Discord.js v14 bot: `/ping`, `/warn`, `/warnings`, `/timeout`, `/kick`, `/ban`, `/purge-user`.
- PostgreSQL + Prisma schema for moderation cases and audit events.
- Confirm-before-delete workflow for current-channel user-message cleanup.
- React + Vite responsive dashboard shell.
- Setup, feature roadmap and security documentation.

## Structure

- `apps/bot` — Discord bot and slash-command registration.
- `apps/dashboard` — React + Vite dashboard starter.
- `packages/database` — Prisma schema and shared database client.
- `docs` — setup, security and feature roadmap.

## Quick start

Requirements: Node.js 20+, npm 10+, PostgreSQL and a Discord application.

```bash
cp .env.example .env
npm install
npm run db:generate
npm run db:push
npm run deploy:commands
npm run dev:bot
```

Configure `DISCORD_TOKEN`, `DISCORD_CLIENT_ID`, optional `DISCORD_GUILD_ID` and `DATABASE_URL` in `.env`. See [docs/SETUP.md](docs/SETUP.md) for the Developer Portal setup. Run the dashboard with `npm run dev:dashboard`.

## Message cleanup behavior

`/purge-user` scans a bounded number of recent messages in the current text channel, previews the matches and requires a second confirmation from the moderator who started the operation. It bulk-deletes eligible messages and individually deletes messages older than Discord's 14-day bulk-delete window. Cross-channel cleanup is not enabled in this release.

## Dashboard status

The dashboard is currently a frontend shell. Discord OAuth, authenticated API routes, live guild data and dashboard write controls are not implemented yet. It does not display fabricated server metrics.

## Safety principles

- Least-privilege permissions; never require Administrator by default.
- Check moderator permissions, bot permissions and role hierarchy.
- Preview and confirm destructive operations.
- Record moderator, target, reason, scope and result; do not log deleted message bodies.
- Keep secrets in environment variables, never in Git.

See [docs/FEATURES.md](docs/FEATURES.md) for the roadmap and [docs/SECURITY.md](docs/SECURITY.md) for safeguards.

## License

No license has been selected. All rights reserved by default until the repository owner adds one.

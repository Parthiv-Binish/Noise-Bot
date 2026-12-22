# Noise Bot

A custom Discord server management and moderation platform with slash commands and a web dashboard.

## Product direction

Noise Bot is designed for one owner-managed Discord server first, with a multi-server-ready architecture. Features should be configurable per guild, permission-gated, auditable, and safe by default.

## Core feature roadmap

### 1. Advanced moderation
- Warn, warning history, notes, timeout, kick, ban, temporary ban and unban.
- Case IDs, moderator attribution, reason, timestamps and searchable case history.
- Bulk user-message cleanup by channel or across accessible text channels.
- Cleanup filters: user, date range, channel, attachment-only, links-only, keyword (optional).
- Dry-run preview, explicit confirmation, progress, cancellation and audit summary.
- Message cleanup must respect Discord's 14-day bulk-delete restriction; older messages require individual deletion with API-aware rate-limit handling.
- Slowmode, channel lock/unlock, server lockdown and quarantine role workflows.

### 2. Anti-raid and automoderation
- Join-rate spike detection and configurable raid thresholds.
- New-account-age checks, mention spam, repeated messages, invite/link filters.
- Configurable word/regex rules with actions: log, delete, warn, timeout or quarantine.
- Raid mode: pause invites, restrict new members, enable verification and notify staff.
- Allowlist for trusted roles, channels, domains and users.
- Every automatic action includes a reason and audit record.

### 3. Member management
- User profile card: join date, account age, roles, warnings, cases and recent moderation events.
- Join/leave history and nickname/role change logs.
- Temporary roles, scheduled role expiry and role menus.
- Welcome messages, onboarding prompts and autoroles.
- Staff notes visible only to authorized moderators.

### 4. Tickets and support
- Configurable ticket panels and categories.
- Claim, assign, close, reopen, transcript and staff-only notes.
- Ticket response-time metrics and feedback rating.
- Permission-safe private ticket channels.

### 5. Server operations
- Separate log destinations for moderation, members, messages, roles and channels.
- Channel/role configuration snapshots and backup/restore with preview.
- Scheduled announcements, recurring reminders and event countdowns.
- Temporary voice channels (join-to-create) and cleanup.
- Giveaway and community event tools.

### 6. Dashboard and analytics
- Discord OAuth2; verify Manage Server/Administrator permission on every guild operation.
- Live overview, moderation queue, case search and member lookup.
- Visual automod rule builder and audit log.
- Per-feature enable/disable switches and configurable thresholds.
- Charts for joins, leaves, moderation actions and ticket volume.

## Message cleanup command proposal

**/purge-user**

Options:
- **member**: target member (required)
- **scope**: current channel or all accessible text channels
- **after / before**: optional date bounds
- **limit**: optional maximum messages to scan/delete
- **attachments**: optional only messages with attachments
- **links**: optional only messages containing links
- **dry_run**: preview without deleting

Safety:
- Require Manage Messages; cross-channel mode additionally checks the bot's View Channel, Read Message History and Manage Messages permissions in every channel.
- Show estimated count and scope, then require a second confirmation.
- Never silently delete; provide progress and final deleted/skipped/failed counts.
- Use bulk deletion only for eligible messages within Discord's 14-day window, in batches of at most 100. Delete older messages individually and obey live API rate-limit responses.
- Log who requested the cleanup, target, scope, filters, counts and result. Do not store message bodies in audit logs.

## Suggested command groups

- Moderation: /warn, /warnings, /note, /timeout, /untimeout, /kick, /ban, /tempban, /unban, /purge, /purge-user
- Safety: /lockdown, /unlockdown, /slowmode, /quarantine, /raidmode
- Member tools: /userinfo, /case, /history, /role, /temprole
- Operations: /ticket, /announce, /backup, /restore, /poll, /remind

## Delivery order

1. Foundation: bot runtime, database migrations, OAuth dashboard, permission checks and audit trail.
2. Moderation: cases, warnings, temp actions and safe message cleanup.
3. Safety: automod, anti-spam, anti-raid and lockdown.
4. Community: tickets, role menus, onboarding and announcements.
5. Operations: backups, analytics, scheduled jobs and integrations.

## Technical principles

- Node.js + discord.js for the bot/API; React + Vite for the dashboard; PostgreSQL for durable state.
- No hardcoded guild IDs, channels, role IDs, secrets or configuration.
- Least-privilege bot permissions; never require Administrator by default.
- Check both the invoking moderator's permissions and the bot's effective permissions.
- Parse Discord rate-limit responses rather than hardcoding API limits.
- Use idempotent jobs, structured logs, migrations and tests for destructive actions.
- Keep tokens and OAuth secrets in deployment environment variables only.

## Current repository state

Initial project specification. Implementation files and deployment configuration are to be added in subsequent commits.

# Noise Bot feature roadmap

## Implemented in the current foundation
- Slash commands: /ping, /warn, /warnings, /timeout, /kick, /ban and /purge-user.
- User-message cleanup supports channel or server scope, bounded history scans, date_after/date_before filters, preview, moderator confirmation and audit metadata.
- Dashboard Discord OAuth, guild permission checks, overview, moderation cases, audit history and warn/timeout/kick/ban actions.
- Dashboard server operations: send channel posts, publish messages to announcement channels, create roles, assign/remove roles, create text/announcement/category/voice channels, and set voice user limits.
- Persistent moderation cases and audit metadata in PostgreSQL.

## Remaining feature work
- Full purge dashboard workflow with date range, author, channel, keyword filters, pagination/progress and cancellation.
- Role panels with interactive buttons/select menus and self-service role assignment.
- Temporary voice rooms with join-to-create, ownership controls and automatic cleanup.
- Auto moderation: banned words/phrases, spam, repeated messages, invite/link rules, mention limits, allowlists and configurable actions.
- Scheduled announcements, reusable post templates, embeds, attachments and announcement history.
- Welcome/onboarding, auto roles, tickets, transcripts, polls, reminders and community utilities.
- Member directory/search, warning escalation/expiry, moderator notes, appeals, richer analytics, configuration snapshots and emergency lockdown.

All destructive actions must be permission-checked, clearly confirmed and audited. Avoid storing message contents in logs. Discord bulk deletion is limited to messages newer than 14 days; older eligible messages require individual deletion and may be rate-limited. Features listed under Remaining are planned, not yet available.

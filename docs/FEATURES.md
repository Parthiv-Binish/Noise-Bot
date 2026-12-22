# Noise Bot feature roadmap

## Starter scope
- /ping, /warn, /warnings, /timeout, /kick, /ban and /purge-user.
- Persistent moderation cases in PostgreSQL.
- Current-channel message cleanup with bounded scan, preview and confirmation.
- React dashboard shell (not yet OAuth-connected).

## Next: moderation
- Infraction expiry/escalation, moderator notes, member timeline and case search.
- Temporary bans, appeal flow and cross-channel Smart Purge with per-channel permission checks, progress and cancellation.

## Next: protection
- Join-rate/young-account detection, mention and repeated-message spam filters, invite/link rules, allowlists, quarantine and emergency lockdown.

## Next: community
- Ticket panels, assignment, transcripts, role menus, welcome/onboarding, temporary roles, announcements, polls and reminders.

## Next: dashboard and operations
- Discord OAuth2, guild authorization, live case search, automod builder, audit timeline, verified analytics and configuration snapshots.

Every destructive action must be explicit, permission-checked, confirmed and audited. Avoid hardcoded guild configuration and avoid storing message contents in logs.

# Noise Bot feature status

## Implemented

### Moderation
- Warn, active warning history with 30-day expiry, configurable warning escalation timeout, timeout, untimeout, kick, ban, unban and temporary bans with scheduled unban recovery.
- Persistent moderation cases and audit metadata.
- User-message purge with channel/server scope, date filters, bounded scan, preview and confirmation.
- Voice disconnect for one member or all eligible members in a selected voice/stage channel.
- Reversible server text-channel lockdown with saved @everyone SendMessages permission state.
- Dashboard moderation actions, member search and role-hierarchy checks.

### Auto moderation
- Built-in profanity dictionary covering English, Malayalam script, Manglish, Hindi/Hinglish, Tamil and Telugu.
- Per-server persistent custom blocked words managed in Discord and the web dashboard.
- Link filtering, message burst detection, repeated-message filtering and mention-spam detection.
- Join-burst alerts. No automatic mass bans are applied.
- Staff/server event metadata logs. Message contents are not stored in audit metadata.

### Voice
- Temporary VC guest grants with persistent expiry and restart recovery.
- Permission-safe grant removal that clears only the temporary Connect/ViewChannel bits.
- Temporary voice rooms from a configured lobby and empty-room cleanup.
- Dashboard voice disconnect and temporary guest access controls.

### Community
- Welcome rules DMs and configurable automatic join role.
- Daily greetings and birthday wishes with India-time defaults.
- Appreciation messages, announcements and persistent one-time/recurring scheduled posts.
- Private tickets with staff claim/unclaim and text transcript export to private server logs, suggestions, reports, polls, appeals, giveaways, moderator notes, XP and leaderboards.
- Self-service roles, interactive role panels and moderator duty panels.

### Dashboard and operations
- Discord OAuth2, signed HttpOnly sessions and server authorization checks.
- Server overview, cases, audit history, member search, cleanup tools and 7-day activity analytics.
- Role/channel management, community hub, AutoMod settings, blocked-word management, voice operations and scheduled posts.
- Worker heartbeat, persistent scheduled job retry state, scheduled moderation actions and configuration snapshots/restore.
- Idempotent utility channel setup and one-time utility messages.

## Required external setup
- Enable Message Content Intent in Discord Developer Portal and set `ENABLE_MESSAGE_CONTENT_INTENT=true` for text-content AutoMod and XP.
- Enable Server Members Intent and set `ENABLE_GUILD_MEMBERS_INTENT=true` for member join/leave, welcome DM, auto-role and raid join-burst events.
- Grant the bot View Channels, Send Messages, Read Message History, Manage Messages, Moderate Members, Kick Members, Ban Members, Manage Channels, Manage Roles and Move Members only as required by enabled features.
- Configure Discord OAuth redirect URI and server-side environment variables.
- Keep the Render worker awake for continuous gateway events and timely scheduled delivery.

## Known limitations
- Anti-raid currently alerts on join bursts; it does not automatically quarantine or mass-ban members. Use the reversible moderator-triggered `/lockdown` control.
- AutoMod rate windows are in-memory and reset on worker restart; persistent moderation cases remain in PostgreSQL.
- Discord message send and database acknowledgement cannot be atomic. Scheduled delivery uses claim/retry recovery and is at-least-once in the crash-after-send edge case.
- Automatic quarantine/raid lockdown is not enabled; join-burst detection alerts staff, who can run the reversible `/lockdown` command. Analytics are operational counts and daily trends, not a full historical BI suite.
- Render Free is not an always-on production worker. A sleeping worker cannot process real-time Discord events.

All destructive actions must remain permission-checked, bounded where applicable, confirmed and audited.

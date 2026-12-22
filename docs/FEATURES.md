# Noise Bot feature status

## Implemented in the current branch
- Slash commands: /ping, /warn, /warnings, /timeout, /untimeout, /kick, /ban, /unban and /purge-user, /self-role and /role-panel.
- Permission and role-hierarchy checks, case history and audit metadata.
- User-message cleanup from slash command with channel/server scope, date filters, scan cap, preview and confirmation.
- Dashboard OAuth, guild permission checks, overview, moderation cases and audit history.
- Dashboard moderation actions: warn, timeout, kick, ban, untimeout and unban.
- Send channel posts and publish announcement-channel messages.
- Create roles, assign/remove roles, create text/announcement/category/voice channels.
- Configurable banned-word, link, message-burst and repeated-message deletion. Message bodies are not written to the audit database.
- Temporary voice rooms from a configured lobby; empty rooms are deleted.
- Persistent scheduled message queue with one-time and hourly/daily/weekly recurring posts, dashboard scheduling/cancellation and announcement cross-publishing.
- Dashboard member search, bulk timeout/kick/ban, message edit/delete tools, and user-message deletion by user, channel and date range.
- Self-service role allowlist managed from the dashboard, `/self-role` toggles and `/role-panel` interactive role buttons.
- Repeated-message detection in addition to burst and link filtering.
- Persistent GuildSettings and ScheduledMessage database tables.\n- Private `/ticket open` and `/ticket close` workflows with private channels, close buttons and persistent ticket records.\n- `/suggest` and `/report` create persistent community records; report content is private to staff through the authenticated dashboard.\n- `/poll` creates button polls with persistent votes; members may change their vote.\n- `/appeal` accepts appeals only from the member named in the referenced moderation case.\n- `/giveaway` creates timed giveaways with persistent button entries and automatic random winner announcements.\n- Message XP, cooldowns, level-up announcements and `/leaderboard`.\n- Community Hub in the web dashboard to review tickets, reports, suggestions, appeals, polls and giveaways.\n- Dashboard settings for morning/evening greetings and birthday announcement channel/times.\n- Dashboard temporary VC guest grants with 1-minute to 24-hour expiry; existing explicit member overwrites are rejected to preserve permissions.\n- Mention-spam protection and join-burst alerts; member join/leave and message edit/delete metadata logs.

## Requires external setup
- Enable **Message Content Intent** under Discord Developer Portal → Bot → Privileged Gateway Intents, then set `ENABLE_MESSAGE_CONTENT_INTENT=true` in Render and redeploy the bot.
- Grant the bot Manage Messages, Manage Channels, Move Members, View Channel and Read Message History as needed.
- Set optional `TICKET_SUPPORT_ROLE_ID` in Render to grant a support role visibility inside new ticket channels.\n- Enable Message Content Intent and set `ENABLE_MESSAGE_CONTENT_INTENT=true` for text filtering and XP.\n- Keep the Render worker awake for continuous automod, voice events, giveaway completion and scheduled delivery. Render Free may sleep while idle.

## Remaining roadmap
- Self-service role panels and reaction/button role menus.
- Welcome/onboarding messages, auto roles and member join/leave logs.
- Tickets, transcripts, polls, reminders, appeals and moderator notes.
- Warning escalation/expiry, keyword-based purge, richer pagination/progress and cancellation.
- Embeds, attachments, reusable announcement templates and recurring schedules.
- Anti-raid detection, mention-spam rules, allowlists, quarantine and emergency lockdown.

All destructive actions must remain permission-checked, confirmed and audited. Discord bulk deletion is limited to messages newer than 14 days; older messages require individual deletion and may be rate-limited. Dashboard cleanup is bounded by a configurable scan cap (maximum 5,000 messages).

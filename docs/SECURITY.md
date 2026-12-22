# Security safeguards

- Do not grant Administrator by default. Use only the permissions needed by enabled commands.
- Check the invoking moderator's permission and the bot's channel permissions and role hierarchy.
- Destructive actions require a preview and a separate confirmation from the initiating moderator.
- Keep message cleanup bounded. Discord bulk deletion supports 2–100 messages and rejects messages older than 14 days; older messages must be individually deleted.
- Respect API rate-limit responses; do not hardcode request pacing or retry indefinitely.
- Audit actor, target, reason, scope and counts. Never store deleted message bodies in audit metadata.
- Keep tokens and database credentials in environment variables or a deployment secret manager. Never commit .env files.
- Dashboard is UI-only until OAuth2 and server-side authorization exist. Before write controls, implement state validation, CSRF protection, secure HttpOnly cookies, redirect allowlists and per-request guild permission checks.

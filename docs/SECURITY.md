# Security safeguards

- Do not grant Administrator by default. Use only permissions required by enabled commands.
- Validate both the invoking moderator's permissions and the bot's permissions.
- Enforce Discord role hierarchy for both the moderator and the bot before member actions.
- Destructive actions require a bounded preview and confirmation from the moderator who initiated the operation.
- Message cleanup is limited to the current channel and a bounded scan. Discord bulk deletion rejects messages older than 14 days; older messages are individually deleted and subject to API rate limits.
- Audit actor, target, reason, scope and counts. Never store deleted message bodies in audit metadata.
- Keep tokens and database credentials in environment variables or a deployment secret manager. Never commit `.env`.
- Use an unprivileged OS account for VPS deployment and restrict file permissions on environment files.
- Dashboard is UI-only until OAuth2 and server-side authorization exist. Before enabling write controls, implement OAuth state validation, CSRF protection, secure HttpOnly cookies, redirect allowlists and per-request guild permission checks.
- Treat logs as sensitive operational data; redact tokens and connection strings.

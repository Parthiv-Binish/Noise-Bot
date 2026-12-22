# Security safeguards

- Do not grant Administrator by default. Use only permissions required by enabled commands.
- Validate both the invoking moderator's permissions and the bot's permissions.
- Enforce Discord role hierarchy for both the moderator and the bot before member actions.
- Destructive bot actions require a bounded preview and confirmation from the moderator who initiated the operation.
- Message cleanup is limited to the current channel and a bounded scan. Discord bulk deletion rejects messages older than 14 days; older messages are individually deleted and subject to API rate limits.
- Audit actor, target, reason, scope and counts. Never store deleted message bodies in audit metadata.
- Dashboard OAuth uses a random state value, HMAC-signed session cookie, HttpOnly, SameSite=Lax and Secure cookies on HTTPS.
- Dashboard API verifies the signed session and re-checks current guild membership plus owner / Manage Server / Administrator access on every protected request.
- Dashboard moderation write routes enforce action-specific Discord permissions and role hierarchy, require same-origin requests, validate inputs, require explicit UI confirmation, and write case and audit records. Discord remains authoritative for the bot's role hierarchy and permissions.
- Keep Discord bot tokens, OAuth client secrets, session signing keys and database credentials in server-side environment variables or a deployment secret manager. Never use a `VITE_` prefix for secrets and never commit `.env`.
- Use an unprivileged OS account for VPS deployment and restrict file permissions on environment files.
- Treat logs as sensitive operational data; redact tokens, authorization headers, OAuth codes and connection strings.

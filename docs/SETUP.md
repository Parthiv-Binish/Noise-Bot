# Local setup

## Discord application
1. Create an application in the Discord Developer Portal and add a bot.
2. Copy the bot token and Application ID into .env as DISCORD_TOKEN and DISCORD_CLIENT_ID.
3. Enable Server Members Intent and Message Content Intent. Message Content is required for message-history scanning.
4. Invite with bot and applications.commands scopes. Grant only the permissions required by the commands: View Channels, Read Message History, Send Messages, Manage Messages, Moderate Members, Kick Members and Ban Members.

## Install and configure
Requires Node.js 20+ and PostgreSQL.

```bash
cp .env.example .env
npm install
npm run db:generate
npm run db:push
npm run deploy:commands
npm run dev:bot
```

Set DATABASE_URL to your PostgreSQL connection string. Set DISCORD_GUILD_ID during development for immediate guild command updates; omit it to register global commands.

The dashboard and authenticated OAuth API are not yet implemented. Do not deploy the dashboard as a live management console until server-side Discord authorization is added.

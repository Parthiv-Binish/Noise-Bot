import type { VercelRequest, VercelResponse } from "@vercel/node";
import { appUrl, clearOAuthState, discordConfig, issueSession, newOAuthState, readOAuthState, setOAuthState } from "../../lib/server/auth";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).end();
  }
  try {
    const canonicalHost = new URL(appUrl()).host;
    const requestHost = req.headers.host;
    const code = typeof req.query.code === "string" ? req.query.code : undefined;

    // OAuth state cookies are host-only. Always begin login on APP_URL so
    // the cookie is present when Discord returns to the configured callback.
    if (!code && requestHost && requestHost !== canonicalHost) {
      return res.redirect(302, `${appUrl()}/api/auth/discord`);
    }

    const config = discordConfig();
    const callback = `${appUrl()}/api/auth/discord`;
    if (!code) {
      const state = newOAuthState();
      setOAuthState(res, state);
      const params = new URLSearchParams({ client_id: config.clientId, redirect_uri: callback, response_type: "code", scope: "identify", state });
      return res.redirect(302, `https://discord.com/oauth2/authorize?${params.toString()}`);
    }
    const state = typeof req.query.state === "string" ? req.query.state : "";
    const storedState = readOAuthState(req);
    clearOAuthState(res);
    if (!state || !storedState || state !== storedState) return res.status(400).send("OAuth state validation failed. Please try signing in again.");

    const tokenResponse = await fetch("https://discord.com/api/v10/oauth2/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: config.clientId, client_secret: config.clientSecret, grant_type: "authorization_code", code, redirect_uri: callback })
    });
    if (!tokenResponse.ok) return res.status(401).send("Discord sign-in could not be completed.");
    const token = await tokenResponse.json() as { access_token: string };
    const userResponse = await fetch("https://discord.com/api/v10/users/@me", { headers: { Authorization: `Bearer ${token.access_token}` } });
    if (!userResponse.ok) return res.status(401).send("Could not retrieve your Discord account.");
    const user = await userResponse.json() as { id: string; username: string; global_name?: string | null; avatar?: string | null };

    const headers = { Authorization: `Bot ${config.botToken}` };
    const [guildResponse, memberResponse, rolesResponse] = await Promise.all([
      fetch(`https://discord.com/api/v10/guilds/${config.guildId}?with_counts=true`, { headers }),
      fetch(`https://discord.com/api/v10/guilds/${config.guildId}/members/${user.id}`, { headers }),
      fetch(`https://discord.com/api/v10/guilds/${config.guildId}/roles`, { headers })
    ]);
    if (!guildResponse.ok || !memberResponse.ok || !rolesResponse.ok) return res.status(403).send("Noise Bot cannot verify your server membership. Ensure the bot is in the configured server.");
    const guild = await guildResponse.json() as any;
    const member = await memberResponse.json() as any;
    const roles = await rolesResponse.json() as any[];
    const ids = new Set<string>(member.roles ?? []);
    const permissions = roles.filter((role) => role.id === guild.id || ids.has(role.id)).reduce((value, role) => value | BigInt(role.permissions), 0n);
    if (guild.owner_id !== user.id && (permissions & 8n) !== 8n && (permissions & 32n) !== 32n) return res.status(403).send("Access denied. You need Manage Server or Administrator permission.");
    issueSession(res, { userId: user.id, username: user.global_name || user.username, avatar: user.avatar ? `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.png` : null });
    return res.redirect(302, appUrl());
  } catch (error) {
    console.error("Discord OAuth error", error);
    return res.status(500).send("Discord sign-in is not configured correctly.");
  }
}

import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { VercelRequest, VercelResponse } from "@vercel/node";

const COOKIE_NAME = "noise_session";
const STATE_COOKIE = "noise_oauth_state";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;

type Session = { userId: string; username: string; avatar: string | null; exp: number };
type Access = { session: Session; guildId: string; member: any; guild: any; roles: any[] };

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}
function secret(): string {
  const value = required("SESSION_SECRET");
  if (value.length < 32) throw new Error("SESSION_SECRET must contain at least 32 characters.");
  return value;
}
function sign(value: string): string {
  return createHmac("sha256", secret()).update(value).digest("base64url");
}
function appendCookie(res: VercelResponse, cookie: string): void {
  const previous = res.getHeader("Set-Cookie");
  const values = Array.isArray(previous) ? previous.map(String) : previous ? [String(previous)] : [];
  res.setHeader("Set-Cookie", [...values, cookie]);
}
function cookieMap(req: VercelRequest): Record<string, string> {
  return Object.fromEntries((req.headers.cookie ?? "").split(";").map((part) => {
    const index = part.indexOf("=");
    if (index < 0) return ["", ""];
    const key = part.slice(0, index).trim();
    try { return [key, decodeURIComponent(part.slice(index + 1).trim())]; }
    catch { return [key, ""]; }
  }).filter(([key]) => key));
}
function secureCookie(name: string, value: string, maxAge: number): string {
  const secure = appUrl().startsWith("https://") ? "; Secure" : "";
  return `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly${secure}; SameSite=Lax; Max-Age=${maxAge}`;
}
function clearCookie(name: string): string {
  return secureCookie(name, "", 0);
}
export function newOAuthState(): string {
  return randomBytes(32).toString("base64url");
}
export function setOAuthState(res: VercelResponse, state: string): void {
  appendCookie(res, secureCookie(STATE_COOKIE, state, 900));
}
export function clearOAuthState(res: VercelResponse): void {
  appendCookie(res, clearCookie(STATE_COOKIE));
}
export function readOAuthState(req: VercelRequest): string | undefined {
  return cookieMap(req)[STATE_COOKIE];
}
export function issueSession(res: VercelResponse, session: Omit<Session, "exp">): void {
  const payload = Buffer.from(JSON.stringify({ ...session, exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS })).toString("base64url");
  appendCookie(res, secureCookie(COOKIE_NAME, `${payload}.${sign(payload)}`, SESSION_TTL_SECONDS));
}
export function clearSession(res: VercelResponse): void {
  appendCookie(res, clearCookie(COOKIE_NAME));
}
export function readSession(req: VercelRequest): Session | null {
  const raw = cookieMap(req)[COOKIE_NAME];
  if (!raw) return null;
  const [payload, signature] = raw.split(".");
  if (!payload || !signature) return null;
  const expected = new Uint8Array(Buffer.from(sign(payload)));
  const supplied = new Uint8Array(Buffer.from(signature));
  if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) return null;
  try {
    const session = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as Session;
    if (!session.userId || !session.exp || session.exp <= Math.floor(Date.now() / 1000)) return null;
    return session;
  } catch { return null; }
}
export function appUrl(): string {
  return required("APP_URL").replace(/\/$/, "");
}
export function discordConfig() {
  return {
    clientId: required("DISCORD_CLIENT_ID"),
    clientSecret: required("DISCORD_CLIENT_SECRET"),
    botToken: required("DISCORD_TOKEN"),
    guildId: required("DISCORD_GUILD_ID")
  };
}
export function sameOrigin(req: VercelRequest): boolean {
  const origin = req.headers.origin;
  return typeof origin === "string" && origin === appUrl();
}
async function discordGet(path: string, botToken: string) {
  const response = await fetch(`https://discord.com/api/v10${path}`, {
    headers: { Authorization: `Bot ${botToken}` }
  });
  if (!response.ok) throw new Error(`Discord API returned ${response.status}`);
  return response.json();
}
export async function requireDashboardAccess(req: VercelRequest, res: VercelResponse): Promise<Access | null> {
  const session = readSession(req);
  if (!session) {
    res.status(401).json({ error: "Sign in with Discord to continue." });
    return null;
  }
  const config = discordConfig();
  const [guild, member, roles] = await Promise.all([
    discordGet(`/guilds/${config.guildId}?with_counts=true`, config.botToken),
    discordGet(`/guilds/${config.guildId}/members/${session.userId}`, config.botToken),
    discordGet(`/guilds/${config.guildId}/roles`, config.botToken)
  ]);
  const roleIds = new Set<string>(member.roles ?? []);
  const permissions = (roles as any[])
    .filter((role) => role.id === guild.id || roleIds.has(role.id))
    .reduce((value, role) => value | BigInt(role.permissions), 0n);
  const owner = guild.owner_id === session.userId;
  const allowed = owner || (permissions & 8n) === 8n || (permissions & 32n) === 32n;
  if (!allowed) {
    res.status(403).json({ error: "You need Manage Server or Administrator permission in this server." });
    return null;
  }
  return { session, guildId: config.guildId, member, guild, roles };
}
export function handleMethod(req: VercelRequest, res: VercelResponse, method: string): boolean {
  if (req.method !== method) {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Allow", method);
    res.status(405).json({ error: "Method not allowed." });
    return false;
  }
  return true;
}

import { StrictMode, useEffect, useState } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { Activity, ShieldCheck, Users, MessageSquare, Settings, ArrowUpRight, Terminal, LockKeyhole, LogOut, RefreshCw, Hash, ScrollText, Server, ChevronRight, Filter, Trash2, Plus } from "lucide-react";
import "./style.css";
import { BotControls } from "./BotControls";

type User = { id: string; username: string; avatar: string | null };
type Guild = { id: string; name: string; icon?: string | null; memberCount: number | null; presenceCount: number | null; channelCount: number; roleCount: number; verificationLevel: number };
type Case = { id: string; caseNumber: number; targetId: string; moderatorId: string; type: string; reason: string; createdAt: string };
type Audit = { id: string; actorId: string; action: string; targetId: string | null; createdAt: string };
type BadWord = { id?: string; word: string; language: string; createdAt?: string };

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, { credentials: "same-origin", ...init });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`);
  return data as T;
}
function App() {
  const [user, setUser] = useState<User | null>(null);
  const [guild, setGuild] = useState<Guild | null>(null);
  const [cases, setCases] = useState<Case[]>([]);
  const [audit, setAudit] = useState<Audit[]>([]);
  const [tab, setTab] = useState("overview");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [dataWarning, setDataWarning] = useState("");
  const [targetId, setTargetId] = useState("");
  const [actionType, setActionType] = useState<"warn" | "timeout" | "kick" | "ban">("warn");
  const [actionReason, setActionReason] = useState("");
  const [actionMinutes, setActionMinutes] = useState("60");
  const [actionBusy, setActionBusy] = useState(false);
  const [actionMessage, setActionMessage] = useState("");
  const [builtins, setBuiltins] = useState<string[]>([]);
  const [customWords, setCustomWords] = useState<BadWord[]>([]);
  const [newWord, setNewWord] = useState("");
  const [newWordLanguage, setNewWordLanguage] = useState("custom");
  const [wordSearch, setWordSearch] = useState("");
  const [wordMessage, setWordMessage] = useState("");
  const [wordBusy, setWordBusy] = useState(false);


  async function load() {
    setRefreshing(true);
    setError("");
    setDataWarning("");
    try {
      const me = await api<{ authenticated: boolean; user?: User; guild?: { id: string; name: string; icon?: string | null } }>("/api/auth/me");
      if (!me.authenticated || !me.user) {
        setUser(null); setGuild(null); setCases([]); setAudit([]);
        return;
      }
      setUser(me.user);
      const [overview, caseData, auditData] = await Promise.allSettled([
        api<{ guild: Guild }>("/api/guild/overview"),
        api<{ cases: Case[] }>("/api/cases?limit=20"),
        api<{ events: Audit[] }>("/api/audit?limit=20")
      ]);
      if (overview.status === "fulfilled") setGuild(overview.value.guild);
      else setError(overview.reason instanceof Error ? overview.reason.message : "Could not load server data.");
      if (caseData.status === "fulfilled") setCases(caseData.value.cases);
      else setDataWarning(caseData.reason instanceof Error ? caseData.reason.message : "Moderation database unavailable.");
      if (auditData.status === "fulfilled") setAudit(auditData.value.events);
      else setDataWarning(auditData.reason instanceof Error ? auditData.reason.message : "Audit database unavailable.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to connect to Noise Bot.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }
  useEffect(() => { void load(); }, []);
  async function logout() {
    await api("/api/auth/logout", { method: "POST" });
    setUser(null); setGuild(null); setCases([]); setAudit([]);
  }
  async function submitModeration() {
    setActionMessage("");
    if (!window.confirm(`Confirm ${actionType.toUpperCase()} for Discord user ${targetId}?`)) return;
    setActionBusy(true);
    try {
      const result = await api<{ success: boolean; action: string; caseNumber: number | null }>("/api/moderation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetId, action: actionType, reason: actionReason, minutes: Number(actionMinutes) })
      });
      setActionMessage(`${result.action} completed · Case #${result.caseNumber ?? "—"}`);
      setActionReason("");
      await load();
    } catch (e) {
      setActionMessage(e instanceof Error ? e.message : "Moderation action failed.");
    } finally {
      setActionBusy(false);
    }
  }
  async function loadBadWords() {
    try {
      const result = await api<{ builtins: string[]; custom: BadWord[] }>("/api/badwords");
      setBuiltins(result.builtins);
      setCustomWords(result.custom);
    } catch (e) {
      setWordMessage(e instanceof Error ? e.message : "Could not load the profanity dictionary.");
    }
  }
  useEffect(() => { if (tab === "badwords" && user) void loadBadWords(); }, [tab, user]);
  async function addBadWord() {
    setWordBusy(true); setWordMessage("");
    try {
      await api("/api/badwords", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ word: newWord, language: newWordLanguage }) });
      setNewWord(""); setWordMessage("Word added to this server's filter."); await loadBadWords();
    } catch (e) { setWordMessage(e instanceof Error ? e.message : "Could not add word."); }
    finally { setWordBusy(false); }
  }
  async function removeBadWord(word: string) {
    if (!window.confirm(`Remove "${word}" from this server's custom filter?`)) return;
    setWordBusy(true); setWordMessage("");
    try {
      await api("/api/badwords", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ word }) });
      setWordMessage(`Removed "${word}" from the custom filter.`); await loadBadWords();
    } catch (e) { setWordMessage(e instanceof Error ? e.message : "Could not remove word."); }
    finally { setWordBusy(false); }
  }
  const nav = [
    { id: "overview", label: "Overview", icon: Activity },
    { id: "controls", label: "Bot controls", icon: Terminal },
    { id: "moderation", label: "Moderation", icon: ShieldCheck },
    { id: "badwords", label: "Bad words", icon: Filter },
    { id: "audit", label: "Audit log", icon: ScrollText },
    { id: "members", label: "Members", icon: Users },
    { id: "settings", label: "Configuration", icon: Settings }
  ];
  const actionPanel = <section className="action-panel">
    <div className="section-head"><div><h2>Take moderation action</h2><p>Actions are permission-checked, confirmed and written to the case history.</p></div></div>
    <div className="action-grid">
      <label>Discord user ID<input className="form-input" value={targetId} onChange={e => setTargetId(e.target.value)} placeholder="Enter the member's Discord ID"/></label>
      <label>Action<select className="form-input" value={actionType} onChange={e => setActionType(e.target.value as typeof actionType)}><option value="warn">Warn</option><option value="timeout">Timeout</option><option value="kick">Kick</option><option value="ban">Ban</option></select></label>
      {actionType === "timeout" && <label>Duration (minutes)<input className="form-input" type="number" min="1" max="40320" value={actionMinutes} onChange={e => setActionMinutes(e.target.value)}/></label>}
      <label className="action-reason">Reason<textarea className="form-input" rows={3} maxLength={500} value={actionReason} onChange={e => setActionReason(e.target.value)} placeholder="Explain why this action is being taken."/></label>
    </div>
    <div className="action-footer"><span>Permanent actions cannot be undone from this dashboard.</span><button className="action-submit" onClick={() => void submitModeration()} disabled={actionBusy || !/^\d{17,20}$/.test(targetId.trim()) || !actionReason.trim() || (actionType === "timeout" && (!Number.isInteger(Number(actionMinutes)) || Number(actionMinutes) < 1 || Number(actionMinutes) > 40320))}>{actionBusy ? "Processing…" : "Confirm action"}</button></div>
    {actionMessage && <div className={actionMessage.includes("completed") ? "action-success" : "error"}>{actionMessage}</div>}
  </section>;
  if (loading) return <main className="loading"><span className="mark">N</span><p>Connecting to Noise Bot…</p></main>;
  if (!user) return <main className="login-shell"><div className="login-card"><div className="brand"><span className="mark">N</span>NOISE<span className="muted">BOT</span></div><div className="login-art"><ShieldCheck size={42}/></div><small>COMMUNITY CONTROL CENTER</small><h1>One place to manage your server.</h1><p>Sign in with Discord. Access is limited to server owners and members with Manage Server or Administrator permission.</p>{error && <div className="error">{error}</div>}<a className="primary" href="/api/auth/discord">Continue with Discord <ChevronRight size={17}/></a><div className="login-foot"><LockKeyhole size={14}/> Secure Discord authorization · No bot token in the browser</div></div></main>;
  return <main className="shell">
    <aside className="sidebar">
      <div className="brand"><span className="mark">N</span>NOISE<span className="muted">BOT</span></div>
      <div className="label">CONNECTED SERVER</div>
      <div className="server"><b>{guild?.name || "Discord server"}</b><small>Live Discord connection</small></div>
      <nav>{nav.map(item => <button key={item.id} className={tab === item.id ? "active" : ""} onClick={() => setTab(item.id)}><item.icon/>{item.label}</button>)}</nav>
      <div className="secure"><LockKeyhole/> Permission-checked access</div>
    </aside>
    <section className="content">
      <header><div><small>SERVER MANAGEMENT / {tab.toUpperCase()}</small><h1>{tab === "overview" ? "Control center" : nav.find(x => x.id === tab)?.label}</h1><p>Live server information and moderation records from Discord and PostgreSQL.</p></div><div className="header-actions"><button className="icon-button" onClick={() => void load()} disabled={refreshing}><RefreshCw className={refreshing ? "spin" : ""}/></button><div className="profile">{user.avatar ? <img src={user.avatar} alt=""/> : <span className="avatar">{user.username.slice(0,1).toUpperCase()}</span>}<span>{user.username}</span></div><button className="icon-button" title="Sign out" onClick={() => void logout()}><LogOut/></button></div></header>
      {error && <div className="error">{error}</div>}
      {dataWarning && <div className="warning">{dataWarning} The Discord connection may be active while the database is still being configured.</div>}
      {tab === "controls" && <BotControls/>}
      {tab === "overview" && <>
        <section className="welcome"><div><span className="live-dot"></span> LIVE SERVER CONNECTION<h2>{guild?.name || "Your Discord server"}</h2><p>Discord API connection verified. Dashboard access is permission-checked on every request.</p></div><Server size={42}/></section>
        <div className="stats">
          <article><Users/><small>MEMBERS</small><strong>{guild?.memberCount?.toLocaleString() ?? "—"}</strong><em>Discord approximate count</em></article>
          <article><Hash/><small>CHANNELS</small><strong>{guild?.channelCount ?? "—"}</strong><em>Live channel count</em></article>
          <article><ShieldCheck/><small>MODERATION CASES</small><strong>{cases.length}</strong><em>Latest 20 records</em></article>
          <article><ScrollText/><small>AUDIT EVENTS</small><strong>{audit.length}</strong><em>Latest 20 records</em></article>
        </div>
        <div className="section-head"><div><h2>Recent moderation</h2><p>Latest recorded actions in this server.</p></div><button className="text-button" onClick={() => setTab("moderation")}>View all <ArrowUpRight size={15}/></button></div>
        <CaseTable cases={cases.slice(0,5)}/>
      </>}
      {tab === "moderation" && <>{actionPanel}<div className="section-head"><div><h2>Moderation cases</h2><p>Persistent case history from the connected database.</p></div></div><CaseTable cases={cases}/></>}
      {tab === "audit" && <><div className="section-head"><div><h2>Audit log</h2><p>Action metadata only. Message contents are not stored.</p></div></div><div className="table-wrap"><table><thead><tr><th>Action</th><th>Actor</th><th>Target</th><th>Time</th></tr></thead><tbody>{audit.map(event => <tr key={event.id}><td><span className="type">{event.action}</span></td><td>{event.actorId}</td><td>{event.targetId || "—"}</td><td>{new Date(event.createdAt).toLocaleString()}</td></tr>)}{!audit.length && <EmptyRow text="No audit events found or database is not connected yet."/>}</tbody></table></div></>}
      {tab === "members" && <>{actionPanel}<div className="placeholder"><Users/><h2>Member moderation</h2><p>Use a Discord user ID to warn, timeout, kick or ban a member. Enable Developer Mode in Discord and use Copy User ID.</p></div></>}
      {tab === "badwords" && <>
        <section className="action-panel">
          <div className="section-head"><div><h2>Multilingual profanity filter</h2><p>Built-in English, Malayalam and Manglish dictionary plus custom words saved per server.</p></div><button className="text-button" onClick={() => void loadBadWords()}><RefreshCw size={14}/> Refresh</button></div>
          <div className="action-grid">
            <label>Word or phrase<input className="form-input" value={newWord} maxLength={80} onChange={e => setNewWord(e.target.value)} placeholder="Enter a word or phrase"/></label>
            <label>Language<select className="form-input" value={newWordLanguage} onChange={e => setNewWordLanguage(e.target.value)}><option value="custom">Other</option><option value="english">English</option><option value="malayalam">Malayalam</option><option value="manglish">Manglish</option></select></label>
          </div>
          <div className="action-footer"><span>Only server managers can edit this dictionary.</span><button className="action-submit" disabled={wordBusy || !newWord.trim()} onClick={() => void addBadWord()}><Plus size={14}/> Add word</button></div>
          {wordMessage && <div className={wordMessage.includes("added") || wordMessage.includes("Removed") ? "action-success" : "error"}>{wordMessage}</div>}
        </section>
        <div className="section-head"><div><h2>Built-in dictionary</h2><p>{builtins.length} built-in entries · Read-only and shared with the bot.</p></div></div>
        <div className="word-cloud">{builtins.map((word, i) => <span key={i}>{word}</span>)}</div>
        <div className="section-head"><div><h2>Custom server words</h2><p>{customWords.length} custom entries · Additions apply to live message filtering.</p></div><input className="form-input word-search" value={wordSearch} onChange={e => setWordSearch(e.target.value)} placeholder="Search custom words"/></div>
        <div className="table-wrap"><table><thead><tr><th>Word / phrase</th><th>Language</th><th>Added</th><th>Action</th></tr></thead><tbody>{customWords.filter(item => item.word.toLocaleLowerCase().includes(wordSearch.toLocaleLowerCase())).map(item => <tr key={item.id || item.word}><td>{item.word}</td><td>{item.language}</td><td>{item.createdAt ? new Date(item.createdAt).toLocaleDateString() : "—"}</td><td><button className="remove-word" disabled={wordBusy} onClick={() => void removeBadWord(item.word)}><Trash2 size={14}/> Remove</button></td></tr>)}{!customWords.length && <EmptyRow text="No custom words yet. Add one above; built-in words are already active."/>}</tbody></table></div>
      </>}
      {tab === "settings" && <div className="placeholder"><Settings/><h2>Noise Bot configuration</h2><p>Bot commands are registered automatically on startup. Discord OAuth and database credentials remain server-side. Manage secrets in Vercel and Render environment settings; never place them in browser code.</p></div>}
      <div className="bottom"><div><b>Noise Bot · Controlled moderation.</b><p>Every dashboard request verifies your Discord identity and server permissions.</p></div><a href="https://github.com/Parthiv-Binish/Noise-Bot" target="_blank" rel="noreferrer">Source code <ArrowUpRight/></a></div>
      <footer>NOISE BOT · COMMUNITY MANAGEMENT, WITH CONTROL.</footer>
    </section>
  </main>;
}
function CaseTable({ cases }: { cases: Case[] }) {
  return <div className="table-wrap"><table><thead><tr><th>Case</th><th>Action</th><th>Member ID</th><th>Reason</th><th>Date</th></tr></thead><tbody>{cases.map(item => <tr key={item.id}><td>#{item.caseNumber}</td><td><span className="type">{item.type}</span></td><td>{item.targetId}</td><td className="reason">{item.reason}</td><td>{new Date(item.createdAt).toLocaleString()}</td></tr>)}{!cases.length && <EmptyRow text="No moderation records found. Connect the database to display case history."/>}</tbody></table></div>;
}
function EmptyRow({ text }: { text: string }) { return <tr><td colSpan={5} className="empty">{text}</td></tr>; }
function Placeholder({ icon, title, description }: { icon: ReactNode; title: string; description: string }) { return <div className="placeholder">{icon}<h2>{title}</h2><p>{description}</p></div>; }
createRoot(document.getElementById("root")!).render(<StrictMode><App/></StrictMode>);

import { StrictMode, useEffect, useState } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { Activity, ShieldCheck, Users, MessageSquare, Settings, ArrowUpRight, Terminal, LockKeyhole, LogOut, RefreshCw, Hash, ScrollText, Server, ChevronRight } from "lucide-react";
import "./style.css";

type User = { id: string; username: string; avatar: string | null };
type Guild = { id: string; name: string; icon?: string | null; memberCount: number | null; presenceCount: number | null; channelCount: number; roleCount: number; verificationLevel: number };
type Case = { id: string; caseNumber: number; targetId: string; moderatorId: string; type: string; reason: string; createdAt: string };
type Audit = { id: string; actorId: string; action: string; targetId: string | null; createdAt: string };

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
  const [channels, setChannels] = useState<Array<{id:string;name:string;type:number}>>([]);
  const [roles, setRoles] = useState<Array<{id:string;name:string;color:number;position:number}>>([]);
  const [serverMessage, setServerMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [postChannel, setPostChannel] = useState("");
  const [postContent, setPostContent] = useState("");
  const [roleName, setRoleName] = useState("");
  const [roleColor, setRoleColor] = useState("#5865f2");
  const [memberId, setMemberId] = useState("");
  const [roleId, setRoleId] = useState("");
  const [channelName, setChannelName] = useState("");
  const [channelKind, setChannelKind] = useState<"text"|"announcement"|"voice"|"category">("text");
  const [voiceLimit, setVoiceLimit] = useState("0");
  const [tab, setTab] = useState("overview");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [dataWarning, setDataWarning] = useState("");
  const [targetId, setTargetId] = useState("");
  const [actionType, setActionType] = useState<"warn" | "timeout" | "kick" | "ban" | "untimeout" | "unban">("warn");
  const [actionReason, setActionReason] = useState("");
  const [actionMinutes, setActionMinutes] = useState("60");
  const [actionBusy, setActionBusy] = useState(false);
  const [actionMessage, setActionMessage] = useState("");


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
        api<{ guild: Guild; channels: Array<{id:string;name:string;type:number}>; roles: Array<{id:string;name:string;color:number;position:number}> }>("/api/guild/overview"),
        api<{ cases: Case[] }>("/api/cases?limit=20"),
        api<{ events: Audit[] }>("/api/audit?limit=20")
      ]);
      if (overview.status === "fulfilled") { setGuild(overview.value.guild); setChannels(overview.value.channels); setRoles(overview.value.roles); if (!postChannel && overview.value.channels.length) setPostChannel(overview.value.channels.find(c => c.type === 0 || c.type === 5)?.id ?? ""); }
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
  async function runServerAction(payload: Record<string, unknown>) {
    setBusy(true); setServerMessage("");
    try {
      const result = await api<{success:boolean; role?:{name:string}; channel?:{name:string}; messageId?:string}>("/api/server/manage", {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});
      setServerMessage("Completed successfully" + (result.role ? " · Role " + result.role.name : "") + (result.channel ? " · Channel " + result.channel.name : "") + (result.messageId ? " · Message " + result.messageId : ""));
      await load();
    } catch(e) { setServerMessage(e instanceof Error ? e.message : "Action failed."); }
    finally { setBusy(false); }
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
  const nav = [
    { id: "overview", label: "Overview", icon: Activity },
    { id: "moderation", label: "Moderation", icon: ShieldCheck },
    { id: "audit", label: "Audit log", icon: ScrollText },
    { id: "announcements", label: "Announcements", icon: MessageSquare },
    { id: "roles", label: "Roles", icon: ShieldCheck },
    { id: "channels", label: "Channels & voice", icon: Hash },
    { id: "members", label: "Members", icon: Users },
    { id: "settings", label: "Configuration", icon: Settings }
  ];
  const actionPanel = <section className="action-panel">
    <div className="section-head"><div><h2>Take moderation action</h2><p>Actions are permission-checked, confirmed and written to the case history.</p></div></div>
    <div className="action-grid">
      <label>Discord user ID<input className="form-input" value={targetId} onChange={e => setTargetId(e.target.value)} placeholder="Enter the member's Discord ID"/></label>
      <label>Action<select className="form-input" value={actionType} onChange={e => setActionType(e.target.value as typeof actionType)}><option value="warn">Warn</option><option value="timeout">Timeout</option><option value="kick">Kick</option><option value="ban">Ban</option><option value="untimeout">Remove timeout</option><option value="unban">Unban</option></select></label>
      {actionType === "timeout" && <label>Duration (minutes)<input className="form-input" type="number" min="1" max="40320" value={actionMinutes} onChange={e => setActionMinutes(e.target.value)}/></label>}
      <label className="action-reason">Reason<textarea className="form-input" rows={3} maxLength={500} value={actionReason} onChange={e => setActionReason(e.target.value)} placeholder="Explain why this action is being taken."/></label>
    </div>
    <div className="action-footer"><span>Undo actions are available for active timeouts and bans. Kicks and deleted messages cannot be reversed.</span><button className="action-submit" onClick={() => void submitModeration()} disabled={actionBusy || !/^\d{17,20}$/.test(targetId.trim()) || !actionReason.trim() || (actionType === "timeout" && (!Number.isInteger(Number(actionMinutes)) || Number(actionMinutes) < 1 || Number(actionMinutes) > 40320))}>{actionBusy ? "Processing…" : "Confirm action"}</button></div>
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
      {tab === "announcements" && <section className="action-panel"><div className="section-head"><div><h2>Send a server announcement</h2><p>Post to a text channel or publish to a Discord announcement channel.</p></div></div><label>Destination channel<select className="form-input" value={postChannel} onChange={e=>setPostChannel(e.target.value)}>{channels.filter(c=>c.type===0||c.type===5).map(c=><option key={c.id} value={c.id}>#{c.name}</option>)}</select></label><label>Message<textarea className="form-input" rows={6} maxLength={2000} value={postContent} onChange={e=>setPostContent(e.target.value)} placeholder="Write your announcement…"/></label><div className="action-footer"><span>{postContent.length}/2000 characters · Mentions disabled by default.</span><button className="action-submit" disabled={busy||!postChannel||!postContent.trim()} onClick={()=>{if(window.confirm("Send this message?")) void runServerAction({action:"send-message",channelId:postChannel,content:postContent});}}>Send post</button><button className="action-submit" disabled={busy||!postChannel||!postContent.trim()||channels.find(c=>c.id===postChannel)?.type!==5} onClick={()=>{if(window.confirm("Send and publish this announcement?")) void runServerAction({action:"publish-announcement",channelId:postChannel,content:postContent});}}>Publish announcement</button></div>{serverMessage&&<div className="action-success">{serverMessage}</div>}</section>}
      {tab === "roles" && <div className="action-panel"><div className="section-head"><div><h2>Role management</h2><p>Create roles and assign or remove roles. Discord role hierarchy still applies.</p></div></div><div className="action-grid"><label>New role name<input className="form-input" value={roleName} onChange={e=>setRoleName(e.target.value)} maxLength={100}/></label><label>Role color<input className="form-input" type="color" value={roleColor} onChange={e=>setRoleColor(e.target.value)}/></label></div><button className="action-submit" disabled={busy||!roleName.trim()} onClick={()=>void runServerAction({action:"create-role",name:roleName,color:parseInt(roleColor.slice(1),16)})}>Create role</button><div className="divider"/><h2>Assign or remove a role</h2><div className="action-grid"><label>Member ID<input className="form-input" value={memberId} onChange={e=>setMemberId(e.target.value)} placeholder="Discord user ID"/></label><label>Role<select className="form-input" value={roleId} onChange={e=>setRoleId(e.target.value)}><option value="">Choose role</option>{roles.filter(r=>r.id!==guild?.id).map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></label></div><div className="action-footer"><button className="action-submit" disabled={busy||!/^\d{17,20}$/.test(memberId)||!roleId} onClick={()=>void runServerAction({action:"assign-role",userId:memberId,roleId})}>Assign role</button><button className="action-submit" disabled={busy||!/^\d{17,20}$/.test(memberId)||!roleId} onClick={()=>{if(window.confirm("Remove this role from this member?")) void runServerAction({action:"remove-role",userId:memberId,roleId});}}>Remove role</button></div><h2>Existing roles</h2><div className="table-wrap"><table><thead><tr><th>Role</th><th>Position</th><th>Role ID</th></tr></thead><tbody>{roles.map(r=><tr key={r.id}><td>{r.name}</td><td>{r.position}</td><td>{r.id}</td></tr>)}</tbody></table></div>{serverMessage&&<div className="action-success">{serverMessage}</div>}</div>}
      {tab === "channels" && <div className="action-panel"><div className="section-head"><div><h2>Channels and voice rooms</h2><p>Create text, announcement, category and voice channels.</p></div></div><div className="action-grid"><label>Channel name<input className="form-input" value={channelName} onChange={e=>setChannelName(e.target.value)} placeholder="general or gaming-room"/></label><label>Channel type<select className="form-input" value={channelKind} onChange={e=>setChannelKind(e.target.value as typeof channelKind)}><option value="text">Text</option><option value="announcement">Announcement</option><option value="voice">Voice</option><option value="category">Category</option></select></label><label>Category (optional)<select className="form-input" id="parent-category"><option value="">No category</option>{channels.filter(c=>c.type===4).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>{channelKind==="voice"&&<label>Voice user limit<input className="form-input" type="number" min="0" max="99" value={voiceLimit} onChange={e=>setVoiceLimit(e.target.value)}/></label>}</div><button className="action-submit" disabled={busy||!channelName.trim()} onClick={()=>{const parent=(document.getElementById("parent-category") as HTMLSelectElement|null)?.value;void runServerAction({action:"create-channel",name:channelName,kind:channelKind,parentId:parent||undefined,userLimit:Number(voiceLimit)});}}>Create channel</button><h2>Current channels</h2><div className="table-wrap"><table><thead><tr><th>Channel</th><th>Type</th><th>ID</th></tr></thead><tbody>{channels.map(c=><tr key={c.id}><td>{c.name}</td><td>{({0:"Text",2:"Voice",4:"Category",5:"Announcement"} as Record<number,string>)[c.type]??"Other"}</td><td>{c.id}</td></tr>)}</tbody></table></div>{serverMessage&&<div className="action-success">{serverMessage}</div>}</div>}
      {tab === "members" && <>{actionPanel}<div className="placeholder"><Users/><h2>Member moderation</h2><p>Use a Discord user ID to warn, timeout, kick or ban a member. Enable Developer Mode in Discord and use Copy User ID.</p></div></>}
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

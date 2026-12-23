import { StrictMode, useEffect, useState } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { Activity, ShieldCheck, Users, MessageSquare, Settings, ArrowUpRight, Terminal, LockKeyhole, LogOut, RefreshCw, Hash, ScrollText, Server, ChevronRight } from "lucide-react";
import "./style.css";
import { BotControls } from "./BotControls";
import { BadWordsPanel } from "./BadWordsPanel";
import { AnalyticsPanel } from "./AnalyticsPanel";

type User = { id: string; username: string; avatar: string | null };
type Guild = { id: string; name: string; icon?: string | null; memberCount: number | null; presenceCount: number | null; channelCount: number; roleCount: number; verificationLevel: number; workerOnline?: boolean; workerLastSeen?: string | null };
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
    { id: "analytics", label: "Analytics", icon: Activity },
    { id: "moderation", label: "Moderation", icon: ShieldCheck },
    { id: "audit", label: "Audit log", icon: ScrollText },
    { id: "community", label: "Community hub", icon: MessageSquare },
    { id: "announcements", label: "Announcements", icon: MessageSquare },
    { id: "roles", label: "Roles", icon: ShieldCheck },
    { id: "channels", label: "Channels & voice", icon: Hash },
    { id: "voice-access", label: "Temporary VC access", icon: LockKeyhole },
    { id: "voice-controls", label: "Voice & operations", icon: Activity },
    { id: "automod", label: "Auto moderation", icon: ShieldCheck },
    { id: "badwords", label: "Blocked words", icon: ShieldCheck },
    { id: "scheduled", label: "Scheduled posts", icon: MessageSquare },
    { id: "members", label: "Members & cleanup", icon: Users },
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
      {tab === "analytics" && <AnalyticsPanel/>}
      {tab === "overview" && <>
        <section className="welcome"><div><span className="live-dot"></span> LIVE SERVER CONNECTION<h2>{guild?.name || "Your Discord server"}</h2><p>Discord API connection verified. Dashboard access is permission-checked on every request.</p></div><Server size={42}/></section>
        <div className="stats">
          <article><Users/><small>MEMBERS</small><strong>{guild?.memberCount?.toLocaleString() ?? "—"}</strong><em>Discord approximate count</em></article>
          <article><Hash/><small>CHANNELS</small><strong>{guild?.channelCount ?? "—"}</strong><em>Live channel count</em></article>
          <article><ShieldCheck/><small>MODERATION CASES</small><strong>{cases.length}</strong><em>Latest 20 records</em></article>
          <article><ScrollText/><small>AUDIT EVENTS</small><strong>{audit.length}</strong><em>Latest 20 records</em></article><article><Activity/><small>BOT WORKER</small><strong>{guild?.workerOnline ? "Online" : "Offline"}</strong><em>{guild?.workerLastSeen ? "Heartbeat " + new Date(guild.workerLastSeen).toLocaleTimeString() : "No heartbeat received"}</em></article>
        </div>
        <div className="section-head"><div><h2>Recent moderation</h2><p>Latest recorded actions in this server.</p></div><button className="text-button" onClick={() => setTab("moderation")}>View all <ArrowUpRight size={15}/></button></div>
        <CaseTable cases={cases.slice(0,5)}/>
      </>}
      {tab === "moderation" && <>{actionPanel}<div className="section-head"><div><h2>Moderation cases</h2><p>Persistent case history from the connected database.</p></div></div><CaseTable cases={cases}/></>}
      {tab === "community" && <CommunityPanel/>}
      {tab === "voice-access" && <TemporaryGuestAccess channels={channels}/>}
      {tab === "voice-controls" && <BotControls/>}
      {tab === "audit" && <><div className="section-head"><div><h2>Audit log</h2><p>Action metadata only. Message contents are not stored.</p></div></div><div className="table-wrap"><table><thead><tr><th>Action</th><th>Actor</th><th>Target</th><th>Time</th></tr></thead><tbody>{audit.map(event => <tr key={event.id}><td><span className="type">{event.action}</span></td><td>{event.actorId}</td><td>{event.targetId || "—"}</td><td>{new Date(event.createdAt).toLocaleString()}</td></tr>)}{!audit.length && <EmptyRow text="No audit events found or database is not connected yet."/>}</tbody></table></div></>}
      {tab === "announcements" && <section className="action-panel"><div className="section-head"><div><h2>Send a server announcement</h2><p>Post to a text channel or publish to a Discord announcement channel.</p></div></div><label>Destination channel<select className="form-input" value={postChannel} onChange={e=>setPostChannel(e.target.value)}>{channels.filter(c=>c.type===0||c.type===5).map(c=><option key={c.id} value={c.id}>#{c.name}</option>)}</select></label><label>Message<textarea className="form-input" rows={6} maxLength={2000} value={postContent} onChange={e=>setPostContent(e.target.value)} placeholder="Write your announcement…"/></label><div className="action-footer"><span>{postContent.length}/2000 characters · Mentions disabled by default.</span><button className="action-submit" disabled={busy||!postChannel||!postContent.trim()} onClick={()=>{if(window.confirm("Send this message?")) void runServerAction({action:"send-message",channelId:postChannel,content:postContent});}}>Send post</button><button className="action-submit" disabled={busy||!postChannel||!postContent.trim()||channels.find(c=>c.id===postChannel)?.type!==5} onClick={()=>{if(window.confirm("Send and publish this announcement?")) void runServerAction({action:"publish-announcement",channelId:postChannel,content:postContent});}}>Publish announcement</button></div>{serverMessage&&<div className="action-success">{serverMessage}</div>}</section>}
      {tab === "roles" && <div className="action-panel"><div className="section-head"><div><h2>Role management</h2><p>Create roles and assign or remove roles. Discord role hierarchy still applies.</p></div></div><div className="action-grid"><label>New role name<input className="form-input" value={roleName} onChange={e=>setRoleName(e.target.value)} maxLength={100}/></label><label>Role color<input className="form-input" type="color" value={roleColor} onChange={e=>setRoleColor(e.target.value)}/></label></div><button className="action-submit" disabled={busy||!roleName.trim()} onClick={()=>void runServerAction({action:"create-role",name:roleName,color:parseInt(roleColor.slice(1),16)})}>Create role</button><div className="divider"/><h2>Assign or remove a role</h2><div className="action-grid"><label>Member ID<input className="form-input" value={memberId} onChange={e=>setMemberId(e.target.value)} placeholder="Discord user ID"/></label><label>Role<select className="form-input" value={roleId} onChange={e=>setRoleId(e.target.value)}><option value="">Choose role</option>{roles.filter(r=>r.id!==guild?.id).map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></label></div><div className="action-footer"><button className="action-submit" disabled={busy||!/^\d{17,20}$/.test(memberId)||!roleId} onClick={()=>void runServerAction({action:"assign-role",userId:memberId,roleId})}>Assign role</button><button className="action-submit" disabled={busy||!/^\d{17,20}$/.test(memberId)||!roleId} onClick={()=>{if(window.confirm("Remove this role from this member?")) void runServerAction({action:"remove-role",userId:memberId,roleId});}}>Remove role</button></div><h2>Existing roles</h2><div className="table-wrap"><table><thead><tr><th>Role</th><th>Position</th><th>Role ID</th></tr></thead><tbody>{roles.map(r=><tr key={r.id}><td>{r.name}</td><td>{r.position}</td><td>{r.id}</td></tr>)}</tbody></table></div>{serverMessage&&<div className="action-success">{serverMessage}</div>}</div>}
      {tab === "channels" && <div className="action-panel"><div className="section-head"><div><h2>Channels and voice rooms</h2><p>Create text, announcement, category and voice channels.</p></div></div><div className="action-grid"><label>Channel name<input className="form-input" value={channelName} onChange={e=>setChannelName(e.target.value)} placeholder="general or gaming-room"/></label><label>Channel type<select className="form-input" value={channelKind} onChange={e=>setChannelKind(e.target.value as typeof channelKind)}><option value="text">Text</option><option value="announcement">Announcement</option><option value="voice">Voice</option><option value="category">Category</option></select></label><label>Category (optional)<select className="form-input" id="parent-category"><option value="">No category</option>{channels.filter(c=>c.type===4).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>{channelKind==="voice"&&<label>Voice user limit<input className="form-input" type="number" min="0" max="99" value={voiceLimit} onChange={e=>setVoiceLimit(e.target.value)}/></label>}</div><button className="action-submit" disabled={busy||!channelName.trim()} onClick={()=>{const parent=(document.getElementById("parent-category") as HTMLSelectElement|null)?.value;void runServerAction({action:"create-channel",name:channelName,kind:channelKind,parentId:parent||undefined,userLimit:Number(voiceLimit)});}}>Create channel</button><h2>Current channels</h2><div className="table-wrap"><table><thead><tr><th>Channel</th><th>Type</th><th>ID</th></tr></thead><tbody>{channels.map(c=><tr key={c.id}><td>{c.name}</td><td>{({0:"Text",2:"Voice",4:"Category",5:"Announcement"} as Record<number,string>)[c.type]??"Other"}</td><td>{c.id}</td></tr>)}</tbody></table></div>{serverMessage&&<div className="action-success">{serverMessage}</div>}</div>}
      {tab === "automod" && <AutomationPanel channels={channels} roles={roles} mode="automod"/>}
      {tab === "badwords" && <BadWordsPanel/>}
      {tab === "scheduled" && <AutomationPanel channels={channels} roles={roles} mode="scheduled"/>}
      {tab === "members" && <><MemberDirectory roles={roles} onUseMember={(id)=>{setTargetId(id);setMemberId(id);}}/><ToolsPanel channels={channels}/>{actionPanel}</>}
      {tab === "settings" && <div className="action-panel"><div className="section-head"><div><h2>System configuration</h2><p>Credentials remain server-side and must never be entered here.</p></div></div><p>Bot commands register on startup. Automated moderation requires the Message Content privileged intent in the Discord Developer Portal. Temporary voice rooms require Manage Channels and Move Members permissions. Scheduled messages require the bot to remain online at send time.</p><p>Render Free may sleep when idle, so scheduled delivery and live moderation are not guaranteed while the worker is asleep.</p></div>}
      <div className="bottom"><div><b>Noise Bot · Controlled moderation.</b><p>Every dashboard request verifies your Discord identity and server permissions.</p></div><a href="https://github.com/Parthiv-Binish/Noise-Bot" target="_blank" rel="noreferrer">Source code <ArrowUpRight/></a></div>
      <footer>NOISE BOT · COMMUNITY MANAGEMENT, WITH CONTROL.</footer>
    </section>
  </main>;
}

function AutomationPanel({ channels, roles, mode }: { channels: Array<{id:string;name:string;type:number}>; roles: Array<{id:string;name:string;color:number;position:number}>; mode: "automod" | "scheduled" }) {
  const [automod, setAutomod] = useState({ enabled:false, bannedWords:[] as string[], blockLinks:false, antiSpam:false, repeatMessage:false, mentionSpam:false, antiRaid:false, warningEscalationEnabled:false, warningThreshold:3, warningTimeoutMinutes:10, maxRepeats:3, maxMessages:5, windowSeconds:5, welcomeEnabled:false, welcomeRules:"", autoRoleId:"", communityDailyEnabled:false, communityChannelId:"", communityMorningTime:"08:00", communityEveningTime:"19:00" });
  const [words, setWords] = useState("");
  const [lobby, setLobby] = useState("");
  const [category, setCategory] = useState("");
  const [selfRoleIds, setSelfRoleIds] = useState<string[]>([]);
  const [schedules, setSchedules] = useState<Array<{id:string;channelId:string;content:string;sendAt:string;repeatEveryMinutes:number|null;attemptCount:number;lastError:string|null}>>([]);
  const [snapshots, setSnapshots] = useState<Array<{id:string;createdAt:string;metadata:any}>>([]);
  const [snapshotId, setSnapshotId] = useState("");
  const [channelId, setChannelId] = useState("");
  const [content, setContent] = useState("");
  const [sendAt, setSendAt] = useState("");
  const [repeatEveryMinutes, setRepeatEveryMinutes] = useState("0");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function load() {
    const data = await api<any>("/api/server/tools");
    const a = data.settings?.automod ?? {};
    setAutomod({ enabled:a.enabled===true, bannedWords:Array.isArray(a.bannedWords)?a.bannedWords:[], blockLinks:a.blockLinks===true, antiSpam:a.antiSpam===true, repeatMessage:a.repeatMessage===true, mentionSpam:a.mentionSpam===true, antiRaid:a.antiRaid===true, warningEscalationEnabled:a.warningEscalationEnabled===true, warningThreshold:Number(a.warningThreshold)||3, warningTimeoutMinutes:Number(a.warningTimeoutMinutes)||10, maxRepeats:Number(a.maxRepeats)||3, maxMessages:Number(a.maxMessages)||5, windowSeconds:Number(a.windowSeconds)||5, welcomeEnabled:a.welcomeEnabled===true, welcomeRules:typeof a.welcomeRules==="string"?a.welcomeRules:"", autoRoleId:typeof a.autoRoleId==="string"?a.autoRoleId:"", communityDailyEnabled:a.communityDailyEnabled===true, communityChannelId:typeof a.communityChannelId==="string"?a.communityChannelId:"", communityMorningTime:typeof a.communityMorningTime==="string"?a.communityMorningTime:"08:00", communityEveningTime:typeof a.communityEveningTime==="string"?a.communityEveningTime:"19:00" });
    setWords((a.bannedWords ?? []).join("\n"));
    setLobby(data.settings?.tempVoiceLobbyId ?? "");
    setCategory(data.settings?.tempVoiceCategoryId ?? "");
    setSelfRoleIds(data.settings?.selfRoleIds ?? []);
    setSchedules(data.schedules ?? []);
    setSnapshots(data.snapshots ?? []);
    if (!snapshotId && data.snapshots?.length) setSnapshotId(data.snapshots[0].id);
    if (!channelId && channels.length) setChannelId(channels.find(c=>c.type===0||c.type===5)?.id ?? "");
  }
  useEffect(()=>{ void load().catch(e=>setMessage(e.message)); },[]);
  async function saveSettings() {
    const next = { ...automod };
    if (next.communityDailyEnabled) {
      if (!next.communityChannelId) next.communityChannelId = channels.find(channel => channel.name === "community" && channel.type === 0)?.id ?? channels.find(channel => channel.type === 0)?.id ?? "";
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(next.communityMorningTime)) next.communityMorningTime = "08:00";
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(next.communityEveningTime) || next.communityMorningTime === next.communityEveningTime) next.communityEveningTime = next.communityMorningTime === "08:00" ? "19:00" : "08:00";
      if (!next.communityChannelId) { setMessage("No text channel is available. Wait for Noise Bot to create #community, then save again."); return; }
      setAutomod(next);
    }
    setBusy(true); setMessage("");
    try { await api("/api/server/tools",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"save-settings",automod:{...automod,bannedWords:words.split("\n").map(x=>x.trim()).filter(Boolean)},tempVoiceLobbyId:lobby||null,tempVoiceCategoryId:category||null,selfRoleIds})}); setMessage("Settings saved. The bot will apply them on the next event."); }
    catch(e){setMessage(e instanceof Error?e.message:"Could not save settings.");} finally{setBusy(false);}
  }
  async function createSnapshot() {
    setBusy(true); setMessage("");
    try { await api("/api/server/tools",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"snapshot-config",label:"Dashboard backup"})}); await load(); setMessage("Configuration snapshot created."); }
    catch(e){setMessage(e instanceof Error?e.message:"Could not create snapshot.");} finally{setBusy(false);}
  }
  async function restoreSnapshot() {
    if(!snapshotId || !window.confirm("Restore this configuration snapshot? Current runtime markers will be preserved.")) return;
    setBusy(true); setMessage("");
    try { await api("/api/server/tools",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"restore-config",snapshotId})}); await load(); setMessage("Configuration restored."); }
    catch(e){setMessage(e instanceof Error?e.message:"Could not restore snapshot.");} finally{setBusy(false);}
  }
  async function schedulePost() {
    setBusy(true);setMessage("");
    try { await api("/api/server/tools",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"schedule",channelId,content,sendAt:new Date(sendAt).toISOString(),repeatEveryMinutes:repeatEveryMinutes==="0"?null:Number(repeatEveryMinutes)})}); setContent("");setSendAt("");await load();setMessage("Announcement scheduled."); }
    catch(e){setMessage(e instanceof Error?e.message:"Could not schedule message.");} finally{setBusy(false);}
  }
  async function cancel(id:string) {
    if(!window.confirm("Cancel this scheduled post?")) return;
    setBusy(true);try{await api("/api/server/tools",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"cancel-schedule",id})});await load();}catch(e){setMessage(e instanceof Error?e.message:"Could not cancel.");}finally{setBusy(false);}
  }
  if(mode==="automod") return <section className="action-panel">
    <div className="section-head"><div><h2>Automated moderation</h2><p>Delete banned words, invite/external links and spam automatically. Only metadata is logged.</p></div></div>
    <label className="toggle-row"><input type="checkbox" checked={automod.enabled} onChange={e=>setAutomod({...automod,enabled:e.target.checked})}/> Enable automatic moderation</label>
    <label>Banned words (one per line)<textarea className="form-input" rows={6} value={words} onChange={e=>setWords(e.target.value)} placeholder={"word one\nword two"}/></label>
    <div className="action-grid">
      <label className="toggle-row"><input type="checkbox" checked={automod.blockLinks} onChange={e=>setAutomod({...automod,blockLinks:e.target.checked})}/> Delete links (http/https and discord.gg)</label>
      <label className="toggle-row"><input type="checkbox" checked={automod.antiSpam} onChange={e=>setAutomod({...automod,antiSpam:e.target.checked})}/> Detect message bursts</label>
      <label className="toggle-row"><input type="checkbox" checked={automod.repeatMessage} onChange={e=>setAutomod({...automod,repeatMessage:e.target.checked})}/> Delete repeated messages</label>
      <label className="toggle-row"><input type="checkbox" checked={automod.mentionSpam} onChange={e=>setAutomod({...automod,mentionSpam:e.target.checked})}/> Delete mention spam</label>
      <label className="toggle-row"><input type="checkbox" checked={automod.antiRaid} onChange={e=>setAutomod({...automod,antiRaid:e.target.checked})}/> Alert on join-burst raids (no auto-ban)</label>
      <label className="toggle-row"><input type="checkbox" checked={automod.warningEscalationEnabled} onChange={e=>setAutomod({...automod,warningEscalationEnabled:e.target.checked})}/> Automatically timeout repeat offenders</label>
      <label>Active warnings before escalation<input className="form-input" type="number" min="2" max="10" value={automod.warningThreshold} onChange={e=>setAutomod({...automod,warningThreshold:Number(e.target.value)})}/></label>
      <label>Escalation timeout (minutes)<input className="form-input" type="number" min="1" max="1440" value={automod.warningTimeoutMinutes} onChange={e=>setAutomod({...automod,warningTimeoutMinutes:Number(e.target.value)})}/></label>
      <label>Repeated copies<input className="form-input" type="number" min="2" max="5" value={automod.maxRepeats} onChange={e=>setAutomod({...automod,maxRepeats:Number(e.target.value)})}/></label>
      <label>Maximum messages<input className="form-input" type="number" min="2" max="15" value={automod.maxMessages} onChange={e=>setAutomod({...automod,maxMessages:Number(e.target.value)})}/></label>
      <label>Time window (seconds)<input className="form-input" type="number" min="2" max="30" value={automod.windowSeconds} onChange={e=>setAutomod({...automod,windowSeconds:Number(e.target.value)})}/></label>
    </div>
    <div className="divider"/>
    <h2>New member welcome DM</h2>
    <p className="muted-text">Automatically send these server rules to every new member by direct message when they join.</p>
    <label className="toggle-row"><input type="checkbox" checked={automod.welcomeEnabled} onChange={e=>setAutomod({...automod,welcomeEnabled:e.target.checked})}/> Enable welcome rules DM for new members</label>
    <label>Welcome rules<textarea className="form-input" rows={7} maxLength={1800} value={automod.welcomeRules} onChange={e=>setAutomod({...automod,welcomeRules:e.target.value})} placeholder={"1. Be respectful to everyone.\\n2. No spam or advertising.\\n3. Follow moderator instructions."}/></label>
    <label>Automatic join role<select className="form-input" value={automod.autoRoleId} onChange={e=>setAutomod({...automod,autoRoleId:e.target.value})}><option value="">No automatic role</option>{roles.filter(r=>r.position>0).map(role=><option key={role.id} value={role.id}>{role.name}</option>)}</select></label>
    <p className="warning">Discord must have Server Members Intent enabled in the Developer Portal, and Render must have ENABLE_GUILD_MEMBERS_INTENT=true. Members who block server DMs may not receive the message.</p>
    <div className="divider"/>
    <h2>Daily community messages</h2>
    <p className="muted-text">Schedule automatic morning and evening greetings in a channel. Birthday wishes are posted there when a member has saved a birthday using /birthday set.</p>
    <label className="toggle-row"><input type="checkbox" checked={automod.communityDailyEnabled} onChange={e=>setAutomod({...automod,communityDailyEnabled:e.target.checked})}/> Enable daily greetings and birthday wishes</label>
    <div className="action-grid">
      <label>Community message channel<select className="form-input" value={automod.communityChannelId} onChange={e=>setAutomod({...automod,communityChannelId:e.target.value})}><option value="">Choose channel</option>{channels.filter(ch=>ch.type===0||ch.type===5).map(ch=><option key={ch.id} value={ch.id}>#{ch.name}</option>)}</select></label>
      <label>Morning time (IST)<input className="form-input" type="time" value={automod.communityMorningTime} onChange={e=>setAutomod({...automod,communityMorningTime:e.target.value})}/></label>
      <label>Evening time (IST)<input className="form-input" type="time" value={automod.communityEveningTime} onChange={e=>setAutomod({...automod,communityEveningTime:e.target.value})}/></label>
    </div>
    <div className="divider"/>
    <h2>Self-service roles</h2><p className="muted-text">Choose roles members may add or remove with /self-role, or publish them as interactive buttons using /role-panel. Only non-managed roles are listed.</p>
    <div className="role-checks">{roles.filter(r=>r.position>0).map(role=><label key={role.id} className="toggle-row"><input type="checkbox" checked={selfRoleIds.includes(role.id)} onChange={e=>setSelfRoleIds(current=>e.target.checked?[...current,role.id]:current.filter(id=>id!==role.id))}/>{role.name}</label>)}</div>
    <div className="divider"/>
    <h2>Temporary voice rooms</h2><p className="muted-text">When a member joins the lobby, Noise Bot creates a private room and moves them into it. Empty temporary rooms are deleted.</p>
    <div className="action-grid">
      <label>Voice lobby<select className="form-input" value={lobby} onChange={e=>setLobby(e.target.value)}><option value="">Disabled</option>{channels.filter(c=>c.type===2).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      <label>Room category<select className="form-input" value={category} onChange={e=>setCategory(e.target.value)}><option value="">No category</option>{channels.filter(c=>c.type===4).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
    </div>
    <button className="action-submit" disabled={busy} onClick={()=>void saveSettings()}>{busy?"Saving…":"Save automation settings"}</button>
    <div className="divider"/>
    <h2>Configuration backups</h2><p className="muted-text">Create a point-in-time backup of AutoMod, voice lobby and self-service role settings. Restore is audited and keeps live worker/setup markers.</p>
    <div className="action-grid"><button className="action-submit" disabled={busy} onClick={()=>void createSnapshot()}>Create snapshot</button><label>Available snapshots<select className="form-input" value={snapshotId} onChange={e=>setSnapshotId(e.target.value)}><option value="">Select snapshot</option>{snapshots.map(item=><option key={item.id} value={item.id}>{new Date(item.createdAt).toLocaleString()}</option>)}</select></label><button className="action-submit" disabled={busy||!snapshotId} onClick={()=>void restoreSnapshot()}>Restore selected snapshot</button></div>
    {message&&<div className="action-success">{message}</div>}
    <p className="warning">Required for banned-word/link filtering: enable Message Content Intent in Discord Developer Portal, set ENABLE_MESSAGE_CONTENT_INTENT=true in Render, then redeploy. Without it, the bot remains online but cannot read message text. Anti-spam can still use message event timing. Grant Manage Messages, Manage Channels and Move Members to the bot. Existing voice rooms can be selected as the lobby.</p>
  </section>;
  return <section className="action-panel">
    <div className="section-head"><div><h2>Schedule a post or announcement</h2><p>Queued messages are sent by the bot when it is online at the scheduled time.</p></div></div>
    <div className="action-grid">
      <label>Destination channel<select className="form-input" value={channelId} onChange={e=>setChannelId(e.target.value)}>{channels.filter(c=>c.type===0||c.type===5).map(c=><option key={c.id} value={c.id}>#{c.name}</option>)}</select></label>
      <label>Send at (your local time)<input className="form-input" type="datetime-local" value={sendAt} onChange={e=>setSendAt(e.target.value)}/></label>
      <label>Repeat<select className="form-input" value={repeatEveryMinutes} onChange={e=>setRepeatEveryMinutes(e.target.value)}><option value="0">Do not repeat</option><option value="60">Every hour</option><option value="1440">Every day</option><option value="10080">Every week</option></select></label>
    </div>
    <label>Message<textarea className="form-input" rows={5} maxLength={2000} value={content} onChange={e=>setContent(e.target.value)}/></label>
    <button className="action-submit" disabled={busy||!channelId||!content.trim()||!sendAt||new Date(sendAt).getTime()<Date.now()+60000} onClick={()=>void schedulePost()}>{busy?"Saving…":"Schedule announcement"}</button>
    {message&&<div className="action-success">{message}</div>}
    <h2>Pending scheduled posts</h2>
    <div className="table-wrap"><table><thead><tr><th>Channel</th><th>Message</th><th>Scheduled time</th><th>Repeat</th><th>Delivery</th><th></th></tr></thead><tbody>{schedules.map(job=><tr key={job.id}><td>{channels.find(c=>c.id===job.channelId)?.name??job.channelId}</td><td>{job.content}</td><td>{new Date(job.sendAt).toLocaleString()}</td><td>{job.repeatEveryMinutes===60?"Hourly":job.repeatEveryMinutes===1440?"Daily":job.repeatEveryMinutes===10080?"Weekly":"Once"}</td><td>{job.lastError ? <span title={job.lastError} className="error">Retrying · {job.attemptCount} attempts</span> : "Queued"}</td><td><button className="text-button" disabled={busy} onClick={()=>void cancel(job.id)}>Cancel</button></td></tr>)}{!schedules.length&&<EmptyRow text="No scheduled messages."/>}</tbody></table></div>
    <p className="warning">Render Free can sleep while idle. Scheduled delivery cannot be guaranteed unless the bot worker is awake at send time.</p>
  </section>;
}


function TemporaryGuestAccess({channels}:{channels:Array<{id:string;name:string;type:number}>}) {
  const [channelId,setChannelId] = useState("");
  const [memberId,setMemberId] = useState("");
  const [minutes,setMinutes] = useState("15");
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState("");
  async function grant() {
    if(!window.confirm(`Grant this member access to the selected private voice channel for ${minutes} minutes?`)) return;
    setBusy(true);setMessage("");
    try {
      const result=await api<{expiresAt:number}>("/api/server/tools",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"grant-vc-access",channelId,memberId,minutes:Number(minutes)})});
      setMessage("Temporary access granted. It expires at "+new Date(result.expiresAt).toLocaleString()+".");
      setMemberId("");
    } catch(e) { setMessage(e instanceof Error?e.message:"Could not grant temporary voice access."); }
    finally { setBusy(false); }
  }
  return <section className="action-panel">
    <div className="section-head"><div><h2>Temporary private voice access</h2><p>Grant a guest temporary access to a private voice channel without manually editing permissions later.</p></div></div>
    <div className="action-grid">
      <label>Private voice channel<select className="form-input" value={channelId} onChange={e=>setChannelId(e.target.value)}><option value="">Choose voice channel</option>{channels.filter(ch=>ch.type===2).map(ch=><option key={ch.id} value={ch.id}>{ch.name}</option>)}</select></label>
      <label>Guest Discord user ID<input className="form-input" value={memberId} onChange={e=>setMemberId(e.target.value)} placeholder="17–20 digit Discord ID"/></label>
      <label>Access duration<select className="form-input" value={minutes} onChange={e=>setMinutes(e.target.value)}><option value="5">5 minutes</option><option value="15">15 minutes</option><option value="30">30 minutes</option><option value="60">1 hour</option><option value="120">2 hours</option><option value="360">6 hours</option><option value="1440">24 hours</option></select></label>
    </div>
    <button className="action-submit" disabled={busy||!channelId||!/^\d{17,20}$/.test(memberId)||!minutes} onClick={()=>void grant()}>{busy?"Granting…":"Grant temporary access"}</button>
    {message&&<div className="action-success">{message}</div>}
    <p className="warning">The bot's background worker must stay online to revoke access automatically. Existing member-specific channel overwrites are deliberately rejected so existing permissions are not overwritten.</p>
  </section>;
}

type CommunityRecord = { id:string; kind:string; status:string; title:string; content:string; creatorId:string; targetId:string|null; channelId:string|null; createdAt:string };
function CommunityPanel() {
  const [items,setItems] = useState<CommunityRecord[]>([]);
  const [kind,setKind] = useState("ALL");
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState("");
  async function load() {
    setBusy(true); setMessage("");
    try {
      const data = await api<{items:CommunityRecord[]}>(`/api/community${kind==="ALL"?"":"?kind="+kind}`);
      setItems(data.items);
    } catch(e) { setMessage(e instanceof Error?e.message:"Could not load community records."); }
    finally { setBusy(false); }
  }
  useEffect(()=>{void load();},[kind]);
  async function update(item:CommunityRecord,status:string) {
    if(!window.confirm(`Mark this ${item.kind.toLowerCase()} as ${status.toLowerCase()}?`)) return;
    setBusy(true); setMessage("");
    try {
      await api("/api/community",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({id:item.id,status})});
      setMessage("Community record updated.");
      await load();
    } catch(e) { setMessage(e instanceof Error?e.message:"Could not update this record."); setBusy(false); }
  }
  return <section className="action-panel">
    <div className="section-head"><div><h2>Community hub</h2><p>Review support tickets, suggestions, private reports and polls submitted through Noise Bot.</p></div><button className="action-submit" disabled={busy} onClick={()=>void load()}>Refresh</button></div>
    <div className="action-grid"><label>Record type<select className="form-input" value={kind} onChange={e=>setKind(e.target.value)}><option value="ALL">All records</option><option value="TICKET">Support tickets</option><option value="SUGGESTION">Suggestions</option><option value="REPORT">Member reports</option><option value="POLL">Polls</option><option value="APPEAL">Appeals</option><option value="GIVEAWAY">Giveaways</option><option value="MOD_NOTE">Moderator notes</option></select></label></div>
    {message&&<div className="action-success">{message}</div>}
    <div className="table-wrap"><table><thead><tr><th>Type</th><th>Subject</th><th>Submitted by</th><th>Status</th><th>Created</th><th>Actions</th></tr></thead><tbody>
      {items.map(item=><tr key={item.id}><td><span className="type">{item.kind}</span></td><td><b>{item.title}</b><div className="muted-text reason">{item.content}</div>{item.channelId&&<small>Channel: {item.channelId}</small>}{item.targetId&&<small>Target: {item.targetId}</small>}</td><td>{item.creatorId}</td><td>{item.status}</td><td>{new Date(item.createdAt).toLocaleString()}</td><td><div className="action-footer">{item.status==="OPEN"&&<><button className="text-button" disabled={busy} onClick={()=>void update(item,item.kind==="TICKET"||item.kind==="POLL"?"CLOSED":"REVIEWED")}>{item.kind==="TICKET"||item.kind==="POLL"?"Close":"Mark reviewed"}</button><button className="text-button" disabled={busy} onClick={()=>void update(item,"RESOLVED")}>Resolve</button></>}</div></td></tr>)}
      {!items.length&&<EmptyRow text={busy?"Loading community records…":"No community records found."}/>}
    </tbody></table></div>
    <p className="warning">Reports are visible only to users authorized for this server dashboard. Ticket closure locks the ticket creator out of sending further messages. Poll results are stored in PostgreSQL; the live poll message currently records votes but does not display a running tally.</p>
  </section>;
}

type DirectoryMember = {
  id:string; username:string; displayName:string; globalName:string|null; avatar:string;
  bot:boolean; roles:string[]; joinedAt:string|null; communicationDisabledUntil:string|null;
};
function MemberDirectory({roles,onUseMember}:{roles:Array<{id:string;name:string;color:number;position:number}>;onUseMember:(id:string)=>void}) {
  const [members,setMembers]=useState<DirectoryMember[]>([]);
  const [query,setQuery]=useState("");
  const [roleId,setRoleId]=useState("");
  const [after,setAfter]=useState<string|null>(null);
  const [hasMore,setHasMore]=useState(false);
  const [page,setPage]=useState(0);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const pageSize=25;
  async function load(reset:boolean) {
    setBusy(true);setMessage("");
    try {
      const cursor=reset?"":after||"";
      const params=new URLSearchParams();
      if(query.trim()) params.set("query",query.trim());
      if(cursor) params.set("after",cursor);
      const data=await api<{members:DirectoryMember[];nextAfter:string|null;hasMore:boolean}>(`/api/server/members?${params.toString()}`);
      setMembers(current=>reset?data.members:[...current,...data.members]);
      setAfter(data.nextAfter);
      setHasMore(data.hasMore);
      if(reset)setPage(0);
    } catch(e) {
      setMessage(e instanceof Error?e.message:"Could not load server members.");
    } finally {setBusy(false);}
  }
  useEffect(()=>{void load(true);},[]);
  const filtered=members.filter(member=>!roleId||member.roles.includes(roleId));
  const pageCount=Math.max(1,Math.ceil(filtered.length/pageSize));
  const visible=filtered.slice(page*pageSize,(page+1)*pageSize);
  return <section className="action-panel">
    <div className="section-head"><div><h2>Server members</h2><p>Live member directory from Discord. Search by display name, username or ID; filter by role.</p></div><button className="action-submit" disabled={busy} onClick={()=>void load(true)}>{busy?"Loading…":"Refresh list"}</button></div>
    <div className="action-grid">
      <label>Find a member<input className="form-input" value={query} onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{if(e.key==="Enter")void load(true);}} placeholder="Display name, username or Discord ID"/></label>
      <label>Filter by role<select className="form-input" value={roleId} onChange={e=>{setRoleId(e.target.value);setPage(0);}}><option value="">All roles</option>{roles.filter(r=>r.position>0).map(role=><option key={role.id} value={role.id}>{role.name}</option>)}</select></label>
    </div>
    <div className="action-footer"><span>{filtered.length.toLocaleString()} members in loaded results · Page {page+1} of {pageCount}</span><button className="action-submit" disabled={busy} onClick={()=>void load(true)}>Search directory</button></div>
    {message&&<div className="warning">{message}</div>}
    <div className="directory-list">
      {visible.map(member=><article className="directory-member" key={member.id}>
        <img className="directory-avatar" src={member.avatar} alt="" loading="lazy"/>
        <div className="directory-main">
          <div className="directory-name"><b>{member.displayName}</b>{member.bot&&<span className="type">BOT</span>}{member.communicationDisabledUntil&&<span className="type">TIMED OUT</span>}</div>
          <small>@{member.username} · {member.id}</small>
          <div className="directory-roles">{member.roles.map(id=>roles.find(role=>role.id===id)).filter(Boolean).map(role=><span key={role!.id}>{role!.name}</span>)}</div>
          <small>{member.joinedAt?"Joined "+new Date(member.joinedAt).toLocaleDateString():"Join date unavailable"}</small>
        </div>
        <button className="text-button" onClick={()=>onUseMember(member.id)}>Manage member</button>
      </article>)}
      {!visible.length&&<div className="empty">No members match these filters in the loaded results.</div>}
    </div>
    <div className="action-footer">
      <button className="text-button" disabled={page===0} onClick={()=>setPage(p=>Math.max(0,p-1))}>Previous</button>
      <button className="text-button" disabled={page+1>=pageCount} onClick={()=>setPage(p=>Math.min(pageCount-1,p+1))}>Next</button>
      {hasMore&&<button className="action-submit" disabled={busy} onClick={()=>void load(false)}>{busy?"Loading…":"Load next 1,000 members"}</button>}
    </div>
    <p className="warning">If Discord returns an intent/permission error, enable Server Members Intent in the Discord Developer Portal and restart the bot. Large servers load in batches; search is applied to each fetched batch.</p>
  </section>;
}

function ToolsPanel({channels}:{channels:Array<{id:string;name:string;type:number}>}) {
  const [query,setQuery]=useState("");
  const [members,setMembers]=useState<Array<{id:string;username:string;globalName:string|null;bot:boolean}>>([]);
  const [selectedIds,setSelectedIds]=useState<string[]>([]);
  const [bulkAction,setBulkAction]=useState<"timeout"|"kick"|"ban">("timeout");
  const [bulkReason,setBulkReason]=useState("");
  const [bulkMinutes,setBulkMinutes]=useState("60");
  const [bulkMessage,setBulkMessage]=useState("");
  const [userId,setUserId]=useState("");
  const [channelId,setChannelId]=useState("");
  const [after,setAfter]=useState("");
  const [before,setBefore]=useState("");
  const [scanLimit,setScanLimit]=useState("1000");
  const [message,setMessage]=useState("");
  const [messageChannel,setMessageChannel]=useState("");
  const [messageId,setMessageId]=useState("");
  const [messageOperation,setMessageOperation]=useState<"delete"|"edit">("delete");
  const [messageContent,setMessageContent]=useState("");
  const [messageResult,setMessageResult]=useState("");
  const [busy,setBusy]=useState(false);
  async function search() {
    setBusy(true);setMessage("");
    try { const data=await api<{members:Array<{id:string;username:string;globalName:string|null;bot:boolean}>}>("/api/server/tools",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"search-members",query})});setMembers(data.members); }
    catch(e){setMessage(e instanceof Error?e.message:"Member search failed.");}finally{setBusy(false);}
  }
  async function runBulkModeration() {
    if(!window.confirm(`Confirm ${bulkAction.toUpperCase()} for ${selectedIds.length} selected members? This action may be irreversible.`)) return;
    setBusy(true);setBulkMessage("");
    try {
      const result=await api<{outcomes:Array<{userId:string;status:string;reason?:string}>}>("/api/server/tools",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"bulk-moderate",operation:bulkAction,userIds:selectedIds,reason:bulkReason,minutes:Number(bulkMinutes)})});
      const ok=result.outcomes.filter(x=>x.status==="success").length;
      const skipped=result.outcomes.filter(x=>x.status==="skipped").length;
      const failed=result.outcomes.filter(x=>x.status==="failed").length;
      setBulkMessage(`Bulk result · completed ${ok} · skipped ${skipped} · failed ${failed}`);
      setSelectedIds([]);
    } catch(e){setBulkMessage(e instanceof Error?e.message:"Bulk moderation failed.");} finally{setBusy(false);}
  }
  async function purge() {
    if(!window.confirm("Permanently delete the selected user's messages matching this filter? This cannot be undone.")) return;
    setBusy(true);setMessage("");
    try { const result=await api<{scanned:number;matched:number;deleted:number;failed:number;skipped:number;scanLimitReached:boolean}>("/api/server/tools",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"purge-user",userId,channelId:channelId||null,after:after||null,before:before||null,scanLimit:Number(scanLimit)})});setMessage(`Cleanup complete · scanned ${result.scanned} · matched ${result.matched} · deleted ${result.deleted} · failed ${result.failed} · skipped channels ${result.skipped}${result.scanLimitReached?" · scan limit reached":""}`); }
    catch(e){setMessage(e instanceof Error?e.message:"Message cleanup failed.");}finally{setBusy(false);}
  }
  return <section className="action-panel">
    <div className="section-head"><div><h2>Member search</h2><p>Find server members by username or display name.</p></div></div>
    <div className="action-grid"><label>Search members<input className="form-input" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Enter at least 2 characters"/></label><div className="align-end"><button className="action-submit" disabled={busy||query.trim().length<2} onClick={()=>void search()}>Search members</button></div></div>
    <div className="member-results">{members.map(member=><div key={member.id} className={"member-result "+(selectedIds.includes(member.id)?"selected":"")}><label className="toggle-row"><input type="checkbox" checked={selectedIds.includes(member.id)} onChange={e=>setSelectedIds(current=>e.target.checked?[...current,member.id]:current.filter(id=>id!==member.id))}/><b>{member.globalName||member.username}</b></label><small>{member.username} · {member.id}{member.bot?" · Bot":""}</small><button className="text-button" onClick={()=>setUserId(member.id)}>Use for cleanup</button></div>)}</div>
    <div className="divider"/><h2>Bulk moderation</h2><p className="muted-text">Select up to 10 human members from the search results. Role hierarchy and permissions are checked for every target; skipped members are reported.</p>
    <div className="action-grid">
      <label>Action<select className="form-input" value={bulkAction} onChange={e=>setBulkAction(e.target.value as typeof bulkAction)}><option value="timeout">Timeout</option><option value="kick">Kick</option><option value="ban">Ban</option></select></label>
      {bulkAction==="timeout"&&<label>Duration (minutes)<input className="form-input" type="number" min="1" max="40320" value={bulkMinutes} onChange={e=>setBulkMinutes(e.target.value)}/></label>}
      <label className="action-reason">Reason<textarea className="form-input" rows={2} maxLength={500} value={bulkReason} onChange={e=>setBulkReason(e.target.value)}/></label>
    </div>
    <button className="action-submit" disabled={busy||selectedIds.length===0||selectedIds.length>10||!bulkReason.trim()||(bulkAction==="timeout"&&(Number(bulkMinutes)<1||Number(bulkMinutes)>40320))} onClick={()=>void runBulkModeration()}>Apply to {selectedIds.length} selected member(s)</button>
    {bulkMessage&&<div className="action-success">{bulkMessage}</div>}
    <div className="divider"/>
    <h2>Delete a user's messages</h2><p className="muted-text">Scans up to 5,000 recent messages. Older messages are deleted individually. Discord's API limits bulk deletion of messages older than 14 days, but individual deletion may still be attempted.</p>
    <div className="action-grid">
      <label>Discord user ID<input className="form-input" value={userId} onChange={e=>setUserId(e.target.value)} placeholder="Select a member or enter an ID"/></label>
      <label>Channel scope<select className="form-input" value={channelId} onChange={e=>setChannelId(e.target.value)}><option value="">All accessible text channels</option>{channels.filter(c=>c.type===0||c.type===5).map(c=><option key={c.id} value={c.id}>#{c.name}</option>)}</select></label>
      <label>After (inclusive)<input className="form-input" type="date" value={after} onChange={e=>setAfter(e.target.value)}/></label>
      <label>Before (exclusive)<input className="form-input" type="date" value={before} onChange={e=>setBefore(e.target.value)}/></label>
      <label>Maximum messages to scan<input className="form-input" type="number" min="1" max="5000" value={scanLimit} onChange={e=>setScanLimit(e.target.value)}/></label>
    </div>
    <button className="action-submit" disabled={busy||!/^\d{17,20}$/.test(userId)||Number(scanLimit)<1||Number(scanLimit)>5000||Boolean(after&&before&&after>=before)} onClick={()=>void purge()}>{busy?"Working…":"Preview and delete matching messages"}</button>
    {message&&<div className="action-success">{message}</div>}
    <div className="divider"/><h2>Message tools</h2><p className="muted-text">Delete a message in this server, or edit a message sent by Noise Bot.</p>
    <div className="action-grid">
      <label>Channel<select className="form-input" value={messageChannel} onChange={e=>setMessageChannel(e.target.value)}><option value="">Choose channel</option>{channels.filter(c=>c.type===0||c.type===5).map(c=><option key={c.id} value={c.id}>#{c.name}</option>)}</select></label>
      <label>Message ID<input className="form-input" value={messageId} onChange={e=>setMessageId(e.target.value)} placeholder="Discord message ID"/></label>
      <label>Operation<select className="form-input" value={messageOperation} onChange={e=>setMessageOperation(e.target.value as typeof messageOperation)}><option value="delete">Delete message</option><option value="edit">Edit Noise Bot message</option></select></label>
      {messageOperation==="edit"&&<label className="action-reason">New message content<textarea className="form-input" rows={3} maxLength={2000} value={messageContent} onChange={e=>setMessageContent(e.target.value)}/></label>}
    </div>
    <button className="action-submit" disabled={busy||!messageChannel||!/^\d{17,20}$/.test(messageId)||(messageOperation==="edit"&&!messageContent.trim())} onClick={async()=>{if(!window.confirm(messageOperation==="delete"?"Permanently delete this message?":"Edit this Noise Bot message?"))return;setBusy(true);setMessageResult("");try{await api("/api/server/tools",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"message-action",operation:messageOperation,channelId:messageChannel,messageId,content:messageContent})});setMessageResult(messageOperation==="delete"?"Message deleted.":"Noise Bot message updated.");}catch(e){setMessageResult(e instanceof Error?e.message:"Message action failed.");}finally{setBusy(false);}}}>{messageOperation==="delete"?"Delete message":"Save message edit"}</button>
    {messageResult&&<div className="action-success">{messageResult}</div>}
  </section>;
}

function CaseTable({ cases }: { cases: Case[] }) {
  return <div className="table-wrap"><table><thead><tr><th>Case</th><th>Action</th><th>Member ID</th><th>Reason</th><th>Date</th></tr></thead><tbody>{cases.map(item => <tr key={item.id}><td>#{item.caseNumber}</td><td><span className="type">{item.type}</span></td><td>{item.targetId}</td><td className="reason">{item.reason}</td><td>{new Date(item.createdAt).toLocaleString()}</td></tr>)}{!cases.length && <EmptyRow text="No moderation records found. Connect the database to display case history."/>}</tbody></table></div>;
}
function EmptyRow({ text }: { text: string }) { return <tr><td colSpan={5} className="empty">{text}</td></tr>; }
function Placeholder({ icon, title, description }: { icon: ReactNode; title: string; description: string }) { return <div className="placeholder">{icon}<h2>{title}</h2><p>{description}</p></div>; }
createRoot(document.getElementById("root")!).render(<StrictMode><App/></StrictMode>);

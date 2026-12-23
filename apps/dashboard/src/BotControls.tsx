import { useEffect, useState } from "react";

type Channel = {id:string; name:string; type:number};
type Event = {id:string; action:string; targetId?:string|null; metadata:{kind:string;status?:string;result?:string;enabled?:boolean;time?:string;message?:string;channelId?:string;minutes?:number;memberId?:string;until?:number;expiresAt?:number}; createdAt:string};
export function BotControls() {
  const [channels,setChannels] = useState<Channel[]>([]);
  const [events,setEvents] = useState<Event[]>([]);
  const [kind,setKind] = useState("voice_disconnect");
  const [channelId,setChannel] = useState("");
  const [memberId,setMember] = useState("");
  const [minutes,setMinutes] = useState("30");
  const [time,setTime] = useState("08:00");
  const [message,setMessage] = useState("");
  const [enabled,setEnabled] = useState(true);
  const [notice,setNotice] = useState("");
  const [busy,setBusy] = useState(false);
  const voice = kind.startsWith("voice_");
  async function refresh() {
    try {
      const [g,c] = await Promise.all([fetch("/api/guild/overview"),fetch("/api/controls")]);
      if (!g.ok || !c.ok) throw new Error("Could not load controls.");
      setChannels((await g.json()).channels || []);
      setEvents((await c.json()).events || []);
    } catch(e) { setNotice(String(e)); }
  }
  useEffect(() => { void refresh(); const timer=setInterval(() => void refresh(),15000); return () => clearInterval(timer); },[]);
  async function submit() {
    if (kind === "voice_disconnect" && !window.confirm("Disconnect the selected member, or everyone if member ID is blank?")) return;
    setBusy(true); setNotice("");
    try {
      const r=await fetch("/api/controls",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({kind,channelId,memberId,minutes:Number(minutes),time,message,enabled})});
      const data=await r.json(); if(!r.ok) throw new Error(data.error || "Request failed.");
      setNotice(data.message); await refresh();
    } catch(e) { setNotice(String(e)); } finally {setBusy(false);}
  }
  function selectKind(k:string) {
    setKind(k); setChannel(""); setMember(""); setMessage(""); setNotice("");
    const saved=events.find(e=>e.action==="DASH_CONFIG" && e.metadata.kind===k)?.metadata;
    setEnabled(saved?.enabled ?? true); setTime(saved?.time ?? "08:00");
    setMessage(saved?.message ?? ""); setChannel(saved?.channelId ?? "");
  }
  return <>
    <section className="action-panel">
      <div className="section-head"><div><h2>Voice & automation controls</h2><p>Commands are processed by the running bot worker. Times are India time.</p></div></div>
      <div className="action-grid">
        <label>Control<select className="form-input" value={kind} onChange={e=>selectKind(e.target.value)}>
          <option value="voice_disconnect">Disconnect member / channel</option>
          <option value="voice_grant">Temporary voice access</option>
          <option value="greetings">Daily greeting</option>
          <option value="welcome">Welcome message</option>
        </select></label>
        <label>Channel<select className="form-input" value={channelId} onChange={e=>setChannel(e.target.value)}>
          <option value="">Select channel</option>
          {channels.filter(c=>voice ? c.type===2 : c.type===0).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
        </select></label>
        {voice && <label>Member ID {kind==="voice_disconnect" && "(blank = everyone)"}<input className="form-input" value={memberId} onChange={e=>setMember(e.target.value)} placeholder="Discord user ID"/></label>}
        {kind==="voice_grant" && <label>Access duration (minutes)<input className="form-input" type="number" min="1" max="1440" value={minutes} onChange={e=>setMinutes(e.target.value)}/></label>}
        {kind==="greetings" && <label>Daily time (IST)<input className="form-input" type="time" value={time} onChange={e=>setTime(e.target.value)}/></label>}
        {!voice && <><label>Message<textarea className="form-input" rows={3} maxLength={1000} value={message} onChange={e=>setMessage(e.target.value)} placeholder="Welcome message supports {user}"/></label>
        <label><input type="checkbox" checked={enabled} onChange={e=>setEnabled(e.target.checked)}/> Enabled</label></>}
      </div>
      <div className="action-footer"><span>{kind==="voice_grant" ? "Access expiry is stored in the database and retried after worker restarts." : "Changes require server management permission."}</span><button className="action-submit" disabled={busy || !channelId || (kind==="voice_grant" && !memberId)} onClick={()=>void submit()}>{busy?"Saving…":voice?"Execute":"Save configuration"}</button></div>
      {notice && <p>{notice}</p>}
    </section>
    <div className="section-head"><div><h2>Control activity</h2><p>Queued commands and bot results.</p></div><button className="text-button" onClick={()=>void refresh()}>Refresh</button></div>
    <div className="table-wrap"><table><thead><tr><th>Control</th><th>Status</th><th>Result</th><th>Time</th></tr></thead><tbody>
      {events.map(e=><tr key={e.id}><td>{e.metadata?.kind || e.action}{(e.metadata?.memberId || e.targetId) ? " · " + (e.metadata?.memberId || e.targetId) : ""}</td><td>{e.metadata?.status || (e.action==="DASH_CONFIG"?"Saved":e.action==="VC_ACCESS_ACTIVE"?"active":e.action==="VC_ACCESS_DONE"?"expired":"Queued")}{(e.metadata?.until || e.metadata?.expiresAt) ? " · expires " + new Date(e.metadata.until || e.metadata.expiresAt!).toLocaleTimeString() : ""}</td><td>{e.metadata?.result || "—"}</td><td>{new Date(e.createdAt).toLocaleString()}</td></tr>)}
    </tbody></table></div>
  </>;
}

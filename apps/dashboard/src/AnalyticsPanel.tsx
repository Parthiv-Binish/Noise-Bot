import { useEffect, useState } from "react";
type Data = { totalEvents:number; totalCases:number; events:Array<{action:string;count:number}>; cases:Array<{type:string;count:number}>; daily:Array<{day:string;count:number}>; community:Array<{kind:string;status:string;count:number}> };
export function AnalyticsPanel() {
  const [data,setData] = useState<Data | null>(null);
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(true);
  async function load() {
    setBusy(true); setError("");
    try { const response=await fetch("/api/analytics",{credentials:"same-origin"}); const result=await response.json(); if(!response.ok) throw new Error(result.error||"Analytics unavailable."); setData(result); }
    catch(e){setError(e instanceof Error?e.message:"Analytics unavailable.");} finally{setBusy(false);}
  }
  useEffect(()=>{void load();},[]);
  const maxDaily=Math.max(1,...(data?.daily.map(row=>row.count)??[]));
  return <section className="action-panel">
    <div className="section-head"><div><h2>Server analytics</h2><p>Verified database activity · last 7 days. Community items cover the last 30 days.</p></div><button className="text-button" onClick={()=>void load()} disabled={busy}>Refresh</button></div>
    {busy&&!data&&<p className="muted-text">Loading analytics…</p>}
    {error&&<p className="error">{error}</p>}
    {data&&<>
      <div className="stat-grid"><article><small>AUDIT EVENTS · 7D</small><strong>{data.totalEvents}</strong><em>Logged server actions</em></article><article><small>MODERATION CASES · 7D</small><strong>{data.totalCases}</strong><em>Persistent case records</em></article></div>
      <div className="divider"/>
      <h2>Daily activity</h2>
      <div className="analytics-bars">{data.daily.map(row=><div className="analytics-bar" key={row.day}><div className="analytics-track"><span style={{height:(row.count/maxDaily*100)+"%"}}/></div><strong>{row.count}</strong><small>{new Date(row.day+"T00:00:00").toLocaleDateString(undefined,{weekday:"short"})}</small></div>)}{!data.daily.length&&<p className="muted-text">No activity recorded yet.</p>}</div>
      <div className="divider"/>
      <div className="action-grid"><div><h2>Moderation breakdown</h2><div className="analytics-list">{data.cases.map(row=><div key={row.type}><span>{row.type.replaceAll("_"," ")}</span><strong>{row.count}</strong></div>)}{!data.cases.length&&<p className="muted-text">No moderation cases in this period.</p>}</div></div><div><h2>Event breakdown</h2><div className="analytics-list">{data.events.slice(0,12).map(row=><div key={row.action}><span>{row.action.replaceAll("_"," ")}</span><strong>{row.count}</strong></div>)}{!data.events.length&&<p className="muted-text">No audit events in this period.</p>}</div></div></div>
      <div className="divider"/>
      <h2>Community activity · 30 days</h2>
      <div className="analytics-list">{data.community.map(row=><div key={row.kind+row.status}><span>{row.kind.replaceAll("_"," ")} · {row.status.toLowerCase()}</span><strong>{row.count}</strong></div>)}{!data.community.length&&<p className="muted-text">No community items recorded yet.</p>}</div>
    </>}
  </section>;
}
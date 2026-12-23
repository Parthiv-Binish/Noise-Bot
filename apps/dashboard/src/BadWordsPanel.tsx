import { useEffect, useState } from "react";
type WordRow = { id: string; word: string; language: string; createdAt: string };

async function readJson(response: Response): Promise<any> {
  const raw = await response.text();
  let data: any;
  try {
    data = raw ? JSON.parse(raw) : {};
  } catch {
    const detail = raw.replace(/\\s+/g, " ").trim().slice(0, 180);
    throw new Error(`Server returned a non-JSON response (${response.status}). ${detail || "The API route may be missing or unavailable."}`);
  }
  if (!response.ok) throw new Error(data.error || `Dictionary request failed (${response.status}).`);
  return data;
}

export function BadWordsPanel() {
  const [builtins, setBuiltins] = useState<string[]>([]);
  const [custom, setCustom] = useState<WordRow[]>([]);
  const [word, setWord] = useState("");
  const [language, setLanguage] = useState("custom");
  const [query, setQuery] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function load() {
    const response = await fetch("/api/badwords", { credentials: "same-origin", headers: { Accept: "application/json" } });
    const data = await readJson(response);
    setBuiltins(Array.isArray(data.builtins) ? data.builtins : []);
    setCustom(Array.isArray(data.custom) ? data.custom : []);
  }

  useEffect(() => { void load().catch(error => setMessage(error instanceof Error ? error.message : "Could not load the dictionary.")); }, []);

  async function mutate(method: "POST" | "DELETE", value: string) {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/badwords", {
        method,
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ word: value, language })
      });
      await readJson(response);
      setWord("");
      await load();
      setMessage(method === "POST" ? "Blocked term added." : "Custom term removed.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Dictionary update failed.");
    } finally {
      setBusy(false);
    }
  }

  const normalized = query.trim().toLocaleLowerCase();
  const matches = (value: string) => !normalized || value.toLocaleLowerCase().includes(normalized);
  const customFiltered = custom.filter(item => matches(item.word));
  const builtinFiltered = builtins.filter(matches).slice(0, 100);

  return <section className="action-panel">
    <div className="section-head"><div><h2>Multilingual blocked-word dictionary</h2><p>Built-in language packs and server-specific terms. Built-in terms cannot be removed.</p></div></div>
    <div className="action-grid">
      <label>New blocked word or phrase<input className="form-input" value={word} maxLength={80} onChange={event => setWord(event.target.value)} placeholder="Enter a word or phrase"/></label>
      <label>Language<select className="form-input" value={language} onChange={event => setLanguage(event.target.value)}><option value="english">English</option><option value="malayalam">Malayalam</option><option value="manglish">Manglish</option><option value="hindi">Hindi / Hinglish</option><option value="tamil">Tamil</option><option value="telugu">Telugu</option><option value="custom">Other</option></select></label>
    </div>
    <button className="action-submit" disabled={busy || !word.trim()} onClick={() => void mutate("POST", word.trim())}>{busy ? "Saving…" : "Add blocked term"}</button>
    <div className="divider"/>
    <label>Search built-in and custom terms<input className="form-input" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search the dictionary"/></label>
    <div className="section-head"><div><h2>Server-specific terms ({customFiltered.length})</h2><p>These terms are stored per server and applied by the bot.</p></div></div>
    <div className="table-wrap"><table><thead><tr><th>Term</th><th>Language</th><th>Added</th><th></th></tr></thead><tbody>
      {customFiltered.map(item => <tr key={item.id}><td>{item.word}</td><td>{item.language}</td><td>{new Date(item.createdAt).toLocaleDateString()}</td><td><button className="text-button" disabled={busy} onClick={() => { if (window.confirm("Remove this custom blocked term?")) void mutate("DELETE", item.word); }}>Remove</button></td></tr>)}
      {!customFiltered.length && <tr><td colSpan={4}>No matching custom terms.</td></tr>}
    </tbody></table></div>
    <div className="section-head"><div><h2>Built-in terms ({builtins.length})</h2><p>English, Malayalam, Manglish, Hindi/Hinglish, Tamil and Telugu.</p></div></div>
    <div className="role-checks">{builtinFiltered.map(value => <span key={value} className="type">{value}</span>)}{!builtinFiltered.length && <span className="muted-text">{builtins.length ? "No matching built-in terms." : "Built-in terms could not be loaded."}</span>}</div>
    {message && <div className={/failed|could not|non-JSON|unavailable/i.test(message) ? "error" : "action-success"}>{message}</div>}
  </section>;
}

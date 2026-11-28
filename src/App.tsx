import React, { useCallback, useEffect, useState } from 'react';
import { api } from './api';
import Overview from './pages/Overview';
import Campaigns from './pages/Campaigns';
import Diagnose from './pages/Diagnose';
import Decide from './pages/Decide';
import Tasks from './pages/Tasks';
import DataPage from './pages/Data';
import SettingsPage from './pages/Settings';
import Copilot from './Copilot';

export type Bundle = any;
export interface Ctx { data: Bundle; asOf: string; setAsOf: (d: string) => void; reload: () => Promise<void>; go: (p: string, arg?: any) => void; ask: (q: string) => void; }

const PAGES = [
  ['overview', 'Overview', 'Funnel, targets, projection'],
  ['campaigns', 'Campaigns', 'Performance by campaign'],
  ['diagnose', 'Diagnose', 'Bottlenecks and drivers'],
  ['decide', 'Plan & decide', 'Scale / change / stop, planner'],
  ['tasks', 'Tasks', 'Owners, deadlines, actions'],
  ['data', 'Data', 'Edit records, data quality'],
  ['settings', 'Settings', 'Targets, rules, reset'],
] as const;

export default function App() {
  const [status, setStatus] = useState<any>(null);
  const [data, setData] = useState<Bundle | null>(null);
  const [asOf, setAsOfState] = useState<string>('');
  const [page, setPage] = useState<string>(() => location.hash.slice(1) || 'overview');
  const [pageArg, setPageArg] = useState<any>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [chatOpen, setChatOpen] = useState(() => window.innerWidth > 1300);
  const [pendingAsk, setPendingAsk] = useState<string | null>(null);

  const load = useCallback(async (d?: string) => {
    try { setErr(''); const j = await api.metrics(d); setData(j); if (!d) setAsOfState(j.as_of); }
    catch (e: any) { setErr(e.message); }
  }, []);
  useEffect(() => { (async () => { try { const s = await api.status(); setStatus(s); if (s.seeded) await load(); } catch (e: any) { setErr(e.message); } })(); }, [load]);
  useEffect(() => { const h = () => setPage(location.hash.slice(1) || 'overview'); window.addEventListener('hashchange', h); return () => window.removeEventListener('hashchange', h); }, []);

  const setAsOf = (d: string) => { setAsOfState(d); load(d); };
  const reload = async () => { await load(asOf || undefined); };
  const go = (p: string, arg?: any) => { setPageArg(arg ?? null); location.hash = p; setPage(p); };
  const ask = (q: string) => { setChatOpen(true); setPendingAsk(q); };

  if (!status) return <div className="boot">{err ? <><b>Could not reach the server.</b><p>{err}</p></> : 'Loading Growth Center…'}</div>;
  if (!status.database) return (
    <div className="boot"><h2>Database not connected</h2>
      <p>Set <code>DATABASE_URL</code> to your Supabase connection string (Transaction pooler, port 6543) in Vercel → Settings → Environment Variables, then redeploy.</p>
      {status.database_error && <pre>{status.database_error}</pre>}</div>);
  if (!status.seeded) return (
    <div className="boot"><h2>CampusFest Growth Center</h2><p>The database is connected but empty. Load the original attendee dataset (all rows, duplicates included, exactly as supplied).</p>
      <button className="btn primary" disabled={busy} onClick={async () => { setBusy(true); try { await api.setup('seed'); setStatus({ ...status, seeded: true }); await load(); } catch (e: any) { setErr(e.message); } setBusy(false); }}>{busy ? 'Loading 28,000 rows…' : 'Load original data'}</button>
      {err && <p className="error">{err}</p>}</div>);
  if (!data) return <div className="boot">{err ? <p className="error">{err}</p> : 'Crunching the numbers…'}</div>;

  const ctx: Ctx = { data, asOf, setAsOf, reload, go, ask };
  const ev = data.event;
  const P = { overview: Overview, campaigns: Campaigns, diagnose: Diagnose, decide: Decide, tasks: Tasks, data: DataPage, settings: SettingsPage } as any;
  const Page = P[page] || Overview;
  const openTasks = (data.tasks || []).filter((t: any) => t.status !== 'done').length;
  const stops = (data.flags || []).filter((f: any) => f.recommendation === 'STOP').length;

  return (
    <div className={`shell ${chatOpen ? 'with-chat' : ''}`}>
      <aside className="nav">
        <div className="brand"><div className="logo">↗</div><div><b>Growth Center</b><span>{ev.event_name}</span></div></div>
        {PAGES.map(([k, label, sub]) => (
          <button key={k} className={`nav-i ${page === k ? 'on' : ''}`} onClick={() => go(k)}>
            <span>{label}{k === 'tasks' && openTasks > 0 && <em>{openTasks}</em>}{k === 'decide' && stops > 0 && <em className="bad">{stops}</em>}</span><small>{sub}</small>
          </button>))}
        <div className="nav-foot">Data is synthetic (provided dataset). Counting follows the dataset's read-me rules.</div>
      </aside>
      <main className="main">
        <div className="topbar">
          <div className="asof">
            <label>Data as of</label>
            <input type="date" value={asOf} min={String(ev.history_start).slice(0, 10)} max={String(ev.history_end).slice(0, 10)} onChange={e => e.target.value && setAsOf(e.target.value)} />
            <div className="quick">
              {[['Launch', String(ev.history_start).slice(0, 10)], ['Target revised', '2025-03-15'], ['Pre-event', String(ev.event_starts_at).slice(0, 10) > '' ? addDays(String(ev.event_starts_at).slice(0, 10), -1) : ''], ['Latest', data.default_as_of]].filter(x => x[1]).map(([l, d]) => (
                <button key={l} className={`chip ${asOf === d ? 'on' : ''}`} onClick={() => setAsOf(d)}>{l}</button>))}
            </div>
          </div>
          <div className="top-r">
            <span className="muted">Event {String(ev.event_starts_at).slice(0, 10)} → {String(ev.event_ends_at).slice(0, 10)}</span>
            <button className="btn" onClick={() => reload()}>Refresh</button>
            <button className={`btn ${chatOpen ? '' : 'primary'}`} onClick={() => setChatOpen(!chatOpen)}>{chatOpen ? 'Hide copilot' : 'Ask the copilot'}</button>
          </div>
        </div>
        {err && <div className="error">{err}</div>}
        <Page ctx={ctx} arg={pageArg} />
      </main>
      {chatOpen && <Copilot ctx={ctx} copilotReady={status.copilot} pendingAsk={pendingAsk} clearPending={() => setPendingAsk(null)} onClose={() => setChatOpen(false)} />}
    </div>
  );
}

function addDays(d: string, k: number) { return new Date(Date.parse(d + 'T00:00:00Z') + k * 864e5).toISOString().slice(0, 10); }

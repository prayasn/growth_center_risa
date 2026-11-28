import React, { useState } from 'react';
import { ResponsiveContainer, ComposedChart, Bar as RBar, Line, XAxis, YAxis, Tooltip, CartesianGrid, Legend, Cell } from 'recharts';
import type { Ctx } from '../App';
import { Card, Call, inr, nfmt, pct } from '../ui';
import { api } from '../api';

const BAND: Record<string, string> = { scale: '#22c55e', change: '#eab308', stop: '#ef4444', 'no spend': '#cbd5e1', 'no target': '#cbd5e1' };

export default function Campaigns({ ctx, arg }: { ctx: Ctx; arg?: any }) {
  const { data, ask, reload } = ctx;
  const [sel, setSel] = useState<string>(arg || data.campaigns[0]?.campaign_id);
  const [sort, setSort] = useState<string>('cost_per_visitor_inr');
  const rows = [...data.campaigns].sort((a: any, b: any) => (a[sort] ?? 1e12) - (b[sort] ?? 1e12));
  const c = data.campaigns.find((x: any) => x.campaign_id === sel);
  const f = data.flags.find((x: any) => x.campaign_id === sel);
  const w = data.weekly.find((x: any) => x.campaign_id === sel);
  const weeks = (w?.weeks || []).filter((x: any) => x.spend_inr || x.registrations).map((x: any) => ({
    ...x, label: x.week_start.slice(5), rolling: typeof x.window_cost_per_registration_inr === 'number' ? x.window_cost_per_registration_inr : null,
  }));
  const postEvent = data.projection.mode !== 'projection';
  const H = ({ k, children }: { k: string; children: React.ReactNode }) => <th className={`sortable ${sort === k ? 'on' : ''}`} onClick={() => setSort(k)}>{children}</th>;
  const [msg, setMsg] = useState('');
  const quickTask = async () => {
    await api.mutate({ op: 'insert', table: 'tasks', values: { title: `${f.recommendation}: ${c.campaign_name}`, description: f.reason, campaign_id: c.campaign_id, owner_name: c.owner_name, priority: f.recommendation === 'STOP' ? 'high' : 'medium' } });
    setMsg('Task created'); await reload();
  };
  return (
    <div className="page">
      <div className="page-h"><h1>Campaigns</h1><p>Every campaign's funnel and unit costs as of <b>{data.as_of}</b>. Click a row for its weekly trend; click a header to sort. Costs here are season-to-date; the <b>Call</b> uses the recent rolling window, so a campaign can be expensive overall but efficient lately.</p></div>
      <Card>
        <div className="tscroll"><table className="t hover">
          <thead><tr><th>Campaign</th><th>Owner</th><H k="spend_inr">Spend</H><H k="registered_people">Registered</H><H k="verified_visitors">Visitors</H><H k="showup_pct">Show-up</H><H k="cost_per_registration_inr">₹ / reg</H><H k="cost_per_visitor_inr">₹ / visitor</H><th>Spend share → visitor share</th><th>Call</th></tr></thead>
          <tbody>{rows.map((r: any) => {
            const fl = data.flags.find((x: any) => x.campaign_id === r.campaign_id);
            return (<tr key={r.campaign_id} className={sel === r.campaign_id ? 'sel' : ''} onClick={() => setSel(r.campaign_id)}>
              <td><b>{r.campaign_name}</b><div className="muted small">{r.channel} · {r.status}</div></td><td>{r.owner_name}</td>
              <td className="r">{inr(r.spend_inr)}</td><td className="r">{nfmt(r.registered_people)}</td><td className="r">{postEvent ? nfmt(r.verified_visitors) : '–'}</td>
              <td className="r">{postEvent ? pct(r.showup_pct) : '–'}</td><td className="r">{inr(r.cost_per_registration_inr)}</td><td className="r">{postEvent ? inr(r.cost_per_visitor_inr) : '–'}</td>
              <td><div className="share"><span style={{ width: `${r.share_of_spend_pct || 0}%` }} className="s1" /><span style={{ width: `${r.share_of_campaign_visitors_pct || 0}%` }} className="s2" /></div><div className="muted small">{pct(r.share_of_spend_pct)} of spend → {postEvent ? pct(r.share_of_campaign_visitors_pct) : '–'} of visitors</div></td>
              <td>{fl && <Call rec={fl.recommendation} />}</td></tr>);
          })}</tbody></table></div>
      </Card>
      {c && (<div className="grid2 wide-left">
        <Card title={`${c.campaign_name}: weekly cost per registration`} right={<button className="link" onClick={() => ask(`Diagnose ${c.campaign_name}: what is working, what is not, and what should we do next?`)}>Ask the copilot →</button>}
          note="Bars: registrations per week (coloured by the scale / change / stop band). Line: rolling cost per registration. Dashed: target.">
          <ResponsiveContainer width="100%" height={280}>
            <ComposedChart data={weeks} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid stroke="#eee" vertical={false} />
              <XAxis dataKey="label" fontSize={11} />
              <YAxis yAxisId="l" fontSize={11} width={36} />
              <YAxis yAxisId="r" orientation="right" fontSize={11} width={44} tickFormatter={v => `₹${v}`} />
              <Tooltip formatter={(v: any, n: any) => (String(n).includes('₹') || String(n).includes('cost') ? inr(v) : nfmt(v))} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <RBar yAxisId="l" dataKey="registrations" name="Registrations">{weeks.map((x: any, i: number) => <Cell key={i} fill={BAND[x.band] || '#94a3b8'} />)}</RBar>
              <Line yAxisId="r" dataKey="rolling" name={`${data.settings.window_weeks}-week cost / reg`} stroke="#0440B0" strokeWidth={2} dot={{ r: 2 }} />
              <Line yAxisId="r" dataKey="target_cpr_inr" name="Target cost / reg" stroke="#111" strokeDasharray="5 4" dot={false} />
            </ComposedChart>
          </ResponsiveContainer>
        </Card>
        <Card title="Funnel and call">
          <table className="t"><tbody>
            <tr><td>Identified people</td><td className="r">{nfmt(c.identified_people)}</td></tr>
            <tr><td>Started registration</td><td className="r">{nfmt(c.people_started_registration)}</td></tr>
            <tr><td>Registered</td><td className="r">{nfmt(c.registered_people)} <span className="muted">({pct(c.identified_to_registered_pct)})</span></td></tr>
            <tr><td>Confirmed now</td><td className="r">{nfmt(c.confirmed_people)} <span className="muted">({pct(c.registered_to_confirmed_pct)})</span></td></tr>
            <tr><td>Cancelled / waitlisted</td><td className="r">{nfmt(c.cancelled_people)} / {nfmt(c.waitlisted_people)}</td></tr>
            <tr><td>Verified visitors</td><td className="r">{postEvent ? <>{nfmt(c.verified_visitors)} <span className="muted">({pct(c.showup_pct)} of registered)</span></> : 'after the event'}</td></tr>
            <tr><td>CTR (clicks ÷ impressions)</td><td className="r">{pct(c.ctr_pct, 1)}</td></tr>
          </tbody></table>
          {f && <div className={`callbox ${f.recommendation}`}><Call rec={f.recommendation} /> <span>{f.reason}</span></div>}
          {f && f.recommendation !== 'HOLD' && <button className="btn" onClick={quickTask}>Create a task from this call</button>} {msg && <span className="ok">{msg}</span>}
        </Card>
      </div>)}
    </div>
  );
}

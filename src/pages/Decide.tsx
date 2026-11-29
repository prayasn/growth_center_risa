import React, { useEffect, useState } from 'react';
import type { Ctx } from '../App';
import { Card, Call, inr, nfmt, pct, Tag } from '../ui';
import { api } from '../api';

export default function Decide({ ctx }: { ctx: Ctx }) {
  const { data, reload, ask, go } = ctx;
  const base = data.planner;
  const [spend, setSpend] = useState<Record<string, number>>(() => Object.fromEntries(base.scenarios[1].by_campaign.map((r: any) => [r.campaign_id, r.plan_spend_inr])));
  const [plan, setPlan] = useState<any>(base);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  useEffect(() => { const t = setTimeout(async () => { try { setPlan(await api.plan(spend)); } catch (e: any) { setMsg(e.message); } }, 250); return () => clearTimeout(t); }, [JSON.stringify(spend)]);
  const createTask = async (f: any) => {
    const c = data.campaign_settings.find((x: any) => x.campaign_id === f.campaign_id);
    await api.mutate({ op: 'insert', table: 'tasks', values: { title: `${f.recommendation}: ${f.campaign_name}`, description: f.reason, campaign_id: f.campaign_id, owner_name: c?.owner_name, priority: f.recommendation === 'STOP' ? 'high' : 'medium' } });
    setMsg(`Task created for ${f.campaign_name}`); await reload();
  };
  const savePlan = async () => {
    setBusy(true);
    for (const c of data.campaign_settings) if (Number(c.plan_spend_inr) !== spend[c.campaign_id]) await api.mutate({ op: 'update', table: 'campaigns', row_id: c.row_id, values: { plan_spend_inr: spend[c.campaign_id] } });
    setBusy(false); setMsg('Plan saved'); await reload();
  };
  const sc = plan.scenarios;
  const b = sc[1];
  const total = Object.values(spend).reduce((s, v) => s + Number(v || 0), 0) + data.settings.showup_program_spend_inr;
  return (
    <div className="page">
      <div className="page-h"><h1>Plan & decide</h1><p>What to scale, change or stop now, and how next edition's budget should be split.</p></div>
      {msg && <div className="ok-bar">{msg}</div>}
      <Card title={`Calls as of ${data.as_of}`} right={<button className="link" onClick={() => ask('Which campaigns should we scale, change or stop right now, and where should the money go?')}>Ask the copilot →</button>}
        note={data.flags[0]?.reason?.startsWith('Post-event') ? 'After the event, each campaign is judged on its season cost per verified visitor against the campaign average (scale ≤ 1×, change ≤ 1.5×, stop above). Pick an earlier date to see the in-season weekly calls.' : `Rule: ${data.settings.window_weeks}-week rolling cost per registration against each campaign's target (default: budget ÷ registration goal of the target in force). Scale ≤ 1×; change up to ${data.settings.stop_multiplier}×; stop above ${data.settings.stop_multiplier}× for ${data.settings.consecutive_stop_weeks} weeks (needs ${data.settings.window_weeks} active weeks), or over a campaign's hard stop in any week. Edit these in Settings.`}>
        <table className="t"><thead><tr><th>Campaign</th><th>Call</th><th>Why</th><th></th></tr></thead><tbody>
          {data.flags.map((f: any) => (<tr key={f.campaign_id}><td><button className="link" onClick={() => go('campaigns', f.campaign_id)}><b>{f.campaign_name}</b></button></td><td><Call rec={f.recommendation} /></td><td className="small">{f.reason}</td>
            <td>{f.recommendation !== 'HOLD' && <button className="btn sm" onClick={() => createTask(f)}>Create task</button>}</td></tr>))}
        </tbody></table>
      </Card>

      <Card title="Next edition planner" right={<Tag kind="assumption">model · {base.based_on}</Tag>}
        note={`${plan.formula}. Change any spend to see the effect. Assumptions: ${plan.assumptions.join(' · ')}. Edit them in Settings.`}>
        <div className="scen">
          {sc.map((s: any) => (<div key={s.scenario} className={`scen-c ${s.scenario === 'base' ? 'main' : ''}`}>
            <div className="scen-l">{s.scenario.toUpperCase()}{s.scenario === 'base' ? ' (plan)' : ''}</div>
            <div className="scen-v">{nfmt(s.total_visitors)}</div>
            <div className="scen-s">{s.change_vs_last_year_pct >= 0 ? '+' : ''}{pct(s.change_vs_last_year_pct)} vs last year · {inr(s.cost_per_visitor_inr)} per visitor</div>
          </div>))}
          <div className="scen-c info"><div className="scen-l">BUDGET</div><div className="scen-v sm">{inr(total)}</div><div className={`scen-s ${total > plan.plan_budget_inr ? 'bad-t' : ''}`}>of {inr(plan.plan_budget_inr)} {total > plan.plan_budget_inr ? `· over by ${inr(total - plan.plan_budget_inr)}` : `· ${inr(plan.plan_budget_inr - total)} left`}</div></div>
        </div>
        <table className="t">
          <thead><tr><th>Campaign</th><th className="r">Last year spend</th><th className="r">Last year visitors</th><th className="r">₹ / visitor</th><th>Plan spend</th><th className="r">Base visitors</th><th className="r">Change</th><th>Note</th></tr></thead>
          <tbody>{b.by_campaign.map((r: any) => (<tr key={r.campaign_id}>
            <td><b>{r.campaign_name}</b></td><td className="r">{inr(r.last_year_spend_inr)}</td><td className="r">{nfmt(r.last_year_visitors)}</td><td className="r">{inr(r.last_year_visitors ? r.last_year_spend_inr / r.last_year_visitors : null)}</td>
            <td><input className="num" type="number" step={1000} min={0} value={spend[r.campaign_id] ?? 0} onChange={e => setSpend({ ...spend, [r.campaign_id]: Math.max(0, Number(e.target.value)) })} /></td>
            <td className="r"><b>{nfmt(r.visitors)}</b></td><td className={`r ${r.visitors >= r.last_year_visitors ? 'c-good' : 'c-bad'}`}>{r.visitors - r.last_year_visitors >= 0 ? '+' : ''}{nfmt(r.visitors - r.last_year_visitors)}</td><td className="small muted">{r.note}</td></tr>))}
            <tr><td>Show-up program + gate fixes</td><td className="r">–</td><td className="r">–</td><td></td><td className="r">{inr(data.settings.showup_program_spend_inr)}</td><td className="r"><b>+{nfmt(b.showup_program_lift + b.gate_recovery)}</b></td><td></td><td className="small muted">lift on confirmed + gate recovery</td></tr>
            <tr><td>Walk-ins</td><td></td><td className="r">{nfmt(plan.last_year.walk_ins)}</td><td></td><td></td><td className="r"><b>{nfmt(b.walk_ins)}</b></td><td></td><td></td></tr>
            <tr className="sum"><td>Total</td><td className="r">{inr(plan.last_year.spend_inr)}</td><td className="r">{nfmt(plan.last_year.visitors)}</td><td></td><td className="r">{inr(total)}</td><td className="r">{nfmt(b.total_visitors)}</td><td className="r">{b.vs_plan_target >= 0 ? '+' : ''}{nfmt(b.vs_plan_target)} vs plan target {nfmt(plan.plan_target_visitors)}</td><td></td></tr>
          </tbody>
        </table>
        <div className="row-btns"><button className="btn primary" disabled={busy} onClick={savePlan}>{busy ? 'Saving…' : 'Save as the plan'}</button>
          <button className="btn" onClick={() => setSpend(Object.fromEntries(base.scenarios[1].by_campaign.map((r: any) => [r.campaign_id, r.plan_spend_inr])))}>Undo changes</button>
          <button className="link" onClick={() => ask('Using the planner, what is the best way to split the next edition budget, and what is the risk in that plan?')}>Ask the copilot to optimise →</button></div>
      </Card>
    </div>
  );
}

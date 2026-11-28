import React from 'react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, Legend, CartesianGrid } from 'recharts';
import type { Ctx } from '../App';
import { Card, inr, nfmt, pct, Tag } from '../ui';

export default function Diagnose({ ctx }: { ctx: Ctx }) {
  const { data, ask } = ctx;
  const D = data.diagnose;
  const O = D.overall_stage_rates_pct;
  const stages = [['identified_to_started', 'Identified → started'], ['started_to_registered', 'Started → registered'], ['registered_to_confirmed', 'Registered → confirmed'], ['confirmed_to_visited', 'Confirmed → visited']];
  const cell = (v: number | null, o: number | null) => {
    if (v === null || o === null) return <td className="r muted">–</td>;
    const g = (v - o) / o; const cls = g < -0.1 ? 'c-bad' : g < -0.03 ? 'c-warn' : g > 0.05 ? 'c-good' : '';
    return <td className={`r ${cls}`}>{pct(v)}</td>;
  };
  const shares = data.campaigns.map((c: any) => ({ name: c.campaign_name.replace(' Partnerships', '').replace(' Ambassadors', ' Amb.'), spend: c.share_of_spend_pct, visitors: c.share_of_campaign_visitors_pct }));
  const post = data.projection.mode !== 'projection';
  return (
    <div className="page">
      <div className="page-h"><h1>Diagnose</h1><p>Where people drop out, which campaigns under-perform, and what moves with show-up. As of <b>{data.as_of}</b>.</p></div>
      <Card title="Stage conversion by campaign" right={<button className="link" onClick={() => ask('Where is the biggest bottleneck in the funnel and which campaigns cause it?')}>Ask the copilot →</button>}
        note="Green = clearly above the all-campaign rate, amber = slightly below, red = more than 10% below. The bottleneck column names each campaign's weakest stage relative to the average.">
        <div className="tscroll"><table className="t">
          <thead><tr><th>Campaign</th>{stages.map(s => <th key={s[0]} className="r">{s[1]}</th>)}<th>Bottleneck</th></tr></thead>
          <tbody>
            <tr className="sum"><td>All campaigns</td>{stages.map(s => <td key={s[0]} className="r">{pct(O[s[0]])}</td>)}<td></td></tr>
            {D.stage_rates_by_campaign_pct.map((r: any) => (<tr key={r.campaign_id}><td><b>{r.campaign_name}</b></td>{stages.map(s => <React.Fragment key={s[0]}>{cell(r[s[0]], O[s[0]])}</React.Fragment>)}<td className="small">{r.bottleneck}</td></tr>))}
          </tbody></table></div>
      </Card>
      <div className="grid2">
        <Card title="Share of spend vs share of visitors" note={post ? 'A campaign whose spend bar is longer than its visitor bar costs more per visitor than average.' : 'Visitor shares appear after the event starts.'}>
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={shares} layout="vertical" margin={{ left: 10, right: 16 }}>
              <CartesianGrid stroke="#eee" horizontal={false} />
              <XAxis type="number" fontSize={11} tickFormatter={v => `${v}%`} />
              <YAxis type="category" dataKey="name" fontSize={11} width={110} />
              <Tooltip formatter={(v: any) => `${v}%`} /><Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="spend" name="Share of spend" fill="#94a3b8" /><Bar dataKey="visitors" name="Share of campaign visitors" fill="#0440B0" />
            </BarChart>
          </ResponsiveContainer>
        </Card>
        <Card title="Spend saturation check" note="Cost per registration in the first half of each campaign's spend vs the second half. A big rise means diminishing returns; a fall can mean a lagged response.">
          <table className="t small"><thead><tr><th>Campaign</th><th className="r">1st half ₹/reg</th><th className="r">2nd half ₹/reg</th><th className="r">Change</th></tr></thead><tbody>
            {D.spend_saturation_check.map((r: any) => (<tr key={r.campaign_name}><td>{r.campaign_name}</td><td className="r">{inr(r.first_half_cpr_inr)}</td><td className="r">{inr(r.second_half_cpr_inr)}</td>
              <td className={`r ${r.second_half_cpr_inr > r.first_half_cpr_inr * 1.2 ? 'c-bad' : r.second_half_cpr_inr < r.first_half_cpr_inr * 0.8 ? 'c-good' : ''}`}>{r.first_half_cpr_inr && r.second_half_cpr_inr ? pct(100 * (r.second_half_cpr_inr / r.first_half_cpr_inr - 1)) : '–'}</td></tr>))}
          </tbody></table>
        </Card>
      </div>
      <div className="grid2">
        <Card title="What moves with show-up (confirmed registrants)" right={<Tag kind="assumption">association, not cause</Tag>} note={D.signals_note}>
          <table className="t small"><thead><tr><th>Signal</th><th className="r">People with it</th><th className="r">Show-up with</th><th className="r">Show-up without</th></tr></thead><tbody>
            {D.engagement_signals_among_confirmed.map((s: any) => (<tr key={s.signal}><td>{s.signal.replace(/_/g, ' ')}</td><td className="r">{nfmt(s.confirmed_with)}</td><td className="r"><b>{pct(s.showup_with_pct, 1)}</b></td><td className="r">{pct(s.showup_without_pct, 1)}</td></tr>))}
          </tbody></table>
        </Card>
        <Card title="Opt-outs, gate and timing">
          <table className="t small"><tbody>
            {D.opt_outs_by_campaign.filter((o: any) => o.people_opted_out).sort((a: any, b: any) => b.people_opted_out - a.people_opted_out).map((o: any) => (<tr key={o.campaign_name}><td>Opt-outs: {o.campaign_name}</td><td className="r">{nfmt(o.people_opted_out)}</td></tr>))}
            <tr><td>External people seen at the gate but never verified</td><td className="r">{nfmt(D.gate.external_people_seen_at_gate_never_verified)}</td></tr>
            {D.gate.peak_admission_hour && <tr><td>Peak admission hour ({D.gate.peak_admission_hour.hour})</td><td className="r">{nfmt(D.gate.peak_admission_hour.admissions)}</td></tr>}
          </tbody></table>
          {D.showup_by_registration_lead_time && (<><h4 className="sub">Show-up by how early people registered</h4>
            <table className="t small"><tbody>{D.showup_by_registration_lead_time.map((b: any) => (<tr key={b.days_before_event}><td>{b.days_before_event} days before</td><td className="r">{nfmt(b.registrations)} regs</td><td className="r">{pct(b.showup_pct)}</td></tr>))}</tbody></table></>)}
        </Card>
      </div>
    </div>
  );
}

import React from 'react';
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid, Legend, ReferenceLine } from 'recharts';
import type { Ctx } from '../App';
import { Card, Kpi, Call, inr, nfmt, pct, Tag } from '../ui';

export default function Overview({ ctx }: { ctx: Ctx }) {
  const { data, asOf, go, ask } = ctx;
  const T = data.totals, PJ = data.projection, tg = T.target;
  const tone = (p: number | null) => (p === null ? 'neutral' : p >= 100 ? 'good' : p >= 85 ? 'warn' : 'bad');
  const ts = data.timeseries.filter((_: any, i: number, a: any[]) => i % 2 === 0 || i === a.length - 1);
  const funnel = [
    ['Identified external people', T.identified_external_people],
    ['Registered', T.registered_external_people],
    ['Confirmed (latest status)', T.confirmed_external_people],
    ['Verified visitors', T.verified_external_visitors],
  ];
  const maxF = Math.max(...funnel.map(f => Number(f[1])), 1);
  const preEvent = PJ.mode === 'projection';
  return (
    <div className="page">
      <div className="page-h"><h1>Overview</h1><p>Where the attendee funnel stands on <b>{asOf}</b> against the target in force{tg ? <> (<i>{tg.version}</i>)</> : null}.</p></div>
      <div className="kpis">
        <Kpi label="Verified unique visitors" value={nfmt(T.verified_external_visitors)} sub={tg ? <>goal {nfmt(tg.visitors_goal)} · {pct(T.vs_target?.visitors_pct)}</> : 'no target'} tone={preEvent ? 'neutral' : tone(T.vs_target?.visitors_pct)} foot={preEvent ? 'Event not started yet' : `${nfmt(T.visitors_from_campaigns)} via campaigns · ${nfmt(T.walk_in_or_unattributed_visitors)} walk-ins`} />
        <Kpi label={preEvent ? 'Projected final visitors' : 'Final vs goal'} value={nfmt(PJ.projected_visitors)} sub={PJ.target_visitors ? <>{PJ.gap_vs_target >= 0 ? '+' : ''}{nfmt(PJ.gap_vs_target)} vs goal</> : ''} tone={PJ.target_visitors ? (PJ.gap_vs_target >= 0 ? 'good' : PJ.below_alert_threshold ? 'bad' : 'warn') : 'neutral'} foot={preEvent ? <Tag kind="assumption">projection</Tag> : PJ.mode} />
        <Kpi label="Registered people" value={nfmt(T.registered_external_people)} sub={tg ? <>goal {nfmt(tg.registration_goal)} · {pct(T.vs_target?.registered_pct)}</> : ''} tone={tone(T.vs_target?.registered_pct)} foot={`${nfmt(T.confirmed_external_people)} confirmed · ${nfmt(T.registration_status_counts.cancelled || 0)} cancelled · ${nfmt(T.registration_status_counts.waitlisted || 0)} waitlisted`} />
        <Kpi label="Identified people" value={nfmt(T.identified_external_people)} sub={tg ? <>goal {nfmt(tg.identified_goal)} · {pct(T.vs_target?.identified_pct)}</> : ''} tone={tone(T.vs_target?.identified_pct)} />
        <Kpi label="Marketing spend" value={inr(T.marketing_spend_inr)} sub={tg ? <>budget {inr(tg.budget_inr)} · {pct(T.vs_target?.budget_used_pct)} used</> : ''} tone="neutral" foot={T.verified_external_visitors ? `${inr(T.marketing_spend_inr / T.verified_external_visitors)} per visitor` : `${inr(T.registered_external_people ? T.marketing_spend_inr / T.registered_external_people : null)} per registration`} />
      </div>

      <div className="grid2">
        <Card title="Cumulative progress against goals" right={<button className="link" onClick={() => ask('Are we on track to hit the visitor goal? What is driving the gap?')}>Ask why →</button>}>
          <ResponsiveContainer width="100%" height={280}>
            <LineChart data={ts} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
              <CartesianGrid stroke="#eee" vertical={false} />
              <XAxis dataKey="date" tickFormatter={d => d.slice(5)} fontSize={11} minTickGap={24} />
              <YAxis fontSize={11} width={44} />
              <Tooltip formatter={(v: any) => nfmt(v)} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Line dataKey="registered" name="Registered" stroke="#0440B0" dot={false} strokeWidth={2} />
              <Line dataKey="registration_goal" name="Registration goal" stroke="#0440B0" strokeDasharray="5 4" dot={false} strokeWidth={1.2} />
              <Line dataKey="visitors" name="Verified visitors" stroke="#16a34a" dot={false} strokeWidth={2} />
              <Line dataKey="visitors_goal" name="Visitor goal" stroke="#16a34a" strokeDasharray="5 4" dot={false} strokeWidth={1.2} />
              <ReferenceLine x="2025-03-15" stroke="#999" strokeDasharray="2 3" label={{ value: 'target revised', fontSize: 10, fill: '#777', position: 'insideTopLeft' }} />
            </LineChart>
          </ResponsiveContainer>
        </Card>
        <Card title="Funnel" note="Reach, impressions and sessions are anonymous event counts, so they are shown as activity, not as people.">
          <div className="activity-line">Activity to date: {nfmt(T.activity.reported_reach)} reported reach · {nfmt(T.activity.clicks)} clicks · {nfmt(T.activity.landing_page_sessions)} sessions</div>
          <div className="funnel">
            {funnel.map(([l, v], i) => (
              <div key={String(l)} className="f-row">
                <div className="f-l">{l}</div>
                <div className="f-b"><div style={{ width: `${(Number(v) / maxF) * 100}%` }} /></div>
                <div className="f-v">{nfmt(v)}{i > 0 && Number(funnel[i - 1][1]) ? <small>{pct(100 * Number(v) / Number(funnel[i - 1][1]))}</small> : null}</div>
              </div>))}
          </div>
        </Card>
      </div>

      <div className="grid2">
        <Card title="This week's calls" right={<button className="link" onClick={() => go('decide')}>Details →</button>} note={data.flags[0]?.reason?.startsWith('Post-event') ? 'After the event, each campaign is judged on its season cost per verified visitor against the campaign average (scale ≤ 1×, change ≤ 1.5×, stop above). Pick an earlier date to see the in-season weekly calls.' : `Rule: ${data.settings.window_weeks}-week rolling cost per registration vs target. Scale ≤ 1×, change ≤ ${data.settings.stop_multiplier}×, stop above for ${data.settings.consecutive_stop_weeks} weeks.`}>
          <table className="t"><tbody>
            {data.flags.map((f: any) => (<tr key={f.campaign_id}><td><b>{f.campaign_name}</b></td><td><Call rec={f.recommendation} /></td><td className="muted small">{f.reason}</td></tr>))}
          </tbody></table>
        </Card>
        <Card title={preEvent ? 'Projection of final visitors' : 'Result'} right={<Tag kind="assumption">model</Tag>}>
          {preEvent && PJ.components ? (<>
            <table className="t"><tbody>
              <tr><td>From registrations so far</td><td className="r">{nfmt(PJ.components.from_existing_registrations)}</td></tr>
              <tr><td>From further registrations ({nfmt(PJ.components.registrations_last_14_days)} in last 14 days, {PJ.components.days_until_registration_close} days left)</td><td className="r">{nfmt(PJ.components.visitors_from_further_registrations)}</td></tr>
              <tr><td>Expected walk-ins</td><td className="r">{nfmt(PJ.components.expected_walkins)}</td></tr>
              <tr className="sum"><td>Projected visitors</td><td className="r">{nfmt(PJ.projected_visitors)}</td></tr>
            </tbody></table>
            <ul className="assume">{PJ.assumptions.map((a: string) => <li key={a}>{a}</li>)}</ul>
            {PJ.below_alert_threshold && <div className="alert bad">Projection is more than {Math.round(100 * data.settings.projection_alert_pct)}% under the goal. Move budget from the channel furthest over its line to the one furthest under.</div>}
          </>) : (<p className="big-note">{nfmt(PJ.projected_visitors)} verified visitors{PJ.target_visitors ? <> against a goal of {nfmt(PJ.target_visitors)} ({PJ.gap_vs_target >= 0 ? '+' : ''}{nfmt(PJ.gap_vs_target)})</> : null}. Use the date picker to replay any earlier day.</p>)}
        </Card>
      </div>

      <Card title="Recent changes" note="Every edit, by you or a confirmed copilot action, updates the analytics immediately and is logged here.">
        <table className="t small"><tbody>
          {(data.activity || []).slice(0, 8).map((a: any) => (<tr key={a.row_id}><td className="muted">{a.at?.replace('T', ' ')}</td><td>{a.actor}</td><td>{a.action} <b>{a.entity}</b>{a.entity_id ? ` #${a.entity_id}` : ''}</td><td className="muted">{a.detail ? JSON.stringify(a.detail).slice(0, 90) : ''}</td></tr>))}
        </tbody></table>
      </Card>
    </div>
  );
}

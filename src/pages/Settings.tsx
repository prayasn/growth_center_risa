import React, { useState } from 'react';
import type { Ctx } from '../App';
import { Card, inr, nfmt, Tag } from '../ui';
import { api } from '../api';

export default function SettingsPage({ ctx }: { ctx: Ctx }) {
  const { data, reload } = ctx;
  const S = data.settings;
  const [s, setS] = useState<any>(JSON.parse(JSON.stringify(S)));
  const [msg, setMsg] = useState(''); const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const saveSettings = async () => { try { setErr(''); await api.mutate({ op: 'settings', values: s }); setMsg('Settings saved; all numbers recalculated.'); await reload(); } catch (e: any) { setErr(e.message); } };
  const setCamp = async (c: any, field: string, value: any) => { try { setErr(''); await api.mutate({ op: 'update', table: 'campaigns', row_id: c.row_id, values: { [field]: value } }); setMsg(`${c.campaign_name}: ${field} saved`); await reload(); } catch (e: any) { setErr(e.message); } };
  const reset = async () => { if (!confirm('Restore the original dataset? This deletes all edits, tasks and settings changes.')) return; setBusy(true); try { await api.setup('reset'); setMsg('Original dataset restored.'); await reload(); } catch (e: any) { setErr(e.message); } setBusy(false); };
  const N = (k: string, label: string, step = 0.1, sub?: string) => (
    <label className="set"><span>{label}{sub && <small>{sub}</small>}</span>
      <input type="number" step={step} value={sub ? s[k]?.[sub] : s[k] ?? ''} onChange={e => { const v = e.target.value === '' ? null : Number(e.target.value); setS(sub ? { ...s, [k]: { ...s[k], [sub]: v } } : { ...s, [k]: v }); }} /></label>);
  return (
    <div className="page">
      <div className="page-h"><h1>Settings</h1><p>Targets, decision rules and plan assumptions. Everything here is a choice or an assumption, not data, and every number in the app recalculates when you change it.</p></div>
      {msg && <div className="ok-bar">{msg}</div>}{err && <div className="error">{err}</div>}
      <Card title="Targets in the data" note="Targets are part of the dataset. Edit or add a target version on the Data page (table: Targets).">
        <table className="t small"><thead><tr><th>Effective from</th><th>Version</th><th className="r">Identified goal</th><th className="r">Registration goal</th><th className="r">Visitor goal</th><th className="r">Budget</th></tr></thead><tbody>
          {data.targets.map((t: any) => (<tr key={t.row_id}><td>{t.effective_at}</td><td>{t.target_version}</td><td className="r">{nfmt(t.identified_external_people_goal)}</td><td className="r">{nfmt(t.registration_goal)}</td><td className="r">{nfmt(t.unique_external_visitors_goal)}</td><td className="r">{inr(t.marketing_budget_inr)}</td></tr>))}
        </tbody></table>
      </Card>
      <Card title="Campaign plan and thresholds" right={<Tag kind="assumption">plan values</Tag>} note="Empty target ₹/reg = the default (budget ÷ registration goal of the target in force). Expected show-up is a share (0.75 = 75%) used by the live projection. Elasticity override fixes a campaign's diminishing-returns exponent in every planner scenario.">
        <div className="tscroll"><table className="t small">
          <thead><tr><th>Campaign</th><th>Owner</th><th>Status</th><th>Next plan spend</th><th>Target ₹/reg</th><th>Hard stop ₹/reg (any week)</th><th>Expected show-up</th><th>Elasticity override</th><th>Notes</th></tr></thead>
          <tbody>{data.campaign_settings.map((c: any) => (<tr key={c.campaign_id}>
            <td><b>{c.campaign_name}</b></td>
            {['owner_name'].map(f => <td key={f}><input className="inline" defaultValue={c[f] ?? ''} onBlur={e => e.target.value !== String(c[f] ?? '') && setCamp(c, f, e.target.value)} /></td>)}
            <td><select className="inline" value={c.status || 'active'} onChange={e => setCamp(c, 'status', e.target.value)}>{['active', 'paused', 'stopped', 'planned'].map(x => <option key={x}>{x}</option>)}</select></td>
            {['plan_spend_inr', 'target_cpr_inr', 'hard_stop_cpr_inr', 'expected_showup', 'elasticity_override'].map(f => <td key={f}><input className="inline num" type="number" defaultValue={c[f] ?? ''} onBlur={e => e.target.value !== String(c[f] ?? '') && setCamp(c, f, e.target.value)} /></td>)}
            <td><input className="inline" defaultValue={c.notes ?? ''} onBlur={e => e.target.value !== String(c.notes ?? '') && setCamp(c, 'notes', e.target.value)} /></td></tr>))}</tbody></table></div>
      </Card>
      <Card title="Decision rules and model assumptions" right={<button className="btn primary" onClick={saveSettings}>Save settings</button>}>
        <div className="sets">
          <div><h4 className="sub">Scale / change / stop</h4>
            {N('window_weeks', 'Rolling window (weeks)', 1)}{N('stop_multiplier', 'Stop above × target', 0.1)}{N('consecutive_stop_weeks', 'Weeks above stop line before STOP', 1)}</div>
          <div><h4 className="sub">Live projection</h4>
            {N('projection_alert_pct', 'Alert when projection is this share under goal', 0.01)}{N('expected_walkins_current', 'Expected walk-ins', 1)}{N('default_showup', 'Default show-up (blank = goal ratio)', 0.01)}
            <label className="set"><span>Registration closes (blank = 2 days before event)</span><input type="date" value={s.registration_close_date || ''} onChange={e => setS({ ...s, registration_close_date: e.target.value || null })} /></label></div>
          <div><h4 className="sub">Next-edition planner</h4>
            {N('plan_budget_inr', 'Budget (₹)', 1000)}{N('plan_target_visitors', 'Target visitors', 10)}{N('showup_program_spend_inr', 'Show-up program spend (₹)', 1000)}
            {(['downside', 'base', 'stretch'] as const).map(k => <React.Fragment key={k}>{N('elasticity', `Elasticity: ${k}`, 0.05, k)}</React.Fragment>)}
            {(['base', 'stretch'] as const).map(k => <React.Fragment key={k}>{N('showup_lift_pts', `Show-up lift (share): ${k}`, 0.01, k)}</React.Fragment>)}
            {(['base', 'stretch'] as const).map(k => <React.Fragment key={k}>{N('gate_recovery_share', `Gate recovery share: ${k}`, 0.1, k)}</React.Fragment>)}</div>
        </div>
      </Card>
      <div className="grid2">
        <Card title="Reset" note="Restores every original row of the provided dataset (duplicates included), deletes tasks and edits, and resets settings to their defaults.">
          <button className="btn danger" disabled={busy} onClick={reset}>{busy ? 'Restoring…' : 'Restore original dataset'}</button>
        </Card>
        <Card title="Change log">
          <table className="t small"><tbody>{(data.activity || []).slice(0, 15).map((a: any) => (<tr key={a.row_id}><td className="muted nowrap">{a.at?.replace('T', ' ')}</td><td>{a.actor}</td><td>{a.action} <b>{a.entity}</b>{a.entity_id ? ` #${a.entity_id}` : ''}</td></tr>))}</tbody></table>
        </Card>
      </div>
    </div>
  );
}

import React, { useEffect, useState } from 'react';
import type { Ctx } from '../App';
import { Card, nfmt, inr } from '../ui';
import { api } from '../api';

const TABLES: [string, string][] = [
  ['daily_marketing', 'Daily marketing'], ['registrations', 'Registrations'], ['registration_history', 'Registration status history'],
  ['checkins', 'Check-ins'], ['people', 'People'], ['interactions', 'Interest & engagement'], ['targets', 'Targets'], ['campaigns', 'Campaigns'],
];
const HIDE = new Set(['detail', 'owner_id']);

export default function DataPage({ ctx }: { ctx: Ctx }) {
  const { data, reload } = ctx;
  const DQ = data.data_quality;
  const [table, setTable] = useState('daily_marketing');
  const [q, setQ] = useState('');
  const [offset, setOffset] = useState(0);
  const [res, setRes] = useState<any>(null);
  const [edit, setEdit] = useState<any>(null);
  const [adding, setAdding] = useState<any>(null);
  const [err, setErr] = useState('');
  const load = async () => { try { setErr(''); setRes(await api.rows(table, q, offset, 25)); } catch (e: any) { setErr(e.message); } };
  useEffect(() => { load(); }, [table, offset]);
  useEffect(() => { const t = setTimeout(() => { setOffset(0); load(); }, 300); return () => clearTimeout(t); }, [q]);
  const cols: string[] = (res?.columns || []).filter((c: string) => !HIDE.has(c));
  const save = async () => {
    try { const values: any = {}; for (const c of cols) if (c !== 'row_id' && String(edit[c] ?? '') !== String(res.rows.find((r: any) => r.row_id === edit.row_id)?.[c] ?? '')) values[c] = edit[c];
      if (Object.keys(values).length) await api.mutate({ op: 'update', table, row_id: edit.row_id, values });
      setEdit(null); await load(); await reload(); } catch (e: any) { setErr(e.message); }
  };
  const create = async () => { try { const values: any = {}; for (const [k, v] of Object.entries(adding)) if (v !== '') values[k] = v; await api.mutate({ op: 'insert', table, values }); setAdding(null); await load(); await reload(); } catch (e: any) { setErr(e.message); } };
  const del = async (r: any) => { if (!confirm(`Delete row ${r.row_id} from ${table}? Analytics will update immediately. Use Settings → Reset to restore the original data.`)) return; try { await api.mutate({ op: 'delete', table, row_id: r.row_id }); await load(); await reload(); } catch (e: any) { setErr(e.message); } };
  return (
    <div className="page">
      <div className="page-h"><h1>Data</h1><p>The original records, editable. Every change recalculates the dashboard and the copilot's answers. Settings → Reset restores the original dataset.</p></div>
      <div className="grid2">
        <Card title="How raw rows become counted visitors" note="These are the dataset read-me's rules, applied on every calculation (nothing is deleted from the source).">
          <div className="steps">{DQ.checkin_funnel.map((s: any, i: number) => (<div key={i} className="step"><span>{s.step}</span><b>{nfmt(s.rows)}</b></div>))}</div>
        </Card>
        <Card title="Data checks">
          <table className="t small"><tbody>
            {Object.entries(DQ.duplicate_rows_removed).filter(([, v]: any) => v > 0).map(([k, v]: any) => (<tr key={k}><td>Duplicate {k.replace(/_/g, ' ')} rows (same source ID) counted once</td><td className="r">{nfmt(v)}</td></tr>))}
            <tr><td>Registrations by internal / staff / test people (excluded)</td><td className="r">{nfmt(DQ.excluded_people_types_in_registrations)}</td></tr>
            <tr><td>Vendor credits (negative spend rows)</td><td className="r">{nfmt(DQ.vendor_credits.rows)} rows · {inr(DQ.vendor_credits.total_inr)}</td></tr>
            <tr><td>Walk-ins with no campaign (in totals, not in any campaign)</td><td className="r">{nfmt(DQ.walk_ins_without_campaign)}</td></tr>
            <tr><td>Rows pointing to an unknown campaign / person</td><td className="r">{nfmt(DQ.rows_with_unknown_campaign_id)} / {nfmt(DQ.rows_with_unknown_person_id)}</td></tr>
          </tbody></table>
        </Card>
      </div>
      <Card title="Records" right={<div className="form tight">
        <select value={table} onChange={e => { setTable(e.target.value); setOffset(0); setEdit(null); setAdding(null); }}>{TABLES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <input placeholder="Search…" value={q} onChange={e => setQ(e.target.value)} />
        <button className="btn" onClick={() => setAdding(Object.fromEntries(cols.filter(c => c !== 'row_id').map(c => [c, ''])))}>Add row</button></div>}>
        {err && <div className="error">{err}</div>}
        {adding && (<div className="addform">
          <div className="addgrid">{Object.keys(adding).map(c => (<label key={c}><span>{c}</span><input value={adding[c]} placeholder={/_at$/.test(c) ? '2025-03-15T10:00:00' : /date/.test(c) ? '2025-03-15' : ''} onChange={e => setAdding({ ...adding, [c]: e.target.value })} /></label>))}</div>
          <div className="row-btns"><button className="btn primary" onClick={create}>Save row</button><button className="btn" onClick={() => setAdding(null)}>Cancel</button></div></div>)}
        {res && (<>
          <div className="tscroll"><table className="t small data">
            <thead><tr>{cols.map(c => <th key={c}>{c}</th>)}<th></th></tr></thead>
            <tbody>{res.rows.map((r: any) => (<tr key={r.row_id}>
              {cols.map(c => <td key={c}>{edit?.row_id === r.row_id && c !== 'row_id' ? <input className="cell" value={edit[c] ?? ''} onChange={e => setEdit({ ...edit, [c]: e.target.value })} /> : String(r[c] ?? '')}</td>)}
              <td className="nowrap">{edit?.row_id === r.row_id ? <><button className="btn sm primary" onClick={save}>Save</button><button className="btn sm" onClick={() => setEdit(null)}>Cancel</button></> : <><button className="btn sm" onClick={() => setEdit({ ...r })}>Edit</button>{table !== 'campaigns' && <button className="x" onClick={() => del(r)}>×</button>}</>}</td></tr>))}</tbody>
          </table></div>
          <div className="pager"><span className="muted">{nfmt(res.total)} rows</span>
            <button className="btn sm" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - 25))}>Previous</button>
            <span>{offset + 1}–{Math.min(offset + 25, res.total)}</span>
            <button className="btn sm" disabled={offset + 25 >= res.total} onClick={() => setOffset(offset + 25)}>Next</button></div>
        </>)}
      </Card>
    </div>
  );
}

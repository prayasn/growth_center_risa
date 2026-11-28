import React, { useState } from 'react';
import type { Ctx } from '../App';
import { Card, Empty } from '../ui';
import { api } from '../api';

const STATUSES = ['todo', 'in_progress', 'blocked', 'done'];
const LABEL: Record<string, string> = { todo: 'To do', in_progress: 'In progress', blocked: 'Blocked', done: 'Done' };

export default function Tasks({ ctx }: { ctx: Ctx }) {
  const { data, reload, ask } = ctx;
  const camps = data.campaign_settings;
  const owners = [...new Set(camps.map((c: any) => c.owner_name).concat((data.tasks || []).map((t: any) => t.owner_name)).filter(Boolean))] as string[];
  const blank = { title: '', description: '', owner_name: '', due_date: '', campaign_id: '', priority: 'medium' };
  const [form, setForm] = useState<any>(blank);
  const [filter, setFilter] = useState({ owner: '', status: 'open' });
  const [err, setErr] = useState('');
  const upd = async (t: any, values: any) => { try { await api.mutate({ op: 'update', table: 'tasks', row_id: t.row_id, values }); await reload(); } catch (e: any) { setErr(e.message); } };
  const add = async () => { try { setErr(''); await api.mutate({ op: 'insert', table: 'tasks', values: form }); setForm(blank); await reload(); } catch (e: any) { setErr(e.message); } };
  const del = async (t: any) => { if (confirm(`Delete “${t.title}”?`)) { await api.mutate({ op: 'delete', table: 'tasks', row_id: t.row_id }); await reload(); } };
  const tasks = (data.tasks || []).filter((t: any) => (!filter.owner || t.owner_name === filter.owner) && (filter.status === 'all' || (filter.status === 'open' ? t.status !== 'done' : t.status === filter.status)))
    .sort((a: any, b: any) => String(a.due_date || '9').localeCompare(String(b.due_date || '9')));
  const today = data.as_of;
  return (
    <div className="page">
      <div className="page-h"><h1>Tasks</h1><p>Actions, owners and deadlines. Tasks proposed by the copilot appear here once you confirm them.</p></div>
      <Card title="New task">
        <div className="form">
          <input placeholder="What needs doing?" value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} className="grow" />
          <select value={form.campaign_id} onChange={e => { const c = camps.find((x: any) => x.campaign_id === e.target.value); setForm({ ...form, campaign_id: e.target.value, owner_name: form.owner_name || c?.owner_name || '' }); }}>
            <option value="">No campaign</option>{camps.map((c: any) => <option key={c.campaign_id} value={c.campaign_id}>{c.campaign_name}</option>)}</select>
          <input list="owners" placeholder="Owner" value={form.owner_name} onChange={e => setForm({ ...form, owner_name: e.target.value })} />
          <datalist id="owners">{owners.map(o => <option key={o} value={o} />)}</datalist>
          <input type="date" value={form.due_date} onChange={e => setForm({ ...form, due_date: e.target.value })} />
          <select value={form.priority} onChange={e => setForm({ ...form, priority: e.target.value })}><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option></select>
          <button className="btn primary" disabled={!form.title} onClick={add}>Add task</button>
        </div>
        <textarea placeholder="Details, evidence, success measure (optional)" value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} rows={2} />
        {err && <div className="error">{err}</div>}
      </Card>
      <Card title={`Tasks (${tasks.length})`} right={<div className="form tight">
        <select value={filter.status} onChange={e => setFilter({ ...filter, status: e.target.value })}><option value="open">Open</option><option value="all">All</option>{STATUSES.map(s => <option key={s} value={s}>{LABEL[s]}</option>)}</select>
        <select value={filter.owner} onChange={e => setFilter({ ...filter, owner: e.target.value })}><option value="">All owners</option>{owners.map(o => <option key={o}>{o}</option>)}</select>
        <button className="link" onClick={() => ask('Review our open tasks against the current numbers. Which matter most, and is anything missing?')}>Ask the copilot →</button></div>}>
        {tasks.length === 0 ? <Empty>No tasks here yet. Create one above, from a scale / change / stop call, or ask the copilot.</Empty> : (
          <table className="t">
            <thead><tr><th>Task</th><th>Campaign</th><th>Owner</th><th>Due</th><th>Priority</th><th>Status</th><th>Source</th><th></th></tr></thead>
            <tbody>{tasks.map((t: any) => (<tr key={t.row_id} className={t.status === 'done' ? 'done' : ''}>
              <td><b>{t.title}</b>{t.description && <div className="muted small">{t.description}</div>}</td>
              <td className="small">{camps.find((c: any) => c.campaign_id === t.campaign_id)?.campaign_name || '–'}</td>
              <td><input className="inline" defaultValue={t.owner_name || ''} onBlur={e => e.target.value !== (t.owner_name || '') && upd(t, { owner_name: e.target.value })} /></td>
              <td><input className={`inline ${t.due_date && t.due_date < today && t.status !== 'done' ? 'overdue' : ''}`} type="date" defaultValue={t.due_date || ''} onBlur={e => e.target.value !== (t.due_date || '') && upd(t, { due_date: e.target.value })} /></td>
              <td><select className="inline" value={t.priority || 'medium'} onChange={e => upd(t, { priority: e.target.value })}><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option></select></td>
              <td><select className={`inline st-${t.status}`} value={t.status} onChange={e => upd(t, { status: e.target.value })}>{STATUSES.map(s => <option key={s} value={s}>{LABEL[s]}</option>)}</select></td>
              <td className="small muted">{t.source === 'copilot' ? 'Copilot' : 'Team'}</td>
              <td><button className="x" title="Delete" onClick={() => del(t)}>×</button></td></tr>))}</tbody>
          </table>)}
      </Card>
    </div>
  );
}

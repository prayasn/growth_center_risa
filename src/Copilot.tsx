import React, { useEffect, useRef, useState } from 'react';
import type { Ctx } from './App';
import { api } from './api';
import { Markdown } from './ui';

interface Msg { role: 'user' | 'model' | 'note'; text: string; actions?: any[]; trace?: any[]; error?: boolean }
const TOOL_LABEL: Record<string, string> = {
  get_overview: 'overview', get_campaign_performance: 'campaign metrics', get_weekly_performance: 'weekly trend', get_recommendations: 'scale/change/stop rule',
  diagnose_funnel: 'funnel diagnosis', get_data_quality: 'data quality', get_targets_and_settings: 'targets & settings', simulate_plan: 'planner',
  query_data: 'record query', calculate: 'calculator', list_tasks: 'tasks', propose_task: 'task proposal', propose_campaign_change: 'change proposal', propose_task_update: 'task update proposal',
};
const SUGGEST = [
  'How are we doing against the visitor goal, and why?',
  'Which campaign should we cut, and where should that money go?',
  'Compare College Partnerships and Paid Social on show-up and cost per visitor.',
  'Where is the biggest drop-off in the funnel?',
  'What was the ticket revenue?',
];

export default function Copilot({ ctx, copilotReady, pendingAsk, clearPending, onClose }: { ctx: Ctx; copilotReady: boolean; pendingAsk: string | null; clearPending: () => void; onClose: () => void }) {
  const [msgs, setMsgs] = useState<Msg[]>(() => { try { return JSON.parse(sessionStorage.getItem('copilot') || '[]'); } catch { return []; } });
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Record<string, string>>({});
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { try { sessionStorage.setItem('copilot', JSON.stringify(msgs.slice(-40))); } catch { /* storage unavailable */ } end.current?.scrollIntoView({ behavior: 'smooth' }); }, [msgs, busy]);
  useEffect(() => { if (pendingAsk) { send(pendingAsk); clearPending(); } }, [pendingAsk]);

  const history = (list: Msg[]) => list.filter(m => !m.error).map(m => ({ role: m.role === 'model' ? 'model' : 'user', text: m.role === 'note' ? `[App note: ${m.text}]` : m.text }));
  async function send(text: string) {
    const q = text.trim(); if (!q || busy) return;
    const prior = msgs; const asOfNote = ctx.asOf !== ctx.data.default_as_of ? ` (I'm looking at data as of ${ctx.asOf})` : '';
    setMsgs([...prior, { role: 'user', text: q }]); setInput(''); setBusy(true);
    try {
      const r = await api.chat(history(prior), q + asOfNote);
      setMsgs(m => [...m, { role: 'model', text: r.reply, actions: r.actions, trace: r.trace }]);
    } catch (e: any) { setMsgs(m => [...m, { role: 'model', text: e.message, error: true }]); }
    setBusy(false);
  }
  async function confirm(a: any) {
    try { await api.mutate({ ...a.mutation, actor: 'copilot' }); setDone(d => ({ ...d, [a.summary]: 'confirmed' })); setMsgs(m => [...m, { role: 'note', text: `Confirmed and saved: ${a.summary}` }]); await ctx.reload(); }
    catch (e: any) { setMsgs(m => [...m, { role: 'note', text: `Could not save: ${e.message}`, error: true }]); }
  }
  const dismiss = (a: any) => { setDone(d => ({ ...d, [a.summary]: 'dismissed' })); setMsgs(m => [...m, { role: 'note', text: `Dismissed: ${a.summary}` }]); };

  return (
    <aside className="chat">
      <div className="chat-h"><div><b>Growth copilot</b><span>Answers from the live data · actions need your OK</span></div>
        <div><button className="link" onClick={() => { setMsgs([]); setDone({}); }}>Clear</button><button className="x" onClick={onClose}>×</button></div></div>
      <div className="chat-b">
        {!copilotReady && <div className="alert warn">The copilot needs a Gemini API key. Add <code>GEMINI_API_KEY</code> in Vercel → Settings → Environment Variables and redeploy.</div>}
        {msgs.length === 0 && (<div className="chat-empty"><p>Ask about performance, causes, what to do next, or ask me to create a task. I use the same numbers as the dashboard and tell you when the data can't answer.</p>
          {SUGGEST.map(s => <button key={s} className="sugg" onClick={() => send(s)}>{s}</button>)}</div>)}
        {msgs.map((m, i) => (
          <div key={i} className={`msg ${m.role} ${m.error ? 'err' : ''}`}>
            {m.role === 'model' ? <Markdown text={m.text} /> : <p>{m.text}</p>}
            {m.trace && m.trace.length > 0 && <div className="trace">Checked: {[...new Set(m.trace.map((t: any) => TOOL_LABEL[t.tool] || t.tool))].join(' · ')}</div>}
            {m.actions?.map((a: any) => (
              <div key={a.id} className="action">
                <div className="action-t">{a.kind === 'create_task' ? 'Proposed task' : a.kind === 'update_campaign' ? 'Proposed campaign change' : 'Proposed task change'}</div>
                <div className="action-s">{a.summary}</div>{a.reason && <div className="action-r">{a.reason}</div>}
                {done[a.summary] ? <div className={`action-d ${done[a.summary]}`}>{done[a.summary] === 'confirmed' ? '✓ Saved' : 'Dismissed'}</div> :
                  <div className="row-btns"><button className="btn primary sm" onClick={() => confirm(a)}>Confirm</button><button className="btn sm" onClick={() => dismiss(a)}>Dismiss</button></div>}
              </div>))}
          </div>))}
        {busy && <div className="msg model typing"><span /><span /><span /></div>}
        <div ref={end} />
      </div>
      <form className="chat-f" onSubmit={e => { e.preventDefault(); send(input); }}>
        <textarea value={input} placeholder="Ask a question or give an instruction…" rows={2} onChange={e => setInput(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(input); } }} />
        <button className="btn primary" disabled={busy || !input.trim()}>Send</button>
      </form>
    </aside>
  );
}

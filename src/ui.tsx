import React from 'react';

export const inr = (n: any) => (n === null || n === undefined || n === '' || !isFinite(Number(n)) ? '–' : (Number(n) < 0 ? '−₹' : '₹') + Math.abs(Math.round(Number(n))).toLocaleString('en-IN'));
export const nfmt = (n: any) => (n === null || n === undefined || n === '' || !isFinite(Number(n)) ? '–' : Math.round(Number(n)).toLocaleString('en-IN'));
export const pct = (n: any, d = 0) => (n === null || n === undefined || !isFinite(Number(n)) ? '–' : `${Number(n).toFixed(d)}%`);

export function Card({ title, right, children, className = '', note }: { title?: string; right?: React.ReactNode; children: React.ReactNode; className?: string; note?: string }) {
  return (
    <section className={`card ${className}`}>
      {(title || right) && <header className="card-h"><h3>{title}</h3>{right}</header>}
      {children}
      {note && <p className="card-note">{note}</p>}
    </section>
  );
}

export function Kpi({ label, value, sub, tone, foot }: { label: string; value: React.ReactNode; sub?: React.ReactNode; tone?: 'good' | 'warn' | 'bad' | 'neutral'; foot?: React.ReactNode }) {
  return (
    <div className={`kpi ${tone || ''}`}>
      <div className="kpi-l">{label}</div>
      <div className="kpi-v">{value}</div>
      {sub && <div className="kpi-s">{sub}</div>}
      {foot && <div className="kpi-f">{foot}</div>}
    </div>
  );
}

export function Call({ rec }: { rec: string }) {
  const cls = rec === 'SCALE' ? 'good' : rec === 'CHANGE' ? 'warn' : rec === 'STOP' ? 'bad' : 'neutral';
  return <span className={`badge ${cls}`}>{rec}</span>;
}

export function Bar({ value, max, color = 'var(--blue)', label }: { value: number; max: number; color?: string; label?: string }) {
  const w = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  return (<div className="bar"><div className="bar-fill" style={{ width: `${w}%`, background: color }} />{label && <span className="bar-label">{label}</span>}</div>);
}

export function Empty({ children }: { children: React.ReactNode }) { return <div className="empty">{children}</div>; }

export function Tag({ children, kind }: { children: React.ReactNode; kind?: 'assumption' | 'data' | 'plan' }) {
  return <span className={`tag ${kind || ''}`}>{children}</span>;
}

// Minimal, safe markdown for copilot replies: paragraphs, **bold**, bullet and numbered lists.
export function Markdown({ text }: { text: string }) {
  const lines = text.split('\n');
  const out: React.ReactNode[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;
  const inline = (s: string, k: number) => {
    const parts = s.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
    return <React.Fragment key={k}>{parts.map((p, i) => p.startsWith('**') && p.endsWith('**') ? <b key={i}>{p.slice(2, -2)}</b> : p.startsWith('`') && p.endsWith('`') ? <code key={i}>{p.slice(1, -1)}</code> : p)}</React.Fragment>;
  };
  const flush = () => { if (list) { const L = list.ordered ? 'ol' : 'ul'; out.push(<L key={out.length}>{list.items.map((it, i) => <li key={i}>{inline(it, i)}</li>)}</L>); list = null; } };
  lines.forEach((ln) => {
    const b = /^\s*[-*•]\s+(.*)/.exec(ln); const n = /^\s*\d+[.)]\s+(.*)/.exec(ln);
    if (b || n) { const ordered = !!n; if (!list || list.ordered !== ordered) { flush(); list = { ordered, items: [] }; } list.items.push((b || n)![1]); return; }
    flush();
    if (ln.trim() === '') return;
    const h = /^#{1,4}\s+(.*)/.exec(ln);
    out.push(h ? <p key={out.length}><b>{inline(h[1], 0)}</b></p> : <p key={out.length}>{inline(ln, 0)}</p>);
  });
  flush();
  return <div className="md">{out}</div>;
}

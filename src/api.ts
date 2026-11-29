async function call(path: string, init?: RequestInit) {
  const r = await fetch(path, init);
  const j = await r.json().catch(() => ({ error: `HTTP ${r.status}` }));
  if (!r.ok) throw new Error(j.error || (r.status === 504 ? 'The server took too long to answer (timeout). Please try again; if it repeats, ask a narrower question.' : `HTTP ${r.status}`));
  return j;
}
const post = (path: string, body: any) => call(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
export const api = {
  status: () => call('/api/status'),
  setup: (action: 'seed' | 'reset') => post('/api/setup', { action }),
  metrics: (asOf?: string) => call(`/api/metrics${asOf ? `?asOf=${asOf}` : ''}`),
  mutate: (m: any) => post('/api/mutate', m),
  rows: (table: string, q = '', offset = 0, limit = 50) => call(`/api/rows?table=${table}&q=${encodeURIComponent(q)}&offset=${offset}&limit=${limit}`),
  plan: (spend?: Record<string, number>, settings?: any) => post('/api/plan', { spend, settings }),
  chat: (history: { role: string; text: string }[], message: string) => post('/api/chat', { history, message }),
};

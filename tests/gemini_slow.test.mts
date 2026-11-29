// Slow model: the request must end inside the time budget with a friendly reply, not a 504.
import { chat, geminiLLM } from '../server/copilot';
import { prepare } from '../lib/engine';
import { seedRaw } from './fixtures';
let fails = 0; const ok = (n: string, c: boolean, i?: any) => { if (!c) fails++; console.log(`${c ? 'PASS' : 'FAIL'} ${n} ${i !== undefined ? JSON.stringify(i) : ''}`); };
const bodies: any[] = [];
let n = 0;
(globalThis as any).fetch = (url: string, init: any) => {
  if (url.includes('/models?')) return Promise.resolve({ ok: true, status: 200, json: async () => ({ models: [] }) });
  bodies.push({ m: url.split('/models/')[1].split(':')[0], b: JSON.parse(init.body) }); n++;
  if (n === 1) return Promise.resolve({ ok: false, status: 400, json: async () => ({ error: { message: 'Thinking level is not supported for this model.' } }) });
  if (n === 2) return Promise.resolve({ ok: true, status: 200, json: async () => ({ candidates: [{ content: { role: 'model', parts: [{ functionCall: { name: 'get_overview', args: {} } }] } }] }) });
  return new Promise((res, rej) => { const t = setTimeout(() => res({ ok: true, status: 200, json: async () => ({}) }), 60000); init.signal?.addEventListener('abort', () => { clearTimeout(t); const e: any = new Error('aborted'); e.name = 'AbortError'; rej(e); }); });
};
const P = prepare(seedRaw());
const t = Date.now();
const r: any = await chat([], 'How are we doing?', geminiLLM('KEY'), P, 9000);
ok('ends within budget', Date.now() - t < 10000, Date.now() - t);
ok('friendly timeout reply', r.timed_out === true && /ran out of time/.test(r.reply), r.reply);
ok('thinking config sent first', !!bodies[0].b.generationConfig.thinkingConfig, bodies[0].b.generationConfig);
ok('retried without thinking after 400', !bodies[1].b.generationConfig.thinkingConfig);
console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);

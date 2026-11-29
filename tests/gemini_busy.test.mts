// Overload handling: retries, falls back to the next model, then pins it for the rest of the request.
import { chat, geminiLLM } from '../server/copilot';
import { prepare } from '../lib/engine';
import { seedRaw } from './fixtures';
let fails = 0; const ok = (n: string, c: boolean, i?: any) => { if (!c) fails++; console.log(`${c ? 'PASS' : 'FAIL'} ${n} ${i !== undefined ? JSON.stringify(i) : ''}`); };
const urls: string[] = []; let okCalls = 0;
(globalThis as any).fetch = async (url: string) => {
  if (url.includes('/models?')) return { ok: true, status: 200, json: async () => ({ models: [{ name: 'models/gemini-3.6-flash', supportedGenerationMethods: ['generateContent'] }, { name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] }] }) };
  const m = url.split('/models/')[1].split(':')[0]; urls.push(m);
  if (m === 'gemini-flash-latest' || m === 'gemini-3.6-flash') return { ok: false, status: 503, json: async () => ({ error: { message: 'This model is currently experiencing high demand.' } }) };
  okCalls++;
  if (okCalls === 1) return { ok: true, status: 200, json: async () => ({ candidates: [{ content: { role: 'model', parts: [{ functionCall: { name: 'get_overview', args: {} } }] } }] }) };
  return { ok: true, status: 200, json: async () => ({ candidates: [{ content: { role: 'model', parts: [{ text: 'All good.' }] } }] }) };
};
const P = prepare(seedRaw());
const t = Date.now();
const r = await chat([], 'How are we doing?', geminiLLM('KEY'), P);
ok('answered via fallback', r.reply === 'All good.', r.reply);
ok('retried busy models 2x each then pinned 2.5', JSON.stringify(urls) === JSON.stringify(['gemini-flash-latest', 'gemini-flash-latest', 'gemini-3.6-flash', 'gemini-3.6-flash', 'gemini-2.5-flash', 'gemini-2.5-flash']), urls);
ok('time reasonable', Date.now() - t < 15000, Date.now() - t);
(globalThis as any).fetch = async (url: string) => url.includes('/models?') ? { ok: true, status: 200, json: async () => ({ models: [] }) } : { ok: false, status: 503, json: async () => ({ error: { message: 'high demand' } }) };
try { await chat([], 'x', geminiLLM('KEY'), P); ok('all busy throws', false); } catch (e: any) { ok('all busy → friendly message', /overloaded right now/.test(e.message), e.message); }
console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);

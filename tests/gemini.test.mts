// Checks the exact Gemini REST payloads with a fake fetch (no network).
import { chat, geminiLLM, TOOLS } from '../server/copilot';
import { prepare } from '../lib/engine';
import { seedRaw } from './fixtures';
let fails = 0; const ok = (n: string, c: boolean, i?: any) => { if (!c) fails++; console.log(`${c ? 'PASS' : 'FAIL'} ${n}${i !== undefined ? ' ' + JSON.stringify(i).slice(0, 300) : ''}`); };
const bodies: any[] = []; let call = 0;
(globalThis as any).fetch = async (url: string, init: any) => {
  if (url.includes('/models?')) return { ok: true, status: 200, json: async () => ({ models: [{ name: 'models/gemini-3.6-flash', supportedGenerationMethods: ['generateContent'] }, { name: 'models/gemini-3.5-flash-lite', supportedGenerationMethods: ['generateContent'] }] }) };
  const body = JSON.parse(init.body); bodies.push({ url, body });
  if (url.includes('gemini-flash-latest')) return { ok: false, status: 404, json: async () => ({ error: { message: 'models/gemini-flash-latest is not found' } }) };
  call++;
  if (call === 1) return { ok: true, status: 200, json: async () => ({ candidates: [{ content: { role: 'model', parts: [{ functionCall: { name: 'get_campaign_performance', args: { campaign: 'paid social' } }, thoughtSignature: 'SIG_A' }] } }] }) };
  if (call === 2) return { ok: true, status: 200, json: async () => ({ candidates: [{ content: { role: 'model', parts: [{ functionCall: { name: 'calculate', args: { expression: '93000/340' } }, thoughtSignature: 'SIG_B' }] } }] }) };
  return { ok: true, status: 200, json: async () => ({ candidates: [{ content: { role: 'model', parts: [{ text: 'Paid Social cost ₹274 per visitor.' }] } }] }) };
};
const P = prepare(seedRaw());
const r = await chat([{ role: 'user', text: 'hi' }, { role: 'model', text: 'hello' }], 'Cost per visitor for paid social?', geminiLLM('KEY'), P);
ok('reply', r.reply === 'Paid Social cost ₹274 per visitor.', r.reply);
ok('fell back from 404 to listed model', bodies.some(b => b.url.includes('gemini-3.6-flash')), bodies.map(b => b.url.split('/models/')[1]));
const last = bodies[bodies.length - 1].body;
ok('roles alternate and end with user', last.contents.at(-1).role === 'user' && last.contents.map((c: any) => c.role).join(',') === 'user,model,user,model,user,model,user', last.contents.map((c: any) => c.role));
ok('thought signatures preserved', JSON.stringify(last.contents).includes('SIG_A') && JSON.stringify(last.contents).includes('SIG_B'));
ok('function response shape', !!last.contents[4].parts[0].functionResponse?.response?.result?.campaign, last.contents[4].parts[0].functionResponse.name);
ok('calc result passed', last.contents[6].parts[0].functionResponse.response.result.result > 273);
const decls = last.tools[0].functionDeclarations;
ok('no empty OBJECT params', decls.every((d: any) => !d.parameters || Object.keys(d.parameters.properties || {}).length > 0), decls.filter((d: any) => !d.parameters).map((d: any) => d.name));
ok('tool count', decls.length === TOOLS.length, decls.length);
ok('system prompt present', last.systemInstruction.parts[0].text.includes('NOT IN THE DATA'));
console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);

import { chat, geminiLLM } from './copilot';
import type { Res } from './handlers';
export async function chatHandler(body: any): Promise<Res> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return { status: 503, body: { error: 'The copilot is not configured: add GEMINI_API_KEY (free from Google AI Studio) to the environment variables.' } };
  const message = String(body?.message || '').slice(0, 4000);
  if (!message) return { status: 400, body: { error: 'Empty message' } };
  const history = Array.isArray(body?.history) ? body.history.filter((t: any) => (t.role === 'user' || t.role === 'model') && typeof t.text === 'string') : [];
  const llm = geminiLLM(key, process.env.GEMINI_MODEL);
  try { const out = await chat(history, message, llm); console.log('copilot calls', JSON.stringify(llm.log)); return { status: 200, body: { ...out, gemini_calls: llm.log } }; }
  catch (e: any) { console.log('copilot calls', JSON.stringify(llm.log)); return { status: 502, body: { error: String(e.message || e), gemini_calls: llm.log } }; }
}

// GET /api/status?copilot=1 → pings the candidate Gemini models with a one-word prompt and reports status and speed.
export async function copilotPing(all = false): Promise<Res> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return { status: 200, body: { configured: false } };
  const { candidateModels } = await import('./copilot');
  const models = all ? (await candidateModels(key, undefined, true)).filter(m => m !== 'gemini-flash-latest').slice(0, 10) : await candidateModels(key, process.env.GEMINI_MODEL);
  const results = await Promise.all(models.map(async m => {
    const t0 = Date.now(); const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), 20000);
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, { method: 'POST', signal: ctrl.signal,
        headers: { 'content-type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: 'Reply with the single word OK.' }] }] }) });
      const j: any = await r.json().catch(() => ({}));
      return { model: m, http: r.status, ms: Date.now() - t0, note: r.ok ? 'ok' : String(j?.error?.message || '').slice(0, 120) };
    } catch (e: any) { return { model: m, http: null, ms: Date.now() - t0, note: e?.name === 'AbortError' ? 'no reply in 20s' : String(e.message) }; }
    finally { clearTimeout(timer); }
  }));
  return { status: 200, body: { configured: true, preferred: process.env.GEMINI_MODEL || null, results } };
}

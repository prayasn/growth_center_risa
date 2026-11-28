import { chat, geminiLLM } from './copilot';
import type { Res } from './handlers';
export async function chatHandler(body: any): Promise<Res> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return { status: 503, body: { error: 'The copilot is not configured: add GEMINI_API_KEY (free from Google AI Studio) to the environment variables.' } };
  const message = String(body?.message || '').slice(0, 4000);
  if (!message) return { status: 400, body: { error: 'Empty message' } };
  const history = Array.isArray(body?.history) ? body.history.filter((t: any) => (t.role === 'user' || t.role === 'model') && typeof t.text === 'string') : [];
  try { return { status: 200, body: await chat(history, message, geminiLLM(key, process.env.GEMINI_MODEL)) }; }
  catch (e: any) { return { status: 502, body: { error: String(e.message || e) } }; }
}

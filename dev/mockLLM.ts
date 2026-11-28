// Scripted stand-in for Gemini, used only for local tests without an API key (COPILOT_MOCK=1).
// It exercises the real tool loop: it calls real tools on real data and words a short reply
// from the tool results. It is not the product's copilot.
import { chat, LLM } from '../server/copilot';
import type { Res } from '../server/handlers';

export const mockLLM: LLM = {
  async generate({ contents }) {
    const last = contents[contents.length - 1];
    const fr = last.parts.filter((p: any) => p.functionResponse);
    const userText = [...contents].reverse().find((c: any) => c.role === 'user' && c.parts[0]?.text)?.parts[0].text.toLowerCase() || '';
    if (!fr.length) {
      if (/task|assign|create/.test(userText)) return { parts: [{ functionCall: { name: 'get_recommendations', args: {} } }] };
      if (/ticket|revenue|age|gender/.test(userText)) return { parts: [{ functionCall: { name: 'query_data', args: { table: 'checkins', filters: [{ column: 'ticket_price', op: '>', value: '0' }] } } }] };
      if (/college|campaign|compare/.test(userText)) return { parts: [{ functionCall: { name: 'get_campaign_performance', args: {} } }] };
      return { parts: [{ functionCall: { name: 'get_overview', args: {} } }] };
    }
    const r = fr[0].functionResponse; const res = r.response.result;
    if (r.name === 'get_recommendations') {
      const stop = res.calls.find((c: any) => c.recommendation === 'STOP') || res.calls[0];
      return { parts: [{ functionCall: { name: 'propose_task', args: { title: `Review ${stop.campaign_name}: ${stop.recommendation}`, campaign_id: stop.campaign_id, priority: 'high', reason: stop.reason } } }] };
    }
    if (r.name === 'propose_task') return { parts: [{ text: `I've proposed a task: ${res.action}. It is waiting for your confirmation below.` }] };
    if (r.name === 'query_data' && res.error) return { parts: [{ text: `The data cannot answer that: ${res.error.split('.')[0]}. (mock copilot)` }] };
    if (r.name === 'get_campaign_performance') {
      const best = [...res.campaigns].sort((a: any, b: any) => (a.cost_per_visitor_inr ?? 1e9) - (b.cost_per_visitor_inr ?? 1e9))[0];
      return { parts: [{ text: `As of ${res.as_of}, the cheapest campaign per verified visitor is ${best.campaign_name} at ₹${best.cost_per_visitor_inr} (show-up ${best.showup_pct}%). (mock copilot)` }] };
    }
    if (r.name === 'get_overview') {
      const t = res.totals;
      return { parts: [{ text: `As of ${t.as_of}: ${t.verified_external_visitors} verified visitors against a goal of ${t.target?.visitors_goal}; spend ₹${t.marketing_spend_inr}. (mock copilot)` }] };
    }
    return { parts: [{ text: 'Done. (mock copilot)' }] };
  },
};

export async function mockChatHandler(body: any): Promise<Res> {
  return { status: 200, body: await chat(body?.history || [], String(body?.message || ''), mockLLM) };
}

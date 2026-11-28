// Adapts the framework-free handlers to Vercel's Node function signature.
import type { Res } from './handlers';
export function wrap(fn: (input: any, req?: any) => Promise<Res>, method: 'GET' | 'POST') {
  return async (req: any, res: any) => {
    try {
      if (req.method !== method) { res.status(405).json({ error: `Use ${method}` }); return; }
      const input = method === 'GET' ? req.query : (typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body);
      const out = await fn(input, req);
      res.status(out.status).json(out.body);
    } catch (e: any) {
      console.error(e);
      res.status(500).json({ error: String(e?.message || e) });
    }
  };
}

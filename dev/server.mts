// Local development / test server.
//  - If DATABASE_URL is not set, starts an in-process Postgres (PGlite) on 127.0.0.1:54329,
//    persisted in ./.local-db, so the app runs with no accounts at all.
//  - Serves /api/* with the same handlers Vercel uses, and the React app through Vite.
//  - COPILOT_MOCK=1 swaps Gemini for a small scripted stand-in (for UI tests without a key).
import http from 'http';
import { URL } from 'url';
import path from 'path';
import fs from 'fs';

const PORT = Number(process.env.PORT || 5173);
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');

async function startLocalDb() {
  const { PGlite } = await import('@electric-sql/pglite');
  const { PGLiteSocketServer } = await import('@electric-sql/pglite-socket');
  const dir = path.join(root, '.local-db');
  const db = await PGlite.create(dir);
  const server = new PGLiteSocketServer({ db, port: 54329, host: '127.0.0.1', maxConnections: 4 } as any);
  await server.start();
  process.env.DATABASE_URL = 'postgres://postgres:postgres@127.0.0.1:54329/postgres';
  console.log('Local Postgres (PGlite) on 127.0.0.1:54329, data in .local-db');
}

async function main() {
  if (!process.env.DATABASE_URL) await startLocalDb();
  const H = await import('../server/handlers');
  const { chatHandler } = await import('../server/chatHandler');
  const mock = process.env.COPILOT_MOCK === '1' ? await import('./mockLLM') : null;
  const routes: Record<string, [string, (x: any) => Promise<any>]> = {
    '/api/status': ['GET', () => H.status()], '/api/setup': ['POST', H.setup], '/api/metrics': ['GET', H.metrics],
    '/api/mutate': ['POST', H.mutate], '/api/rows': ['GET', H.rows], '/api/plan': ['POST', H.plan],
    '/api/chat': ['POST', mock ? mock.mockChatHandler : chatHandler],
  };
  const prod = process.argv.includes('--prod');
  let vite: any = null;
  if (!prod) {
    const { createServer } = await import('vite');
    vite = await createServer({ root, server: { middlewareMode: true }, appType: 'spa' });
  }
  const server = http.createServer(async (req, res) => {
    const u = new URL(req.url || '/', `http://localhost:${PORT}`);
    const r = routes[u.pathname];
    if (r) {
      try {
        let input: any = Object.fromEntries(u.searchParams);
        if (req.method === 'POST') {
          const chunks: Buffer[] = []; for await (const c of req) chunks.push(c as Buffer);
          input = JSON.parse(Buffer.concat(chunks).toString() || '{}');
        }
        if (req.method !== r[0]) { res.writeHead(405); res.end(); return; }
        const out = await r[1](input);
        res.writeHead(out.status, { 'content-type': 'application/json' }); res.end(JSON.stringify(out.body));
      } catch (e: any) { console.error(e); res.writeHead(500, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: String(e.message || e) })); }
      return;
    }
    if (vite) { vite.middlewares(req, res); return; }
    const file = path.join(root, 'dist', u.pathname === '/' ? 'index.html' : u.pathname);
    const f = fs.existsSync(file) && fs.statSync(file).isFile() ? file : path.join(root, 'dist', 'index.html');
    const type = f.endsWith('.js') ? 'text/javascript' : f.endsWith('.css') ? 'text/css' : f.endsWith('.svg') ? 'image/svg+xml' : 'text/html';
    res.writeHead(200, { 'content-type': type }); fs.createReadStream(f).pipe(res);
  });
  server.listen(PORT, () => console.log(`Growth Center on http://localhost:${PORT}`));
}
main();

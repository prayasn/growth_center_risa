// Runs the generated api/*.js bundles the way Vercel calls them: (req, res) with res.status().json().
import { createRequire } from 'module';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
const require = createRequire(import.meta.url);
const db = await PGlite.create();
const srv = new PGLiteSocketServer({ db, port: 54331, host: '127.0.0.1', maxConnections: 40 } as any); await srv.start();
process.env.DATABASE_URL = 'postgres://postgres:postgres@127.0.0.1:54331/postgres';
delete process.env.GEMINI_API_KEY;
let fails = 0;
async function call(name: string, method: string, input: any) {
  const mod = require(`../api/${name}.js`); const fn = mod.default || mod;
  let code = 0, body: any;
  const res = { status(c: number) { code = c; return res; }, json(b: any) { body = b; return res; } };
  await fn({ method, query: method === 'GET' ? input : {}, body: method === 'POST' ? input : undefined }, res);
  return { code, body };
}
const check = (n: string, c: boolean, i?: any) => { if (!c) fails++; console.log(`${c ? 'PASS' : 'FAIL'} ${n} ${i !== undefined ? JSON.stringify(i).slice(0, 200) : ''}`); };
let r = await call('status', 'GET', {}); check('status', r.code === 200 && r.body.database && !r.body.seeded, r.body);
r = await call('setup', 'POST', { action: 'seed' }); check('setup', r.body.done === true, r.body);
r = await call('metrics', 'GET', { asOf: '2025-04-20' }); check('metrics', r.body.totals?.verified_external_visitors === 2050);
r = await call('mutate', 'POST', { op: 'insert', table: 'tasks', values: { title: 'x' } }); check('mutate', r.code === 200);
r = await call('plan', 'POST', {}); check('plan', r.body.scenarios?.[1]?.total_visitors === 2603, r.body.scenarios?.[1]?.total_visitors);
r = await call('rows', 'GET', { table: 'checkins', limit: '2' }); check('rows', r.body.rows?.length === 2 && r.body.total === 3390, r.body.total);
r = await call('chat', 'POST', { message: 'hi' }); check('chat without key → 503', r.code === 503, r.body);
r = await call('metrics', 'POST', {}); check('wrong method → 405', r.code === 405);
console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); await srv.stop(); process.exit(fails ? 1 : 0);

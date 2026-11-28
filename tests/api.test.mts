// Backend integration test: real Postgres wire protocol (PGlite), real handlers, mock LLM.
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
let fails = 0;
const check = (name: string, cond: boolean, info?: any) => { if (!cond) fails++; console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${info !== undefined ? ' ' + JSON.stringify(info) : ''}`); };
const db = await PGlite.create();
const srv = new PGLiteSocketServer({ db, port: 54330, host: '127.0.0.1', maxConnections: 4 } as any); await srv.start();
process.env.DATABASE_URL = 'postgres://postgres:postgres@127.0.0.1:54330/postgres';
const H = await import('../server/handlers');
const { mockChatHandler } = await import('../dev/mockLLM');
let r = await H.status(); check('status db', r.body.database === true && r.body.seeded === false, r.body);
let t0 = Date.now(); r = await H.setup({ action: 'seed' }); check('seed', r.body.done === true, { ms: Date.now() - t0 });
r = await H.status(); check('seeded', r.body.seeded === true);
t0 = Date.now(); r = await H.metrics({}); check('metrics totals', r.body.totals.verified_external_visitors === 2050 && r.body.totals.marketing_spend_inr === 274000, { ms: Date.now() - t0, v: r.body.totals.verified_external_visitors });
check('planner base', r.body.planner.scenarios[1].total_visitors === 2603);
t0 = Date.now(); r = await H.metrics({ asOf: '2025-03-15' }); check('metrics asOf cached', r.body.totals.registered_external_people === 1562, { ms: Date.now() - t0 });
// edit a daily marketing row: Paid Social first day spend +10000
const rows = await H.rows({ table: 'daily_marketing', q: 'AD-C02-0201' }); check('rows search', rows.body.rows.length >= 1, rows.body.rows[0]);
const rid = rows.body.rows[0].row_id; const old = Number(rows.body.rows[0].marketing_spend_inr);
r = await H.mutate({ op: 'update', table: 'daily_marketing', row_id: rid, values: { marketing_spend_inr: old + 10000 } }); check('mutate spend', r.status === 200, r.body.error);
r = await H.metrics({}); check('spend updated', r.body.totals.marketing_spend_inr === 284000, r.body.totals.marketing_spend_inr);
check('paid social cost changed', r.body.campaigns.find((c: any) => c.campaign_id === 'C02').spend_inr === 103000);
r = await H.mutate({ op: 'update', table: 'daily_marketing', row_id: rid, values: { marketing_spend_inr: 'abc' } }); check('validation', r.status === 400, r.body.error);
r = await H.mutate({ op: 'insert', table: 'checkins', values: { person_id: 'L0001', result: 'admitted', verification: 'verified', source: 'manual', occurred_at: '2025-04-13T12:00', event_id: 'CHKTEST1' } });
r = await H.metrics({}); check('new walk-in style check-in counted', r.body.totals.verified_external_visitors === 2051, r.body.totals.verified_external_visitors);
// task + settings
r = await H.mutate({ op: 'insert', table: 'tasks', values: { title: 'Test task', owner_name: 'Meera Iyer', due_date: '2025-03-20', campaign_id: 'C04' } }); check('task insert', r.status === 200 && r.body.row.status === 'todo');
r = await H.mutate({ op: 'settings', values: { stop_multiplier: 2 } }); check('settings', r.body.settings.stop_multiplier === 2);
r = await H.metrics({}); check('settings applied', r.body.settings.stop_multiplier === 2 && r.body.tasks.length === 1 && r.body.activity.length >= 4, r.body.activity.length);
r = await H.mutate({ op: 'update', table: 'campaigns', row_id: 2, values: { plan_spend_inr: 93000 } }); check('campaign plan update', r.status === 200);
r = await H.plan({}); check('planner reacts', r.body.scenarios[1].total_visitors !== 2603, r.body.scenarios[1].total_visitors);
// copilot (mock LLM, real tools)
r = await mockChatHandler({ message: 'How are we doing?' }); check('chat overview', /2051 verified visitors/.test(r.body.reply), r.body.reply);
r = await mockChatHandler({ message: 'Create a task for the worst campaign' }); check('chat proposes', r.body.actions.length === 1 && r.body.actions[0].mutation.table === 'tasks', r.body.actions[0]?.summary);
const before = (await H.metrics({})).body.tasks.length;
r = await H.mutate({ ...r.body.actions[0].mutation, actor: 'copilot' }); check('confirm proposal', r.status === 200 && r.body.row.source === 'copilot');
check('task count +1', (await H.metrics({})).body.tasks.length === before + 1);
r = await mockChatHandler({ message: 'What was the ticket revenue?' }); check('chat says not in data', /cannot answer/.test(r.body.reply), r.body.reply);
// reset
t0 = Date.now(); r = await H.setup({ action: 'reset' }); r = await H.metrics({}); check('reset restores', r.body.totals.verified_external_visitors === 2050 && r.body.tasks.length === 0 && r.body.settings.stop_multiplier === 1.5, { ms: Date.now() - t0 });
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED'); await srv.stop(); process.exit(fails ? 1 : 0);

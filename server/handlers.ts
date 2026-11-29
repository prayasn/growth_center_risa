// Framework-free request handlers. api/*.ts (Vercel) and dev/server.ts (local) both call these.
import { sql, SOURCE_TABLES, CAMPAIGN_APP_COLS, isIntCol, bumpVersion, logActivity, nowIST, ensureSchema } from './db';
import { loadPrepared, isSeeded, getVersion, seedOriginal, getSettings, lastLoadMs } from './store';
import { bundle, defaultAsOf, planner } from '../lib/engine';
import { mergeSettings } from '../lib/defaults';

export interface Res { status: number; body: any }
const ok = (body: any): Res => ({ status: 200, body });
const bad = (msg: string, status = 400): Res => ({ status, body: { error: msg } });

export async function status(): Promise<Res> {
  const out: any = { database: false, seeded: false, copilot: !!process.env.GEMINI_API_KEY || process.env.COPILOT_MOCK === '1', model: process.env.GEMINI_MODEL || 'auto (latest Flash available to the key)' };
  try { const t = Date.now(); await ensureSchema(); out.database = true; out.seeded = await isSeeded(); out.version = await getVersion(); out.db_roundtrips_ms = Date.now() - t; out.region = process.env.VERCEL_REGION || null; }
  catch (e: any) { out.database_error = String(e.message || e); }
  return ok(out);
}

export async function setup(body: any): Promise<Res> {
  const action = body?.action;
  if (action !== 'seed' && action !== 'reset') return bad("action must be 'seed' or 'reset'");
  if (action === 'seed' && (await isSeeded())) return ok({ skipped: true, message: 'Already loaded' });
  const seed = (await import('../data/seed.json')).default as any;
  await seedOriginal(seed, body?.actor || 'user');
  return ok({ done: true });
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export function validDate(d: any) { return typeof d === 'string' && DATE_RE.test(d) && !isNaN(Date.parse(d)); }

export async function metrics(q: any): Promise<Res> {
  if (!(await isSeeded())) return bad('Dataset not loaded yet. Use “Load original data”.', 409);
  const t0 = Date.now();
  const P = await loadPrepared();
  const loadMs = lastLoadMs;
  const asOf = validDate(q?.asOf) ? q.asOf : defaultAsOf(P);
  const t1 = Date.now();
  const b = bundle(P, asOf);
  const s = sql();
  const activity = await s`select * from activity_log order by row_id desc limit 60`;
  return ok({ ...b, tasks: P.tasks, activity, version: await getVersion(), timing_ms: { load: loadMs, compute: Date.now() - t1, total: Date.now() - t0 } });
}

export async function plan(body: any): Promise<Res> {
  const P = await loadPrepared();
  return ok(planner(P, body?.spend || undefined, body?.settings || undefined));
}

// ---------- writes ----------
const TS_COLS = new Set(['effective_at', 'created_at', 'planned_start_at', 'planned_end_at', 'first_seen_at', 'occurred_at', 'registered_at', 'event_starts_at', 'event_ends_at']);
const DATE_COLS = new Set(['activity_date', 'history_start', 'history_end', 'due_date']);
const TS_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/;
const TASK_COLS = ['title', 'description', 'campaign_id', 'owner_name', 'due_date', 'status', 'priority', 'source'];
export const ENUMS: Record<string, string[]> = {
  status_task: ['todo', 'in_progress', 'done', 'blocked'], priority: ['low', 'medium', 'high'],
  status_campaign: ['active', 'paused', 'stopped', 'planned'],
  person_type: ['external', 'internal', 'staff', 'test'], result: ['admitted', 'denied', 'pending'], verification: ['verified', 'unverified'],
  source: ['scanner', 'manual'], status_reg: ['interested', 'confirmed', 'cancelled', 'waitlisted'],
};

function editableCols(table: string): string[] | null {
  if (table === 'tasks') return TASK_COLS;
  if (table === 'campaigns') return [...SOURCE_TABLES.campaigns, ...CAMPAIGN_APP_COLS];
  if (SOURCE_TABLES[table] && table !== 'event') return SOURCE_TABLES[table];
  if (table === 'event') return SOURCE_TABLES.event;
  return null;
}

function clean(table: string, values: any, cols: string[]): { row?: any; error?: string } {
  const row: any = {};
  for (const [k, v0] of Object.entries(values || {})) {
    if (!cols.includes(k)) return { error: `Column '${k}' cannot be edited on ${table}. Editable: ${cols.join(', ')}` };
    let v: any = v0 === '' ? null : v0;
    if (v !== null) {
      if (isIntCol(k) || ['plan_spend_inr'].includes(k)) { v = Number(v); if (!Number.isFinite(v)) return { error: `${k} must be a number` }; v = Math.round(v); }
      else if (['target_cpr_inr', 'hard_stop_cpr_inr', 'expected_showup', 'assumed_cpv_inr', 'elasticity_override'].includes(k)) { v = Number(v); if (!Number.isFinite(v)) return { error: `${k} must be a number` }; }
      else if (k === 'expected_showup' && (v < 0 || v > 1)) return { error: 'expected_showup is a share between 0 and 1' };
      else if (TS_COLS.has(k)) { v = String(v).replace(' ', 'T'); if (!TS_RE.test(v)) return { error: `${k} must look like 2025-03-15T10:00:00` }; if (v.length === 16) v += ':00'; }
      else if (DATE_COLS.has(k)) { if (!validDate(String(v).slice(0, 10))) return { error: `${k} must look like 2025-03-15` }; v = String(v).slice(0, 10); }
      else if (k === 'fictional') v = Boolean(v);
      else v = String(v);
    }
    if (k === 'expected_showup' && v !== null && (v < 0 || v > 1)) return { error: 'expected_showup is a share between 0 and 1 (for example 0.75)' };
    if (table === 'tasks' && k === 'status' && v && !ENUMS.status_task.includes(v)) return { error: `status must be one of ${ENUMS.status_task.join(', ')}` };
    if (table === 'tasks' && k === 'priority' && v && !ENUMS.priority.includes(v)) return { error: `priority must be one of ${ENUMS.priority.join(', ')}` };
    if (table === 'campaigns' && k === 'status' && v && !ENUMS.status_campaign.includes(v)) return { error: `status must be one of ${ENUMS.status_campaign.join(', ')}` };
    if (table === 'checkins' && k === 'result' && v && !ENUMS.result.includes(v)) return { error: `result must be one of ${ENUMS.result.join(', ')}` };
    if (table === 'checkins' && k === 'verification' && v && !ENUMS.verification.includes(v)) return { error: `verification must be one of ${ENUMS.verification.join(', ')}` };
    if (table === 'registration_history' && k === 'status' && v && !ENUMS.status_reg.includes(v)) return { error: `status must be one of ${ENUMS.status_reg.join(', ')}` };
    if (table === 'people' && k === 'person_type' && v && !ENUMS.person_type.includes(v)) return { error: `person_type must be one of ${ENUMS.person_type.join(', ')}` };
    row[k] = v;
  }
  return { row };
}

export async function mutate(body: any): Promise<Res> {
  const { op, table, row_id, values } = body || {};
  const actor = body?.actor === 'copilot' ? 'copilot (confirmed by user)' : 'user';
  const s = sql();
  if (op === 'settings') {
    const cur = await getSettings();
    const next = mergeSettings({ ...cur, ...(values || {}) });
    await s`insert into app_meta(key, value) values ('settings', ${s.json(next as any)}) on conflict (key) do update set value = excluded.value`;
    await bumpVersion(); await logActivity(actor, 'update', 'settings', null, values);
    return ok({ settings: next });
  }
  const cols = editableCols(table);
  if (!cols) return bad(`Table '${table}' is not editable`);
  if (!['insert', 'update', 'delete'].includes(op)) return bad("op must be insert, update, delete or settings");
  if (op !== 'insert' && !Number.isFinite(Number(row_id))) return bad('row_id is required');
  let result: any;
  if (op === 'delete') {
    if (table === 'campaigns') return bad('Campaigns cannot be deleted; set status to stopped instead.');
    result = await s`delete from ${s(table)} where row_id = ${Number(row_id)} returning *`;
  } else {
    const c = clean(table, values, cols);
    if (c.error) return bad(c.error);
    const row = c.row;
    if (table === 'tasks') {
      row.updated_at = nowIST();
      if (op === 'insert') { if (!row.title) return bad('A task needs a title'); row.created_at = row.updated_at; row.status = row.status || 'todo'; row.source = row.source || (body?.actor === 'copilot' ? 'copilot' : 'user'); }
    }
    if (op === 'insert' && table === 'campaigns' && (!row.campaign_id || !row.campaign_name)) return bad('A new campaign needs campaign_id and campaign_name');
    if (Object.keys(row).length === 0) return bad('No values given');
    if (op === 'insert') result = await s`insert into ${s(table)} ${s(row)} returning *`;
    else result = await s`update ${s(table)} set ${s(row)} where row_id = ${Number(row_id)} returning *`;
  }
  if (!result.length) return bad(`No row with row_id ${row_id} in ${table}`, 404);
  await bumpVersion();
  await logActivity(actor, op, table, String(result[0].row_id), op === 'delete' ? { deleted: result[0] } : values);
  return ok({ row: result[0] });
}

export async function rows(q: any): Promise<Res> {
  const table = String(q?.table || '');
  const cols = table === 'tasks' ? ['*'] : table === 'activity_log' ? ['*'] : editableCols(table);
  if (!cols) return bad(`Unknown table '${table}'`);
  const limit = Math.min(Number(q?.limit) || 50, 500);
  const offset = Math.max(Number(q?.offset) || 0, 0);
  const search = String(q?.q || '').trim();
  const s = sql();
  const textCols = table === 'tasks' ? TASK_COLS : table === 'activity_log' ? ['actor', 'action', 'entity'] : cols;
  const where = search ? `where (${textCols.map(c => `coalesce(${c}::text,'') ilike $1`).join(' or ')})` : '';
  const params = search ? [`%${search}%`] : [];
  const sel = cols[0] === '*' ? '*' : ['row_id', ...cols].join(', ');
  const data = await s.unsafe(`select ${sel} from ${table} ${where} order by row_id ${table === 'activity_log' ? 'desc' : 'asc'} limit ${limit} offset ${offset}`, params as any);
  const total = await s.unsafe(`select count(*)::int as n from ${table} ${where}`, params as any);
  return ok({ table, columns: cols[0] === '*' ? null : ['row_id', ...cols], rows: data, total: total[0].n, offset, limit });
}

// Loads raw rows from Postgres, caches them per warm function instance, and exposes the
// prepared dataset to the API handlers. A version counter (bumped on every write) invalidates
// the cache, so any change to the data is reflected in the next request.
import { sql, SOURCE_TABLES, ensureSchema, bumpVersion, logActivity, CAMPAIGN_APP_COLS } from './db';
import { prepare, Prepared, Raw } from '../lib/engine';
import { DEFAULT_CAMPAIGN_PLAN, DEFAULT_SETTINGS, Settings, mergeSettings } from '../lib/defaults';

let cache: { version: number; P: Prepared } | null = null;
export let lastLoadMs = 0;

// Only the columns the calculations and the copilot use are loaded (names are looked up from the
// campaigns / people tables). This keeps each request small when the database is far away.
const SELECT_COLS: Record<string, string[]> = {
  event: SOURCE_TABLES.event,
  targets: SOURCE_TABLES.targets,
  campaigns: [...SOURCE_TABLES.campaigns, ...CAMPAIGN_APP_COLS],
  daily_marketing: ['activity_id', 'campaign_id', 'activity_date', 'impressions', 'clicks', 'reported_reach', 'landing_page_sessions', 'registration_starts', 'marketing_spend_inr', 'platform'],
  people: ['person_id', 'person_name', 'person_type', 'first_seen_at', 'first_touch_source', 'first_campaign_id'],
  interactions: ['interaction_id', 'person_id', 'campaign_id', 'occurred_at', 'event_type'],
  registrations: ['registration_id', 'person_id', 'campaign_id', 'registered_at'],
  registration_history: ['history_id', 'registration_id', 'effective_at', 'status'],
  checkins: ['event_id', 'person_id', 'registration_id', 'campaign_id', 'occurred_at', 'result', 'verification', 'source'],
};

export async function getVersion(): Promise<number> {
  const r = await sql()`select value from app_meta where key = 'version'`;
  return r.length ? Number(r[0].value) : 0;
}

export async function isSeeded(): Promise<boolean> {
  try {
    const r = await sql()`select count(*)::int as n from people`;
    return r[0].n > 0;
  } catch { return false; }
}

export async function loadPrepared(force = false): Promise<Prepared> {
  await ensureSchema();
  const v = await getVersion();
  if (!force && cache && cache.version === v) { lastLoadMs = 0; return cache.P; }
  const t0 = Date.now();
  const s = sql();
  const raw: any = {};
  // Sequential on purpose: Supabase's transaction pooler can stall when several queries are
  // pipelined on one connection, so each table is read in turn (about 10 ms each in-region).
  for (const [t, cols] of Object.entries(SELECT_COLS)) {
    raw[t] = await s.unsafe(`select row_id, ${cols.join(', ')} from ${t} order by row_id`);
  }
  raw.tasks = await s`select * from tasks order by row_id`;
  const st = await s`select value from app_meta where key = 'settings'`;
  raw.settings = st.length ? st[0].value : null;
  // numeric columns come back as strings from Postgres numeric; normalise
  for (const t of Object.keys(raw)) if (Array.isArray(raw[t])) raw[t] = raw[t].map((r: any) => normalise(r));
  const P = prepare(raw as Raw);
  lastLoadMs = Date.now() - t0;
  cache = { version: v, P };
  return P;
}

function normalise(r: any) {
  const o: any = {};
  for (const [k, v] of Object.entries(r)) {
    if (typeof v === 'string' && /^(row_id|impressions|clicks|reported_reach|landing_page_sessions|registration_starts|marketing_spend_inr|identified_external_people_goal|registration_goal|unique_external_visitors_goal|marketing_budget_inr|plan_spend_inr|target_cpr_inr|hard_stop_cpr_inr|expected_showup|assumed_cpv_inr|elasticity_override)$/.test(k)) o[k] = Number(v);
    else o[k] = v;
  }
  return o;
}

export async function getSettings(): Promise<Settings> {
  const r = await sql()`select value from app_meta where key = 'settings'`;
  return mergeSettings(r.length ? r[0].value : null);
}

// Load (or restore) the original dataset. Wipes the source tables and tasks, then inserts every
// original row, duplicates included, exactly as supplied.
export async function seedOriginal(seed: Record<string, any[]>, actor = 'user') {
  await ensureSchema();
  const s = sql();
  await s.begin(async (tx: any) => {
    for (const t of Object.keys(SOURCE_TABLES)) await tx.unsafe(`truncate table ${t} restart identity`);
    await tx.unsafe('truncate table tasks restart identity');
    for (const [t, cols] of Object.entries(SOURCE_TABLES)) {
      let rows = (seed[t] || []).map((r: any) => Object.fromEntries(cols.map(c => [c, r[c] ?? null])));
      if (t === 'campaigns') {
        const blank: Record<string, any> = { status: 'active', plan_spend_inr: null, target_cpr_inr: null, hard_stop_cpr_inr: null,
          expected_showup: null, assumed_cpv_inr: null, elasticity_override: null, notes: null };
        rows = rows.map((r: any) => Object.assign({}, r, blank, DEFAULT_CAMPAIGN_PLAN[r.campaign_id] || {}));
      }
      const allCols = t === 'campaigns' ? [...cols, ...CAMPAIGN_APP_COLS] : cols;
      for (let i = 0; i < rows.length; i += 1000) {
        await tx`insert into ${tx(t)} ${tx(rows.slice(i, i + 1000), ...allCols)}`;
      }
    }
    await tx`insert into app_meta(key, value) values ('settings', ${tx.json(DEFAULT_SETTINGS as any)})
      on conflict (key) do update set value = excluded.value`;
    await tx`insert into app_meta(key, value) values ('seeded_at', ${tx.json(new Date().toISOString() as any)})
      on conflict (key) do update set value = excluded.value`;
  });
  await bumpVersion();
  await logActivity(actor, 'reset', 'dataset', null, { message: 'Original dataset loaded' });
  cache = null;
}
